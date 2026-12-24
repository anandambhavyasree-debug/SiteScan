import { useEffect, useState } from 'react';
import { AlertTriangle, Camera, Download, FileText, Printer } from 'lucide-react';
import type { AppSettings, BuildingRecord } from '../types';
import { PRIORITY_META, SAFETY_DISCLAIMER } from '../utils/constants';
import { downloadAssessmentPdf } from '../utils/pdfReport';
import { SafeImage } from './SafeImage';

interface ReportsViewProps {
  records: BuildingRecord[];
  settings: AppSettings;
  initialReportId?: string | null;
  onStartAnalyze: () => void;
}

export function ReportsView({
  records,
  settings,
  initialReportId,
  onStartAnalyze,
}: ReportsViewProps) {
  const [activeId, setActiveId] = useState<string | null>(
    initialReportId ?? records[0]?.id ?? null
  );

  useEffect(() => {
    if (initialReportId && records.some((r) => r.id === initialReportId)) {
      setActiveId(initialReportId);
    } else if (!activeId && records[0]) {
      setActiveId(records[0].id);
    } else if (activeId && !records.some((r) => r.id === activeId)) {
      setActiveId(records[0]?.id ?? null);
    }
  }, [initialReportId, records, activeId]);

  const active = records.find((r) => r.id === activeId) ?? null;

  if (records.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <FileText className="h-9 w-9 text-slate-300" />
        <h2 className="mt-3 text-base font-semibold text-[#142B45]">
          No generated reports yet
        </h2>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          Every completed building damage analysis automatically generates a structured
          SiteScan report ready for PDF download.
        </p>
        <button
          type="button"
          onClick={onStartAnalyze}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#F28C28] px-5 py-2.5 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C]"
        >
          <Camera className="h-4 w-4" />
          <span>Analyze Building</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Report list */}
      <aside className="no-print space-y-2 lg:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-[#142B45]">
            Generated Reports ({records.length})
          </h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {records.map((rec) => {
              const isSelected = rec.id === active?.id;
              const pMeta = PRIORITY_META[rec.priority.level];
              return (
                <li key={rec.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(rec.id)}
                    className={`w-full rounded-lg px-3 py-3 text-left transition-colors ${
                      isSelected ? 'bg-[#142B45] text-white' : 'hover:bg-[#F4F7FA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-xs font-medium ${
                          isSelected ? 'text-[#F28C28]' : 'text-slate-500'
                        }`}
                      >
                        {rec.reportId}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          isSelected ? 'text-white' : pMeta.textClass
                        }`}
                      >
                        {rec.priority.level}
                      </span>
                    </div>
                    <p
                      className={`mt-1 truncate text-sm font-semibold ${
                        isSelected ? 'text-white' : 'text-[#142B45]'
                      }`}
                    >
                      {rec.buildingName}
                    </p>
                    <p
                      className={`mt-0.5 truncate text-xs ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {rec.buildingId} · {new Date(rec.assessedAt).toLocaleDateString()}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* Report preview */}
      <div className="lg:col-span-8">
        {active && (
          <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {/* Report Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 bg-[#142B45] px-6 py-5 text-white">
              <div>
                <p className="text-xs font-medium text-[#F28C28]">
                  SiteScan Assessment Report
                </p>
                <h2 className="mt-1 font-display text-xl font-bold">
                  {active.buildingName}
                </h2>
                <p className="mt-1 font-mono text-xs text-slate-300">
                  {active.reportId} · {active.buildingId} ·{' '}
                  {new Date(active.assessedAt).toLocaleString()}
                </p>
              </div>
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadAssessmentPdf(active, settings)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F28C28] px-4 py-2 text-xs font-semibold text-[#142B45] hover:bg-[#D9791C] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>

            <div className="space-y-6 p-6">
              {active.priority.immediateHumanResponse && (
                <div className="flex items-start gap-3 rounded-lg border border-[#F3C6C6] bg-[#FDF2F2] p-4 text-xs text-[#9B1C1C]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D64545]" />
                  <span>
                    <strong>Immediate Human Emergency Response Flagged:</strong>{' '}
                    {active.priority.actionDetail}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-[#F4F7FA]/70 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Damage Classification (Visual Only)
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[#142B45]">
                    {active.analysis.damageCategory}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    AI Confidence: {active.analysis.confidenceLevel}
                    {settings.showNumericConfidence
                      ? ` (${active.analysis.confidenceScore}%)`
                      : ''}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium text-slate-500">
                    Emergency Priority
                  </p>
                  <p
                    className={`mt-1 font-display text-lg font-bold ${
                      PRIORITY_META[active.priority.level].textClass
                    }`}
                  >
                    {active.priority.level}
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                    Triage Score: {active.priority.score}/100
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <SafeImage
                  src={active.imageDataUrl}
                  alt={active.buildingName}
                  className="h-56 w-full rounded-lg border border-slate-200 object-cover"
                />
                <dl className="grid grid-cols-2 gap-3 text-xs content-start">
                  <div>
                    <dt className="text-slate-500">Building ID</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#142B45]">
                      {active.buildingId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Disaster Type</dt>
                    <dd className="mt-0.5 font-medium text-[#142B45]">
                      {active.disasterType}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-500">Location</dt>
                    <dd className="mt-0.5 font-medium text-[#142B45]">
                      {active.location}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Coordinates</dt>
                    <dd className="mt-0.5 font-mono text-[#142B45]">
                      {active.latitude != null && active.longitude != null
                        ? `${active.latitude}, ${active.longitude}`
                        : 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Occupancy</dt>
                    <dd className="mt-0.5 font-medium text-[#142B45]">
                      {active.occupancyStatus}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Inspection Status</dt>
                    <dd className="mt-0.5 font-medium text-[#142B45]">
                      {active.inspectionStatus}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Organization</dt>
                    <dd className="mt-0.5 font-medium text-[#142B45]">
                      {settings.organizationName || 'SiteScan Field Response'}
                    </dd>
                  </div>
                </dl>
              </div>

              <section>
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Summary & Recommended Next Steps
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {active.analysis.summary}
                </p>
                <p className="mt-2 rounded-lg bg-[#F4F7FA] p-3 text-sm text-[#142B45]">
                  <strong>Recommended Action:</strong> {active.analysis.recommendedAction}
                </p>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Visible Damage Observations
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {active.analysis.observations.map((obs, i) => (
                    <li key={i}>• {obs}</li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Supporting Image Evidence
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {active.analysis.imageEvidence.map((ev, i) => (
                    <li key={i}>• {ev}</li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Priority Assignment Reasons
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {active.priority.reasons.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Limitations (AI Screening vs. Engineering Assessment)
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-600">
                  {active.analysis.limitations.map((lim, i) => (
                    <li key={i}>• {lim}</li>
                  ))}
                </ul>
              </section>

              <div className="rounded-lg border border-slate-200 bg-[#F4F7FA] p-4 text-xs leading-relaxed text-slate-600">
                <strong className="text-[#142B45]">Safety Disclaimer:</strong>{' '}
                {SAFETY_DISCLAIMER}
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
