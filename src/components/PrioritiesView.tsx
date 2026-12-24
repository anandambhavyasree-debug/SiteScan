import { AlertTriangle, Camera, FileText } from 'lucide-react';
import type { BuildingRecord, InspectionStatus } from '../types';
import {
  INSPECTION_STATUSES,
  PRIORITY_META,
  PRIORITY_ORDER,
} from '../utils/constants';

interface PrioritiesViewProps {
  records: BuildingRecord[];
  onUpdateStatus: (recordId: string, status: InspectionStatus) => Promise<void>;
  onViewReport: (recordId: string) => void;
  onStartAnalyze: () => void;
}

export function PrioritiesView({
  records,
  onUpdateStatus,
  onViewReport,
  onStartAnalyze,
}: PrioritiesViewProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-[#142B45]">
          Emergency Response Prioritization
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Every analyzed building is assigned a transparent priority based on visible
          damage severity, reported structural instability, occupancy status, trapped or
          injured reports, risk of further damage, and disaster type.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {PRIORITY_ORDER.map((level) => {
            const meta = PRIORITY_META[level];
            const count = records.filter((r) => r.priority.level === level).length;
            return (
              <div
                key={level}
                className={`rounded-lg border p-4 ${meta.softBgClass} ${meta.borderClass}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-xs font-bold ${meta.textClass}`}>
                    {level}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#142B45]">
                    {count}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-snug text-slate-700">
                  {meta.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {records.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Camera className="h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-[#142B45]">
            No prioritized buildings yet
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Analyze a building photograph to populate the emergency triage queue with
            transparent priority assignments.
          </p>
          <button
            type="button"
            onClick={onStartAnalyze}
            className="mt-5 rounded-lg bg-[#F28C28] px-5 py-2.5 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C]"
          >
            Analyze Building
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {PRIORITY_ORDER.map((level) => {
            const group = records
              .filter((r) => r.priority.level === level)
              .sort((a, b) => {
                if (a.priority.immediateHumanResponse !== b.priority.immediateHumanResponse) {
                  return a.priority.immediateHumanResponse ? -1 : 1;
                }
                return b.priority.score - a.priority.score;
              });

            if (group.length === 0) return null;
            const meta = PRIORITY_META[level];

            return (
              <section key={level} className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h3 className={`font-display text-sm font-bold ${meta.textClass}`}>
                    {level} — {meta.description}
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {group.length} {group.length === 1 ? 'case' : 'cases'}
                  </span>
                </div>

                <div className="space-y-3">
                  {group.map((rec) => (
                    <article
                      key={rec.id}
                      className="rounded-xl border border-slate-200 bg-white p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-medium text-[#142B45]">
                              {rec.buildingId}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.disasterType}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.occupancyStatus}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Score {rec.priority.score}/100
                            </span>
                          </div>
                          <h4 className="mt-1 font-display text-base font-bold text-[#142B45]">
                            {rec.buildingName}
                          </h4>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {rec.location} · Visible class:{' '}
                            <strong className="font-medium text-slate-700">
                              {rec.analysis.damageCategory}
                            </strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Update status for ${rec.buildingName}`}
                            value={rec.inspectionStatus}
                            onChange={(e) =>
                              onUpdateStatus(
                                rec.id,
                                e.target.value as InspectionStatus
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#142B45]"
                          >
                            {INSPECTION_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onViewReport(rec.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#142B45] hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Report</span>
                          </button>
                        </div>
                      </div>

                      {rec.priority.immediateHumanResponse && (
                        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#F3C6C6] bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#9B1C1C]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D64545]" />
                          <span>
                            <strong>Immediate Human Emergency Response Flag:</strong>{' '}
                            Trapped or injured persons reported. Contact local emergency
                            services immediately.
                          </span>
                        </div>
                      )}

                      <div className="mt-4 rounded-lg bg-[#F4F7FA] p-3.5">
                        <p className="text-xs font-semibold text-[#142B45]">
                          Reasons for {rec.priority.level} assignment
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-700">
                          {rec.priority.reasons.map((reason, idx) => (
                            <li key={idx}>• {reason}</li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-[#F4F7FA] p-4 text-xs leading-relaxed text-slate-600">
        AI prioritization recommendations are strictly preliminary triage guidance and must
        never replace emergency services or licensed structural engineers.
      </div>
    </div>
  );
}
