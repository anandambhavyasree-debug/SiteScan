import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AIAnalysisResult,
  AppSettings,
  BuildingRecord,
  DisasterType,
  FurtherDamageRisk,
  OccupancyStatus,
} from '../types';
import {
  DISASTER_TYPES,
  FURTHER_DAMAGE_RISKS,
  OCCUPANCY_STATUSES,
  PRIORITY_META,
  SAFETY_DISCLAIMER,
  SAMPLE_FIELD_PHOTOS,
} from '../utils/constants';
import { assignEmergencyPriority } from '../utils/prioritization';
import {
  generateReportId,
  validateAnalyzeForm,
  validateCoordinates,
  validateImageFile,
} from '../utils/validation';
import { downloadAssessmentPdf } from '../utils/pdfReport';
import { SafeImage } from './SafeImage';

interface AnalyzeViewProps {
  settings: AppSettings;
  onSaveRecord: (record: BuildingRecord) => Promise<void>;
  onViewReport: (recordId: string) => void;
}

export function AnalyzeView({
  settings,
  onSaveRecord,
  onViewReport,
}: AnalyzeViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('');
  const [imageFileName, setImageFileName] = useState<string>('');
  const [imageError, setImageError] = useState<string>('');
  const [dragging, setDragging] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const [buildingId, setBuildingId] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [location, setLocation] = useState('');
  const [latitudeStr, setLatitudeStr] = useState('');
  const [longitudeStr, setLongitudeStr] = useState('');
  const [disasterType, setDisasterType] = useState<DisasterType>(
    settings.defaultDisasterType
  );
  const [occupancyStatus, setOccupancyStatus] =
    useState<OccupancyStatus>('Occupied');
  const [reportedInstability, setReportedInstability] = useState(false);
  const [reportedTrappedOrInjured, setReportedTrappedOrInjured] = useState(false);
  const [riskOfFurtherDamage, setRiskOfFurtherDamage] =
    useState<FurtherDamageRisk>('Moderate');
  const [additionalObservations, setAdditionalObservations] = useState('');

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const [completedRecord, setCompletedRecord] = useState<BuildingRecord | null>(
    null
  );
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraActive]);

  const handleFile = (file: File) => {
    setImageError('');
    setApiError(null);
    const check = validateImageFile(file);
    if (!check.valid) {
      setImageError(check.error ?? 'Invalid image file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setImageError('Could not read the selected image file.');
        return;
      }
      setImageDataUrl(result);
      setImageMimeType(file.type || 'image/jpeg');
      setImageFileName(file.name);
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next.image;
        return next;
      });
    };
    reader.onerror = () => {
      setImageError('Failed to read the image file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSample = async (sample: (typeof SAMPLE_FIELD_PHOTOS)[number]) => {
    setImageError('');
    setApiError(null);
    setLoadingSampleId(sample.id);
    try {
      const res = await fetch(sample.src);
      if (!res.ok) throw new Error('Unable to load sample photograph.');
      const blob = await res.blob();
      const file = new File([blob], `${sample.id}.jpg`, {
        type: blob.type || 'image/jpeg',
      });
      handleFile(file);
      setDisasterType(sample.disasterType);
      if (!buildingId.trim()) setBuildingId(sample.suggestedBuildingId);
      if (!buildingName.trim()) setBuildingName(sample.suggestedName);
    } catch {
      setImageError('Could not load the sample photograph. Please upload a local image.');
    } finally {
      setLoadingSampleId(null);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera capture is not supported in this browser or context. Please use file upload instead (camera requires HTTPS or localhost).'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser settings or upload a photograph from your device.'
        );
      } else if (name === 'NotFoundError') {
        setCameraError(
          'No camera device was detected on this system. Please upload a photograph instead.'
        );
      } else {
        setCameraError(
          'Unable to start the camera. Ensure the site is running over HTTPS or localhost, or upload a photo instead.'
        );
      }
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera stream is not ready yet. Please wait a second and try again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setImageDataUrl(dataUrl);
    setImageMimeType('image/jpeg');
    setImageFileName(`camera_capture_${Date.now()}.jpg`);
    setImageError('');
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.image;
      return next;
    });
    stopCamera();
  };

  const clearImage = () => {
    setImageDataUrl('');
    setImageMimeType('');
    setImageFileName('');
    setImageError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runAnalysis = async () => {
    setApiError(null);
    const errors = validateAnalyzeForm({
      hasImage: Boolean(imageDataUrl),
      buildingId,
      buildingName,
      location,
      latitudeStr,
      longitudeStr,
    });
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const coords = validateCoordinates(latitudeStr, longitudeStr);
    setSubmitting(true);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imageDataUrl,
          mimeType: imageMimeType || 'image/jpeg',
          buildingId: buildingId.trim(),
          buildingName: buildingName.trim(),
          location: location.trim(),
          disasterType,
          observations: additionalObservations.trim(),
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setApiError({
          message:
            payload?.message ||
            `Analysis request failed (${response.status}). Please retry.`,
          retryable: Boolean(payload?.retryable ?? response.status >= 500),
        });
        return;
      }

      const analysis = payload.analysis as AIAnalysisResult;
      const priority = assignEmergencyPriority({
        damageCategory: analysis.damageCategory,
        reportedInstability,
        occupancyStatus,
        reportedTrappedOrInjured,
        riskOfFurtherDamage,
        disasterType,
      });

      const now = new Date().toISOString();
      const record: BuildingRecord = {
        id: crypto.randomUUID(),
        reportId: generateReportId(),
        buildingId: buildingId.trim(),
        buildingName: buildingName.trim(),
        location: location.trim(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        disasterType,
        occupancyStatus,
        reportedInstability,
        reportedTrappedOrInjured,
        riskOfFurtherDamage,
        additionalObservations: additionalObservations.trim(),
        imageDataUrl,
        imageMimeType: imageMimeType || 'image/jpeg',
        imageFileName: imageFileName || 'building_photo.jpg',
        analysis,
        priority,
        inspectionStatus: priority.immediateHumanResponse
          ? 'Access Restricted'
          : 'Pending Review',
        assessedAt: now,
        updatedAt: now,
        modelLabel: payload.modelUsed || 'Gemini Vision',
      };

      await onSaveRecord(record);
      setCompletedRecord(record);
    } catch {
      setApiError({
        message:
          'Network error while reaching the analysis server. Check your connection and retry.',
        retryable: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const resetForNew = () => {
    setCompletedRecord(null);
    setApiError(null);
    setFormErrors({});
    clearImage();
    setBuildingId('');
    setBuildingName('');
    setLocation('');
    setLatitudeStr('');
    setLongitudeStr('');
    setReportedInstability(false);
    setReportedTrappedOrInjured(false);
    setRiskOfFurtherDamage('Moderate');
    setAdditionalObservations('');
  };

  if (completedRecord) {
    const pMeta = PRIORITY_META[completedRecord.priority.level];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#269B69]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#142B45]">
                Assessment Complete & Saved
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Report <span className="font-mono text-[#142B45]">{completedRecord.reportId}</span> ·{' '}
                {completedRecord.buildingId} · {completedRecord.disasterType}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadAssessmentPdf(completedRecord, settings)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D3B5E] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onViewReport(completedRecord.id)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#142B45] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileText className="h-4 w-4" />
              <span>Full Report</span>
            </button>
            <button
              type="button"
              onClick={resetForNew}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F28C28] px-4 py-2 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C] whitespace-nowrap shrink-0"
            >
              <span>Analyze Another</span>
            </button>
          </div>
        </div>

        {completedRecord.priority.immediateHumanResponse && (
          <div className="flex items-start gap-3 rounded-xl border border-[#F3C6C6] bg-[#FDF2F2] p-5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D64545]" />
            <div>
              <p className="text-sm font-bold text-[#9B1C1C]">
                Immediate Human Emergency Response Required
              </p>
              <p className="mt-1 text-sm text-[#7F1D1D]">
                {completedRecord.priority.actionDetail}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <SafeImage
              src={completedRecord.imageDataUrl}
              alt={`Building ${completedRecord.buildingId}`}
              className="h-64 w-full object-cover"
            />
            <div className="p-4 text-xs text-slate-500">
              <p className="font-medium text-[#142B45]">{completedRecord.buildingName}</p>
              <p className="mt-0.5">{completedRecord.location}</p>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
            <div className="grid grid-cols-1 gap-4 border-b border-slate-100 pb-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Visible Damage Classification
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#142B45]">
                  {completedRecord.analysis.damageCategory}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  AI Visual Confidence: {completedRecord.analysis.confidenceLevel}
                  {settings.showNumericConfidence
                    ? ` (${completedRecord.analysis.confidenceScore}%)`
                    : ''}
                </p>
              </div>
              <div className={`rounded-lg border p-3.5 ${pMeta.softBgClass} ${pMeta.borderClass}`}>
                <p className={`text-xs font-semibold ${pMeta.textClass}`}>
                  Emergency Priority
                </p>
                <p className={`mt-1 font-display text-xl font-bold ${pMeta.textClass}`}>
                  {completedRecord.priority.level}
                </p>
                <p className="mt-1 text-xs text-slate-700">
                  Triage score: <span className="font-mono tabular-nums">{completedRecord.priority.score}/100</span>
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#142B45]">Visual Summary</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                {completedRecord.analysis.summary}
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#142B45]">
                Transparent Priority Assignment Reasons
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {completedRecord.priority.reasons.map((reason, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="text-slate-400">•</span>
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg bg-[#F4F7FA] p-4">
              <p className="text-xs font-semibold text-[#142B45]">
                Recommended Next Inspection Action
              </p>
              <p className="mt-1 text-sm text-slate-700">
                {completedRecord.analysis.recommendedAction}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-[#142B45]">
            Visible Damage Indicators
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-4">Indicator</th>
                  <th className="py-2 pr-4">Observed</th>
                  <th className="py-2 pr-4">Severity</th>
                  <th className="py-2">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedRecord.analysis.visibleIndicators.map((ind, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-4 font-medium text-[#142B45]">
                      {ind.label}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">
                      {ind.present ? 'Yes' : 'No'}
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-medium text-slate-700">
                      {ind.severity}
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{ind.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#F4F7FA] p-5 text-xs leading-relaxed text-slate-600">
          <strong className="text-[#142B45]">Important Safety Notice:</strong>{' '}
          {SAFETY_DISCLAIMER}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-display text-lg font-bold text-[#142B45]">
          AI Building Damage Analysis
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Upload or capture a building photograph. SiteScan examines visible surface
          indicators only—hidden structural damage cannot be identified from photographs.
        </p>
      </div>

      {apiError && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#F3C6C6] bg-[#FDF2F2] p-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D64545]" />
            <div>
              <p className="text-sm font-semibold text-[#9B1C1C]">
                Analysis could not be completed
              </p>
              <p className="mt-0.5 text-xs text-[#7F1D1D]">{apiError.message}</p>
            </div>
          </div>
          {apiError.retryable && (
            <button
              type="button"
              onClick={runAnalysis}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D64545] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#B93838]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Analysis</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: Photo Upload & Camera */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#142B45]">
                Building Photograph
              </h3>
              <span className="text-xs text-slate-500">JPEG, PNG, WebP · max 8 MB</span>
            </div>

            {cameraActive ? (
              <div className="mt-4 space-y-3">
                <div className="overflow-hidden rounded-lg bg-[#0D1E31]">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-64 w-full object-cover"
                  />
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={captureFromCamera}
                    className="flex-1 rounded-lg bg-[#F28C28] px-4 py-2 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C]"
                  >
                    Capture Photo
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : imageDataUrl ? (
              <div className="mt-4 space-y-3">
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  <img
                    src={imageDataUrl}
                    alt="Selected building preview"
                    className="h-64 w-full object-cover"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="truncate font-mono">{imageFileName}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-md border border-slate-200 px-2.5 py-1.5 font-medium text-[#142B45] hover:bg-slate-50"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={clearImage}
                      aria-label="Remove uploaded image"
                      className="inline-flex items-center gap-1 rounded-md border border-[#F3C6C6] px-2.5 py-1.5 font-medium text-[#D64545] hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handleFile(dropped);
                }}
                className={`mt-4 flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-5 py-10 text-center transition-colors ${
                  dragging
                    ? 'border-[#F28C28] bg-[#FEF6ED]'
                    : 'border-slate-200 bg-[#F4F7FA]/60'
                }`}
              >
                <ImagePlus className="h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-[#142B45]">
                  Drag and drop a building photo
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  or browse from your device / capture with camera
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#142B45] hover:bg-slate-50"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Use Camera</span>
                  </button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Upload building photograph"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />

            {(imageError || formErrors.image || cameraError) && (
              <p role="alert" className="mt-3 text-xs font-medium text-[#D64545]">
                {imageError || formErrors.image || cameraError}
              </p>
            )}
          </div>

          {/* Sample field photos for quick demonstration (still runs real AI analysis) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-[#142B45]">
              Sample Field Photographs
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Load a real sample photo into the form to run live Gemini Vision analysis. No results are pre-filled.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {SAMPLE_FIELD_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleLoadSample(sample)}
                  disabled={loadingSampleId !== null}
                  className="group overflow-hidden rounded-lg border border-slate-200 text-left transition-colors hover:border-[#F28C28]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <SafeImage
                      src={sample.src}
                      alt={sample.label}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    {loadingSampleId === sample.id && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#142B45]/50">
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <p className="truncate px-2 py-1.5 text-[11px] font-medium text-[#142B45]">
                    {sample.disasterType}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right column: Building & Risk Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAnalysis();
          }}
          noValidate
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7"
        >
          <h3 className="text-sm font-semibold text-[#142B45]">
            Building & Incident Information
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="building-id"
                className="block text-xs font-medium text-slate-700"
              >
                Building ID *
              </label>
              <input
                id="building-id"
                type="text"
                value={buildingId}
                onChange={(e) => setBuildingId(e.target.value)}
                placeholder="e.g., BLD-204"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#142B45] focus:border-[#142B45]"
              />
              {formErrors.buildingId && (
                <p className="mt-1 text-xs text-[#D64545]">{formErrors.buildingId}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="disaster-type"
                className="block text-xs font-medium text-slate-700"
              >
                Disaster Type *
              </label>
              <select
                id="disaster-type"
                value={disasterType}
                onChange={(e) => setDisasterType(e.target.value as DisasterType)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45] focus:border-[#142B45]"
              >
                {DISASTER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="building-name"
                className="block text-xs font-medium text-slate-700"
              >
                Building Name / Description *
              </label>
              <input
                id="building-name"
                type="text"
                value={buildingName}
                onChange={(e) => setBuildingName(e.target.value)}
                placeholder="e.g., North Ward Community Clinic"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45] focus:border-[#142B45]"
              />
              {formErrors.buildingName && (
                <p className="mt-1 text-xs text-[#D64545]">
                  {formErrors.buildingName}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="building-location"
                className="block text-xs font-medium text-slate-700"
              >
                Location / Street Address *
              </label>
              <input
                id="building-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., 42 Riverfront Ave, Sector 3"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45] focus:border-[#142B45]"
              />
              {formErrors.location && (
                <p className="mt-1 text-xs text-[#D64545]">{formErrors.location}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="building-lat"
                className="block text-xs font-medium text-slate-700"
              >
                Latitude (optional)
              </label>
              <input
                id="building-lat"
                type="text"
                inputMode="decimal"
                value={latitudeStr}
                onChange={(e) => setLatitudeStr(e.target.value)}
                placeholder="e.g., 12.9716"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#142B45]"
              />
            </div>

            <div>
              <label
                htmlFor="building-lng"
                className="block text-xs font-medium text-slate-700"
              >
                Longitude (optional)
              </label>
              <input
                id="building-lng"
                type="text"
                inputMode="decimal"
                value={longitudeStr}
                onChange={(e) => setLongitudeStr(e.target.value)}
                placeholder="e.g., 77.5946"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#142B45]"
              />
            </div>
            {formErrors.coordinates && (
              <p className="text-xs text-[#D64545] sm:col-span-2">
                {formErrors.coordinates}
              </p>
            )}
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-[#142B45]">
              Emergency Prioritization Factors
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Combined transparently with the AI visual damage classification to assign response priority.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="occupancy-status"
                  className="block text-xs font-medium text-slate-700"
                >
                  Occupancy Status
                </label>
                <select
                  id="occupancy-status"
                  value={occupancyStatus}
                  onChange={(e) =>
                    setOccupancyStatus(e.target.value as OccupancyStatus)
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
                >
                  {OCCUPANCY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="further-risk"
                  className="block text-xs font-medium text-slate-700"
                >
                  Risk of Further Damage
                </label>
                <select
                  id="further-risk"
                  value={riskOfFurtherDamage}
                  onChange={(e) =>
                    setRiskOfFurtherDamage(e.target.value as FurtherDamageRisk)
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
                >
                  {FURTHER_DAMAGE_RISKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm text-[#142B45] hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={reportedInstability}
                  onChange={(e) => setReportedInstability(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#142B45]"
                />
                <span>
                  <span className="font-medium">Reported structural instability</span>
                  <span className="block text-xs text-slate-500">
                    Visible leaning, shifting, loud cracking sounds, or sagging floors noted on site.
                  </span>
                </span>
              </label>

              <label
                className={`flex items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${
                  reportedTrappedOrInjured
                    ? 'border-[#D64545] bg-[#FDF2F2] text-[#9B1C1C]'
                    : 'border-slate-200 text-[#142B45] hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={reportedTrappedOrInjured}
                  onChange={(e) => setReportedTrappedOrInjured(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#D64545]"
                />
                <span>
                  <span className="font-semibold">
                    People reported trapped or injured
                  </span>
                  <span className="block text-xs opacity-85">
                    Immediately flags the case for human emergency response regardless of image classification.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div>
            <label
              htmlFor="additional-observations"
              className="block text-xs font-medium text-slate-700"
            >
              Additional Field Observations
            </label>
            <textarea
              id="additional-observations"
              rows={3}
              value={additionalObservations}
              onChange={(e) => setAdditionalObservations(e.target.value)}
              placeholder="Note viewing side, lighting limitations, gas/utility smells, or nearby hazards..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <p className="max-w-sm text-[11px] leading-snug text-slate-500">
              AI visual analysis provides preliminary triage only and never replaces licensed engineers.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F28C28] px-6 py-2.5 text-sm font-semibold text-[#142B45] transition-colors hover:bg-[#D9791C] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing Photo...</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  <span>Analyze Building</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
