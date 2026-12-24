import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Film,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Paperclip,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AssistantLanguage,
  AssistantMessage,
  BuildingRecord,
  ChatAttachment,
  ChatThread,
  EarthquakeEvent,
  EonetEvent,
  GdacsEvent,
} from '../types';
import { extractVideoKeyframes, LANGUAGE_OPTIONS } from '../utils/disasters';
import { computeDashboardStats } from '../utils/validation';
import { ConfirmModal } from './ConfirmModal';

interface AssistantViewProps {
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onNewThread: (language: AssistantLanguage) => void;
  onAppendMessage: (threadId: string, msg: AssistantMessage) => void;
  onClearActiveThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onLanguageChange: (threadId: string, lang: AssistantLanguage) => void;
  defaultLanguage: AssistantLanguage;
  records: BuildingRecord[];
  earthquakes: EarthquakeEvent[];
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
}

const STARTER_PROMPTS: Record<AssistantLanguage, string[]> = {
  en: [
    'Summarize the current global earthquakes and active disaster alerts.',
    'Explain how NASA GIBS satellite imagery differs from live drone video.',
    'What should a family do immediately after an earthquake or flood warning?',
    'How does SiteScan assign CRITICAL vs HIGH building damage priority?',
  ],
  te: [
    'ప్రస్తుత ప్రపంచ భూకంపాలు మరియు విపత్తు హెచ్చరికలను సంగ్రహంగా చెప్పండి.',
    'భూకంపం లేదా వరద హెచ్చరిక వచ్చిన తర్వాత వెంటనే ఏ జాగ్రత్తలు తీసుకోవాలి?',
    'SiteScan భవన నష్ట వర్గీకరణ ఎలా పనిచేస్తుంది?',
    'ఉపగ్రహ చిత్రాలు మరియు ప్రత్యక్ష ఫోటోల మధ్య తేడా ఏమిటి?',
  ],
  hi: [
    'वर्तमान वैश्विक भूकंपों और सक्रिय आपदा अलर्ट का सारांश बताएं।',
    'भूकंप या बाढ़ की चेतावनी के तुरंत बाद क्या सुरक्षा कदम उठाने चाहिए?',
    'SiteScan भवन क्षति प्राथमिकता (CRITICAL बनाम HIGH) कैसे तय करता है?',
    'उपग्रह छवियों (NASA GIBS) की सीमाएं क्या हैं?',
  ],
};

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AssistantView({
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onAppendMessage,
  onClearActiveThread,
  onDeleteThread,
  onLanguageChange,
  defaultLanguage,
  records,
  earthquakes,
  eonetEvents,
  gdacsEvents,
}: AssistantViewProps) {
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const language: AssistantLanguage = activeThread?.language ?? defaultLanguage;
  const messages = activeThread?.messages ?? [];

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  // Voice Speech-to-Text
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Text-to-Speech
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  // Camera capture
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen]);

  const langMeta = LANGUAGE_OPTIONS.find((l) => l.code === language) ?? LANGUAGE_OPTIONS[0];

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakMessage = (msg: AssistantMessage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceError('Text-to-speech is not supported in this browser.');
      return;
    }
    if (speakingMsgId === msg.id) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(msg.content);
    const targetLang = LANGUAGE_OPTIONS.find((l) => l.code === (msg.language ?? language));
    utterance.lang = targetLang?.bcp47 ?? 'en-US';
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const toggleListening = () => {
    setVoiceError('');
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError(
        'Voice input (Speech Recognition) is not supported in this browser. Try Chrome or Edge over HTTPS/localhost, or type your message.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = langMeta.bcp47;
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        } else {
          setVoiceError('No speech was detected. Please try speaking again.');
        }
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(
            'Microphone permission was denied. Allow microphone access in your browser settings and retry.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Check your microphone and try again.');
        } else if (event.error === 'audio-capture') {
          setVoiceError('No working microphone was detected on this device.');
        } else {
          setVoiceError(`Speech recognition stopped (${event.error}). Please retry.`);
        }
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone recognition. Please retry.');
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setAttaching(true);
    try {
      const added: ChatAttachment[] = [];
      for (const file of Array.from(fileList).slice(0, 4)) {
        const type = file.type.toLowerCase();
        if (file.size > 20 * 1024 * 1024) {
          setError(`"${file.name}" exceeds the 20 MB limit.`);
          continue;
        }
        if (type.startsWith('image/')) {
          if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) {
            setError(`Unsupported image format: ${file.name}. Use JPG, PNG, or WebP.`);
            continue;
          }
          if (file.size > 8 * 1024 * 1024) {
            setError(`Image "${file.name}" exceeds 8 MB.`);
            continue;
          }
          const dataUrl = await readAsDataUrl(file);
          added.push({
            id: crypto.randomUUID(),
            name: file.name,
            mimeType: type === 'image/jpg' ? 'image/jpeg' : type,
            kind: 'image',
            dataUrl,
          });
        } else if (type === 'application/pdf') {
          if (file.size > 8 * 1024 * 1024) {
            setError(`PDF "${file.name}" exceeds 8 MB.`);
            continue;
          }
          const dataUrl = await readAsDataUrl(file);
          added.push({
            id: crypto.randomUUID(),
            name: file.name,
            mimeType: 'application/pdf',
            kind: 'pdf',
            dataUrl,
          });
        } else if (type.startsWith('video/')) {
          try {
            const frames = await extractVideoKeyframes(file, 3);
            for (const frame of frames) {
              added.push({
                id: crypto.randomUUID(),
                name: frame.name,
                mimeType: 'image/jpeg',
                kind: 'video-frame',
                dataUrl: frame.dataUrl,
                note: `Extracted keyframe at ${frame.timestampSec}s (audio track not analyzed)`,
              });
            }
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : 'Could not extract frames from the selected video.'
            );
          }
        } else {
          setError(
            `Unsupported file "${file.name}". Supported: JPG, PNG, WebP, PDF, and browser-playable videos.`
          );
        }
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added].slice(0, 6));
      }
    } finally {
      setAttaching(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser or context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError('Camera permission denied or no camera detected.');
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setAttachments((prev) =>
      [
        ...prev,
        {
          id: crypto.randomUUID(),
          name: `camera_${Date.now()}.jpg`,
          mimeType: 'image/jpeg',
          kind: 'image' as const,
          dataUrl,
        },
      ].slice(0, 6)
    );
    closeCamera();
  };

  const sendMessage = async (rawText?: string) => {
    if (!activeThread) return;
    const text = (rawText ?? input).trim();
    if ((!text && attachments.length === 0) || loading) return;

    setError('');
    setInput('');
    const currentAttachments = [...attachments];
    setAttachments([]);

    const userMsg: AssistantMessage = {
      id: crypto.randomUUID(),
      threadId: activeThread.id,
      role: 'user',
      content: text || 'Inspect attached media/document.',
      language,
      attachments: currentAttachments.map((a) => ({
        name: a.name,
        kind: a.kind,
        previewUrl: a.kind !== 'pdf' ? a.dataUrl : undefined,
      })),
      createdAt: new Date().toISOString(),
    };
    onAppendMessage(activeThread.id, userMsg);
    setLoading(true);

    try {
      const stats = computeDashboardStats(records);
      const topQuakes = earthquakes
        .slice(0, 5)
        .map((q) => `M${q.mag.toFixed(1)} ${q.place} (${new Date(q.time).toISOString().slice(0, 10)})`)
        .join('; ');
      const topEonet = eonetEvents
        .slice(0, 5)
        .map((e) => `${e.categoryTitle}: ${e.title}`)
        .join('; ');
      const topGdacs = gdacsEvents
        .slice(0, 4)
        .map((g) => `[${g.alertLevel}] ${g.name} (${g.country})`)
        .join('; ');

      const contextSummary = [
        `SiteScan Building Assessments: ${stats.totalAnalyzed} total, ${stats.severeDamageCases} severe/collapse, ${stats.requiringInspection} requiring inspection, ${stats.immediateLifeSafetyFlags} immediate human-response flags.`,
        earthquakes.length > 0
          ? `USGS Earthquake API (${earthquakes.length} recent loaded): ${topQuakes}`
          : 'USGS Earthquake API: No events loaded yet.',
        eonetEvents.length > 0
          ? `NASA EONET v3 (${eonetEvents.length} open events): ${topEonet}`
          : 'NASA EONET v3: No events loaded yet.',
        gdacsEvents.length > 0
          ? `GDACS (${gdacsEvents.length} alerts): ${topGdacs}`
          : 'GDACS: No active feed items loaded.',
      ].join('\n');

      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          language,
          history: messages.slice(-8).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          attachments: currentAttachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            dataUrl: a.dataUrl,
          })),
          contextSummary,
        }),
      });

      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setError(payload?.message || 'Unable to reach AI Disaster Assistant. Please retry.');
        return;
      }

      onAppendMessage(activeThread.id, {
        id: crypto.randomUUID(),
        threadId: activeThread.id,
        role: 'assistant',
        content: payload.reply,
        language,
        createdAt: payload.createdAt || new Date().toISOString(),
      });
    } catch {
      setError('Network error while contacting the assistant. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid h-[calc(100vh-8.5rem)] min-h-[580px] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Conversation History Sidebar */}
      <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-3">
        <div className="border-b border-slate-200 p-3">
          <button
            type="button"
            onClick={() => onNewThread(language)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#142B45] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>New Chat</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {threads.map((t) => {
            const isActive = t.id === activeThread?.id;
            return (
              <div
                key={t.id}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs ${
                  isActive ? 'bg-[#F4F7FA] font-semibold text-[#142B45]' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectThread(t.id)}
                  className="min-w-0 flex-1 text-left truncate"
                >
                  {t.title}
                </button>
                {threads.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteThread(t.id)}
                    aria-label={`Delete conversation ${t.title}`}
                    className="rounded p-1 text-slate-400 hover:text-[#D64545]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Chat Window */}
      <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-9">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#142B45]">
              AI Disaster Assistant
            </h2>
            <p className="text-xs text-slate-500">
              Voice, image, PDF & video-frame analysis · Live USGS / NASA EONET / GDACS context
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Assistant language"
              value={language}
              onChange={(e) => {
                if (activeThread) {
                  onLanguageChange(activeThread.id, e.target.value as AssistantLanguage);
                }
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#142B45]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeLabel} ({opt.label})
                </option>
              ))}
            </select>
            {speakingMsgId && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D64545] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B93838]"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#D64545]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Camera modal inline */}
        {cameraOpen && (
          <div className="border-b border-slate-200 bg-[#0D1E31] p-4">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="mx-auto max-h-56 rounded-lg"
            />
            <div className="mt-3 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={snapPhoto}
                className="rounded-lg bg-[#F28C28] px-4 py-1.5 text-xs font-semibold text-[#142B45]"
              >
                Capture Photo
              </button>
              <button
                type="button"
                onClick={closeCamera}
                className="rounded-lg border border-white/25 px-4 py-1.5 text-xs text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-5">
          {messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
              <h3 className="font-display text-lg font-semibold text-[#142B45]">
                Ask in English, Telugu, or Hindi
              </h3>
              <p className="mt-1 max-w-lg text-xs text-slate-500">
                Type, speak with your microphone, or attach disaster photos, satellite screenshots,
                PDF inspection reports, or short videos (up to 3 keyframes extracted locally).
              </p>
              <div className="mt-5 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTER_PROMPTS[language].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="rounded-lg border border-slate-200 bg-[#F4F7FA]/70 px-3.5 py-2.5 text-left text-xs font-medium text-[#142B45] hover:border-[#F28C28] hover:bg-white"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#142B45] text-white'
                      : 'border border-slate-200 bg-[#F4F7FA] text-[#142B45]'
                  }`}
                >
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {msg.attachments.map((att, idx) =>
                        att.previewUrl ? (
                          <img
                            key={idx}
                            src={att.previewUrl}
                            alt={att.name}
                            className="h-20 w-24 rounded-md border border-white/20 object-cover"
                          />
                        ) : (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-[11px]"
                          >
                            <FileText className="h-3 w-3" />
                            <span>{att.name}</span>
                          </span>
                        )
                      )}
                    </div>
                  )}
                  <p>{msg.content}</p>
                  <div
                    className={`mt-2 flex items-center justify-between gap-3 text-[10px] ${
                      msg.role === 'user' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      {msg.role === 'user' ? 'You' : 'SiteScan AI'} ·{' '}
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => speakMessage(msg)}
                        className="inline-flex items-center gap-1 font-medium text-[#142B45] hover:text-[#F28C28]"
                      >
                        {speakingMsgId === msg.id ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>Listen</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F4F7FA] px-4 py-2.5 text-xs text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#142B45]" />
                <span>Analyzing with Gemini...</span>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Status / Errors */}
        {(error || voiceError || cameraError) && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-t border-[#F3C6C6] bg-[#FDF2F2] px-4 py-2 text-xs text-[#9B1C1C]"
          >
            <span>{error || voiceError || cameraError}</span>
            <button
              type="button"
              onClick={() => {
                setError('');
                setVoiceError('');
                setCameraError('');
              }}
              aria-label="Dismiss error"
              className="rounded p-0.5 hover:bg-[#FADEDE]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {listening && (
          <div className="flex items-center justify-between border-t border-[#F7D7B5] bg-[#FEF6ED] px-4 py-2 text-xs font-medium text-[#B85E0A]">
            <span>Listening ({langMeta.label})... speak clearly into your microphone.</span>
            <button
              type="button"
              onClick={toggleListening}
              className="font-semibold underline"
            >
              Stop listening
            </button>
          </div>
        )}

        {/* Attachment previews */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-slate-200 bg-[#F4F7FA]/60 px-4 py-2.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
              >
                {att.kind === 'pdf' ? (
                  <FileText className="h-4 w-4 text-[#D64545]" />
                ) : att.kind === 'video-frame' ? (
                  <Film className="h-4 w-4 text-[#142B45]" />
                ) : (
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="h-6 w-6 rounded object-cover"
                  />
                )}
                <span className="max-w-[140px] truncate text-[#142B45]">
                  {att.name}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                  }
                  aria-label={`Remove attachment ${att.name}`}
                  className="text-slate-400 hover:text-[#D64545]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Input toolbar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-1.5 border-t border-slate-200 bg-white px-3 py-3 sm:gap-2 sm:px-4"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf,video/*"
            className="sr-only"
            aria-label="Attach image, PDF, or video"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={attaching}
            aria-label="Attach image, PDF, or video"
            title="Attach image, PDF, or video"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 hover:text-[#142B45]"
          >
            {attaching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Paperclip className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={openCamera}
            aria-label="Capture photo from camera"
            title="Capture photo"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 hover:text-[#142B45]"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleListening}
            aria-label={listening ? 'Stop voice recording' : 'Start voice input'}
            title={listening ? 'Stop listening' : `Voice input (${langMeta.label})`}
            className={`rounded-lg border p-2 transition-colors ${
              listening
                ? 'border-[#D64545] bg-[#FDF2F2] text-[#D64545]'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#142B45]'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask in ${langMeta.label}...`}
            aria-label="Message AI Disaster Assistant"
            disabled={loading}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-[#F4F7FA]/50 px-3 py-2 text-sm text-[#142B45] focus:border-[#142B45] focus:bg-white"
          />
          <button
            type="submit"
            disabled={loading || (!input.trim() && attachments.length === 0)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F28C28] px-3.5 py-2 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      <ConfirmModal
        open={confirmClear}
        title="Clear current conversation?"
        description="This removes all messages in the active chat thread."
        confirmLabel="Clear Chat"
        onConfirm={() => {
          if (activeThread) onClearActiveThread(activeThread.id);
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read attachment.'));
    reader.readAsDataURL(file);
  });
}
