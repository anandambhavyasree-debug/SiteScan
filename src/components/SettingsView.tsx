import { useState } from 'react';
import { Check, Download, Info, Trash2 } from 'lucide-react';
import type {
  AppSettings,
  AssistantLanguage,
  BuildingRecord,
  DisasterType,
  SavedLocation,
} from '../types';
import { DISASTER_TYPES, SAFETY_DISCLAIMER } from '../utils/constants';
import { LANGUAGE_OPTIONS } from '../utils/disasters';
import { ConfirmModal } from './ConfirmModal';

interface SettingsViewProps {
  settings: AppSettings;
  records: BuildingRecord[];
  locations: SavedLocation[];
  chatCount: number;
  firmsConfigured: boolean;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onClearAll: () => Promise<void>;
}

export function SettingsView({
  settings,
  records,
  locations,
  chatCount,
  firmsConfigured,
  onSaveSettings,
  onClearAll,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(draft);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2500);
  };

  const handleExportJson = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      application: 'SiteScan',
      settings: draft,
      records,
      locations,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sitescan_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[#142B45]">
            Workspace, Language & Report Preferences
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure defaults for generated SiteScan reports, building forms, and the multilingual AI Disaster Assistant.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-org" className="block text-xs font-medium text-slate-700">
              Organization / Team Name
            </label>
            <input
              id="set-org"
              type="text"
              value={draft.organizationName}
              onChange={(e) => setDraft({ ...draft, organizationName: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#142B45]"
            />
          </div>
          <div>
            <label htmlFor="set-inspector" className="block text-xs font-medium text-slate-700">
              Default Inspector Name
            </label>
            <input
              id="set-inspector"
              type="text"
              value={draft.inspectorName}
              onChange={(e) => setDraft({ ...draft, inspectorName: e.target.value })}
              placeholder="Optional name for PDF reports"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#142B45]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-disaster" className="block text-xs font-medium text-slate-700">
              Default Disaster Category
            </label>
            <select
              id="set-disaster"
              value={draft.defaultDisasterType}
              onChange={(e) => setDraft({ ...draft, defaultDisasterType: e.target.value as DisasterType })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              {DISASTER_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-lang" className="block text-xs font-medium text-slate-700">
              Default Chatbot Language
            </label>
            <select
              id="set-lang"
              value={draft.preferredLanguage}
              onChange={(e) => setDraft({ ...draft, preferredLanguage: e.target.value as AssistantLanguage })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel} ({l.label})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#142B45]">
          <input
            type="checkbox"
            checked={draft.showNumericConfidence}
            onChange={(e) => setDraft({ ...draft, showNumericConfidence: e.target.checked })}
            className="h-4 w-4 accent-[#142B45]"
          />
          <span className="text-xs font-medium">
            Show numeric confidence (%) alongside High/Medium/Low
          </span>
        </label>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          {savedFeedback && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#269B69]">
              <Check className="h-3.5 w-3.5" />
              Preferences saved
            </span>
          )}
          <button
            type="submit"
            className="rounded-lg bg-[#142B45] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D3B5E]"
          >
            Save Preferences
          </button>
        </div>
      </form>

      {/* Connected Public Data Sources */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-[#142B45]">
          <Info className="h-4 w-4 text-[#142B45]" />
          <span>Public Data Source Configuration</span>
        </h3>
        <ul className="divide-y divide-slate-100 text-xs text-slate-600">
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">USGS Earthquake GeoJSON API</span>
            <span className="text-[#269B69] font-medium">Active (no key required)</span>
          </li>
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">NASA EONET v3 Natural Events</span>
            <span className="text-[#269B69] font-medium">Active (no key required)</span>
          </li>
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">NASA GIBS Satellite Tiles & OpenStreetMap</span>
            <span className="text-[#269B69] font-medium">Active (no key required)</span>
          </li>
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">Open-Meteo Weather & Forecast API</span>
            <span className="text-[#269B69] font-medium">Active (no key required)</span>
          </li>
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">GDACS Global Disaster Alerts (UN/EC)</span>
            <span className="text-[#1F4F73] font-medium">Public feed (live availability)</span>
          </li>
          <li className="flex items-center justify-between py-2">
            <span className="font-medium text-[#142B45]">NASA FIRMS Fire Hotspots</span>
            <span className={firmsConfigured ? 'text-[#269B69] font-medium' : 'text-[#B85E0A] font-medium'}>
              {firmsConfigured ? 'Configured via NASA_FIRMS_MAP_KEY' : 'Optional key not set'}
            </span>
          </li>
        </ul>
      </section>

      {/* Local Data Management */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="text-base font-semibold text-[#142B45]">
          Local Data Management
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Building assessments, saved monitored locations, and conversation history persist locally in your browser.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="font-display text-xl font-bold tabular-nums text-[#142B45]">{records.length}</p>
            <p className="text-xs text-slate-500">Building Records</p>
          </div>
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="font-display text-xl font-bold tabular-nums text-[#142B45]">{locations.length}</p>
            <p className="text-xs text-slate-500">Monitored Locations</p>
          </div>
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="font-display text-xl font-bold tabular-nums text-[#142B45]">{chatCount}</p>
            <p className="text-xs text-slate-500">Chat Messages</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#142B45] hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>Export JSON Backup</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearAll(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#F3C6C6] bg-[#FDF2F2] px-4 py-2 text-sm font-medium text-[#D64545] hover:bg-[#FADEDE]"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear All Local Data</span>
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-[#F4F7FA] p-5 text-xs leading-relaxed text-slate-600">
        <strong className="text-[#142B45]">Safety & Methodology Note:</strong> {SAFETY_DISCLAIMER}
      </section>

      <ConfirmModal
        open={confirmClearAll}
        title="Clear all SiteScan data?"
        description="This permanently removes all building records, generated reports, saved locations, and chat threads stored in this browser."
        confirmLabel="Clear All Data"
        onConfirm={async () => {
          await onClearAll();
          setConfirmClearAll(false);
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
}
