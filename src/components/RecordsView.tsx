import { useState } from 'react';
import {
  Camera,
  Eye,
  FileText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BuildingRecord,
  DamageCategory,
  DisasterType,
  InspectionStatus,
  PriorityLevel,
} from '../types';
import {
  DAMAGE_CATEGORIES,
  DAMAGE_SHORT_LABELS,
  DISASTER_TYPES,
  INSPECTION_STATUSES,
  PRIORITY_META,
  PRIORITY_ORDER,
} from '../utils/constants';
import { filterBuildingRecords } from '../utils/validation';
import { ConfirmModal } from './ConfirmModal';
import { SafeImage } from './SafeImage';

interface RecordsViewProps {
  records: BuildingRecord[];
  onUpdateStatus: (recordId: string, status: InspectionStatus) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onViewReport: (recordId: string) => void;
  onStartAnalyze: () => void;
}

export function RecordsView({
  records,
  onUpdateStatus,
  onDeleteRecord,
  onViewReport,
  onStartAnalyze,
}: RecordsViewProps) {
  const [search, setSearch] = useState('');
  const [damageFilter, setDamageFilter] = useState<DamageCategory | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLevel | 'ALL'>('ALL');
  const [disasterFilter, setDisasterFilter] = useState<DisasterType | 'ALL'>('ALL');
  const [selectedRecord, setSelectedRecord] = useState<BuildingRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BuildingRecord | null>(null);

  const filtered = filterBuildingRecords(records, {
    search,
    damageCategory: damageFilter,
    priority: priorityFilter,
    disasterType: disasterFilter,
  });

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDeleteRecord(deleteTarget.id);
    if (selectedRecord?.id === deleteTarget.id) setSelectedRecord(null);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, report ID, or location..."
              aria-label="Search building records"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={damageFilter}
              onChange={(e) =>
                setDamageFilter(e.target.value as DamageCategory | 'ALL')
              }
              aria-label="Filter by damage category"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              <option value="ALL">All Damage Categories</option>
              {DAMAGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as PriorityLevel | 'ALL')
              }
              aria-label="Filter by emergency priority"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              <option value="ALL">All Priorities</option>
              {PRIORITY_ORDER.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={disasterFilter}
              onChange={(e) =>
                setDisasterFilter(e.target.value as DisasterType | 'ALL')
              }
              aria-label="Filter by disaster type"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              <option value="ALL">All Disasters</option>
              {DISASTER_TYPES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing {filtered.length} of {records.length} building records
          </span>
          {(search ||
            damageFilter !== 'ALL' ||
            priorityFilter !== 'ALL' ||
            disasterFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDamageFilter('ALL');
                setPriorityFilter('ALL');
                setDisasterFilter('ALL');
              }}
              className="font-medium text-[#142B45] hover:text-[#F28C28]"
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* Records Table */}
      {records.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Camera className="h-9 w-9 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-[#142B45]">
            No building records yet
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Analyze a building photograph to create your first persistent record with
            damage classification, priority reasoning, and report ID.
          </p>
          <button
            type="button"
            onClick={onStartAnalyze}
            className="mt-5 rounded-lg bg-[#F28C28] px-5 py-2.5 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C]"
          >
            Analyze Building
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500">
          No records match the current search or filter criteria.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#F4F7FA]/80 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Building</th>
                  <th className="px-4 py-3">Disaster</th>
                  <th className="px-4 py-3">AI Assessment</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Inspection Status</th>
                  <th className="px-4 py-3">Assessed</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rec) => {
                  const pMeta = PRIORITY_META[rec.priority.level];
                  return (
                    <tr key={rec.id} className="hover:bg-[#F4F7FA]/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <SafeImage
                            src={rec.imageDataUrl}
                            alt={rec.buildingName}
                            className="h-10 w-12 shrink-0 rounded-md border border-slate-200 object-cover"
                            fallbackLabel=""
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#142B45]">
                              {rec.buildingName}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              <span className="font-mono">{rec.buildingId}</span> ·{' '}
                              {rec.location}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {rec.disasterType}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#142B45]">
                        {DAMAGE_SHORT_LABELS[rec.analysis.damageCategory]}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-mono text-xs font-semibold ${pMeta.textClass}`}
                        >
                          {rec.priority.level}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Inspection status for ${rec.buildingName}`}
                          value={rec.inspectionStatus}
                          onChange={(e) =>
                            onUpdateStatus(
                              rec.id,
                              e.target.value as InspectionStatus
                            )
                          }
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-[#142B45]"
                        >
                          {INSPECTION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(rec.assessedAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(rec)}
                            aria-label={`View details for ${rec.buildingName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#142B45]"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewReport(rec.id)}
                            aria-label={`Open report for ${rec.buildingName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#142B45]"
                          >
                            <FileText className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(rec)}
                            aria-label={`Delete ${rec.buildingName}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-[#FDF2F2] hover:text-[#D64545]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-[#0D1E31]/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${selectedRecord.buildingName}`}
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs text-slate-500">
                  {selectedRecord.reportId} · {selectedRecord.buildingId}
                </p>
                <h2 className="mt-1 font-display text-lg font-bold text-[#142B45]">
                  {selectedRecord.buildingName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="Close record details"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-5 text-sm">
              <SafeImage
                src={selectedRecord.imageDataUrl}
                alt={selectedRecord.buildingName}
                className="h-56 w-full rounded-lg border border-slate-200 object-cover"
              />

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500">Location</dt>
                  <dd className="mt-0.5 font-medium text-[#142B45]">
                    {selectedRecord.location}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Disaster Type</dt>
                  <dd className="mt-0.5 font-medium text-[#142B45]">
                    {selectedRecord.disasterType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Classification</dt>
                  <dd className="mt-0.5 font-medium text-[#142B45]">
                    {selectedRecord.analysis.damageCategory}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Priority Level</dt>
                  <dd
                    className={`mt-0.5 font-mono font-semibold ${
                      PRIORITY_META[selectedRecord.priority.level].textClass
                    }`}
                  >
                    {selectedRecord.priority.level} ({selectedRecord.priority.score}/100)
                  </dd>
                </div>
              </dl>

              <div>
                <h3 className="text-xs font-semibold text-[#142B45]">
                  Visual Assessment Summary
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  {selectedRecord.analysis.summary}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#142B45]">
                  Priority Reasons
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">
                  {selectedRecord.priority.reasons.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onViewReport(selectedRecord.id)}
                  className="flex-1 rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D3B5E]"
                >
                  Open Full Report
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedRecord)}
                  className="rounded-lg border border-[#F3C6C6] px-4 py-2 text-sm font-medium text-[#D64545] hover:bg-[#FDF2F2]"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete building record?"
        description={
          deleteTarget
            ? `This will permanently remove "${deleteTarget.buildingName}" (${deleteTarget.buildingId}) and its report ${deleteTarget.reportId} from local storage.`
            : ''
        }
        confirmLabel="Delete Record"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
