import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  AppSettings,
  AssistantLanguage,
  AssistantMessage,
  BuildingRecord,
  ChatThread,
  EarthquakeEvent,
  EonetEvent,
  FirmsHotspot,
  GdacsEvent,
  InspectionStatus,
  NavSection,
  SatelliteComparisonRecord,
  SavedLocation,
} from './types';
import { DEFAULT_SETTINGS } from './utils/constants';
import {
  clearAllLocalData,
  deleteLocation,
  deleteRecord,
  deleteSatComparison,
  loadChatThreads,
  loadLocations,
  loadRecords,
  loadSatComparisons,
  loadSettings,
  saveChatThreads,
  saveLocation,
  saveRecord,
  saveSatComparison,
  saveSettings,
} from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { AssistantView } from './components/AssistantView';
import { GlobalMapView } from './components/GlobalMapView';
import { SatelliteView } from './components/SatelliteView';
import { SatelliteCompareView } from './components/SatelliteCompareView';
import { EarthquakesView } from './components/EarthquakesView';
import { FloodsView } from './components/FloodsView';
import { CyclonesView } from './components/CyclonesView';
import { FiresView } from './components/FiresView';
import { OtherDisastersView } from './components/OtherDisastersView';
import { AnalyzeView } from './components/AnalyzeView';
import { RecordsView } from './components/RecordsView';
import { PrioritiesView } from './components/PrioritiesView';
import { ReportsView } from './components/ReportsView';
import { AlertCenterView } from './components/AlertCenterView';
import { SettingsView } from './components/SettingsView';

function makeThread(language: AssistantLanguage): ChatThread {
  return {
    id: crypto.randomUUID(),
    title: 'New Conversation',
    language,
    messages: [],
    updatedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [buildingTab, setBuildingTab] = useState<'assess' | 'records'>('assess');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [booting, setBooting] = useState(true);

  // Local persisted state
  const [records, setRecords] = useState<BuildingRecord[]>([]);
  const [locations, setLocations] = useState<SavedLocation[]>([]);
  const [satComparisons, setSatComparisons] = useState<SatelliteComparisonRecord[]>([]);
  const [focusSatComparison, setFocusSatComparison] = useState<SatelliteComparisonRecord | null>(null);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Live public disaster feeds
  const [quakeRange, setQuakeRange] = useState<'day' | 'week' | 'month'>('week');
  const [earthquakes, setEarthquakes] = useState<EarthquakeEvent[]>([]);
  const [quakeError, setQuakeError] = useState<string | null>(null);
  const [eonetEvents, setEonetEvents] = useState<EonetEvent[]>([]);
  const [gdacsEvents, setGdacsEvents] = useState<GdacsEvent[]>([]);
  const [firmsHotspots, setFirmsHotspots] = useState<FirmsHotspot[]>([]);
  const [firmsConfigured, setFirmsConfigured] = useState(false);
  const [firmsMessage, setFirmsMessage] = useState('');
  const [feedsLoading, setFeedsLoading] = useState(false);
  const [feedsUpdatedAt, setFeedsUpdatedAt] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const refreshEarthquakes = useCallback(async (range: 'day' | 'week' | 'month') => {
    try {
      const res = await fetch(`/api/earthquakes?range=${range}`);
      const json = await res.json();
      setEarthquakes(json.events || []);
      setQuakeError(json.available === false ? json.message : null);
    } catch {
      setQuakeError('Network error reaching USGS Earthquake API.');
    }
  }, []);

  const refreshAllFeeds = useCallback(
    async (rangeOverride?: 'day' | 'week' | 'month') => {
      setFeedsLoading(true);
      const targetRange = rangeOverride ?? quakeRange;
      try {
        await Promise.allSettled([
          fetch(`/api/earthquakes?range=${targetRange}`)
            .then((r) => r.json())
            .then((val) => {
              setEarthquakes(val.events || []);
              setQuakeError(val.available === false ? val.message : null);
            })
            .catch(() => {
              setQuakeError('Unable to reach USGS Earthquake feed.');
            }),
          fetch('/api/eonet?days=60')
            .then((r) => r.json())
            .then((val) => {
              setEonetEvents(val.events || []);
            })
            .catch(() => {}),
          fetch('/api/gdacs')
            .then((r) => r.json())
            .then((val) => {
              setGdacsEvents(val.events || []);
            })
            .catch(() => {}),
          fetch('/api/firms?days=1')
            .then((r) => r.json())
            .then((val) => {
              setFirmsConfigured(Boolean(val.configured));
              setFirmsHotspots(val.events || []);
              setFirmsMessage(val.message || '');
            })
            .catch(() => {}),
        ]);

        setFeedsUpdatedAt(new Date().toISOString());
      } finally {
        setFeedsLoading(false);
      }
    },
    [quakeRange]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [recs, locs, cfg, sats] = await Promise.all([
        loadRecords(),
        loadLocations(),
        loadSettings(),
        loadSatComparisons(),
      ]);
      if (cancelled) return;
      const loadedThreads = loadChatThreads();
      const initialThreads =
        loadedThreads.length > 0 ? loadedThreads : [makeThread(cfg.preferredLanguage || 'en')];

      setRecords(recs);
      setLocations(locs);
      setSettings(cfg);
      setSatComparisons(sats);
      setThreads(initialThreads);
      setActiveThreadId(initialThreads[0].id);
      setBooting(false);
    })();
    refreshAllFeeds('week');
    return () => {
      cancelled = true;
    };
  }, []);

  const persistThreads = (next: ChatThread[]) => {
    setThreads(next);
    saveChatThreads(next);
  };

  const handleNewThread = (lang: AssistantLanguage) => {
    const t = makeThread(lang);
    persistThreads([t, ...threads]);
    setActiveThreadId(t.id);
  };

  const handleAppendMessage = (threadId: string, msg: AssistantMessage) => {
    setThreads((prev) => {
      const next = prev.map((t) => {
        if (t.id !== threadId) return t;
        const messages = [...t.messages, msg];
        const title =
          t.messages.length === 0 && msg.role === 'user'
            ? msg.content.slice(0, 36) + (msg.content.length > 36 ? '…' : '')
            : t.title;
        return { ...t, title, messages, updatedAt: new Date().toISOString() };
      });
      saveChatThreads(next);
      return next;
    });
  };

  const handleClearActiveThread = (threadId: string) => {
    persistThreads(
      threads.map((t) =>
        t.id === threadId ? { ...t, messages: [], title: 'New Conversation' } : t
      )
    );
    showToast('Conversation cleared');
  };

  const handleDeleteThread = (threadId: string) => {
    const remaining = threads.filter((t) => t.id !== threadId);
    const next = remaining.length > 0 ? remaining : [makeThread(settings.preferredLanguage)];
    persistThreads(next);
    if (activeThreadId === threadId) setActiveThreadId(next[0].id);
  };

  const handleLanguageChange = (threadId: string, lang: AssistantLanguage) => {
    persistThreads(threads.map((t) => (t.id === threadId ? { ...t, language: lang } : t)));
  };

  const handleSaveRecord = async (record: BuildingRecord) => {
    await saveRecord(record);
    setRecords((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
    setSelectedReportId(record.id);
    showToast(`Saved report ${record.reportId}`);
  };

  const handleUpdateStatus = async (recordId: string, status: InspectionStatus) => {
    const target = records.find((r) => r.id === recordId);
    if (!target) return;
    const updated: BuildingRecord = {
      ...target,
      inspectionStatus: status,
      updatedAt: new Date().toISOString(),
    };
    await saveRecord(updated);
    setRecords((prev) => prev.map((r) => (r.id === recordId ? updated : r)));
    showToast(`Updated ${target.buildingId} to ${status}`);
  };

  const handleDeleteRecord = async (recordId: string) => {
    await deleteRecord(recordId);
    setRecords((prev) => prev.filter((r) => r.id !== recordId));
    if (selectedReportId === recordId) setSelectedReportId(null);
    showToast('Building record deleted');
  };

  const handleSaveLocation = async (loc: SavedLocation) => {
    await saveLocation(loc);
    setLocations((prev) => [loc, ...prev]);
    showToast(`Saved "${loc.label}"`);
  };

  const handleDeleteLocation = async (id: string) => {
    await deleteLocation(id);
    setLocations((prev) => prev.filter((l) => l.id !== id));
    showToast('Location removed');
  };

  const handleSaveSettings = async (next: AppSettings) => {
    await saveSettings(next);
    setSettings(next);
    showToast('Preferences saved');
  };

  const handleSaveSatComparison = async (comp: SatelliteComparisonRecord) => {
    await saveSatComparison(comp);
    setSatComparisons((prev) => [comp, ...prev.filter((c) => c.id !== comp.id)]);
    showToast(`Saved comparison ${comp.reportId}`);
  };

  const handleDeleteSatComparison = async (id: string) => {
    await deleteSatComparison(id);
    setSatComparisons((prev) => prev.filter((c) => c.id !== id));
    if (focusSatComparison?.id === id) setFocusSatComparison(null);
    showToast('Comparison removed');
  };

  const handleClearAll = async () => {
    await clearAllLocalData();
    const freshThread = makeThread(settings.preferredLanguage);
    persistThreads([freshThread]);
    setActiveThreadId(freshThread.id);
    setRecords([]);
    setLocations([]);
    setSatComparisons([]);
    setFocusSatComparison(null);
    setSelectedReportId(null);
    showToast('All local data cleared');
  };

  const handleViewReport = (recordId: string) => {
    setSelectedReportId(recordId);
    setActiveSection('reports');
  };

  const criticalCount = records.filter((r) => r.priority.level === 'CRITICAL').length;
  const totalAlerts =
    gdacsEvents.length + earthquakes.filter((q) => q.mag >= 4.5 || q.tsunami).length;
  const totalChatMessages = threads.reduce((acc, t) => acc + t.messages.length, 0);

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#142B45]">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        criticalCount={criticalCount}
        alertCount={totalAlerts}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Header
          activeSection={activeSection}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onQuickAnalyze={() => {
            setBuildingTab('assess');
            setActiveSection('analyze');
          }}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {booting ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading SiteScan disaster intelligence platform...</span>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  records={records}
                  earthquakes={earthquakes}
                  eonetEvents={eonetEvents}
                  gdacsEvents={gdacsEvents}
                  feedsLoading={feedsLoading}
                  feedsUpdatedAt={feedsUpdatedAt}
                  onRefreshFeeds={() => refreshAllFeeds()}
                  onNavigate={setActiveSection}
                  onInspectRecord={handleViewReport}
                />
              )}

              {activeSection === 'assistant' && (
                <AssistantView
                  threads={threads}
                  activeThreadId={activeThreadId}
                  onSelectThread={setActiveThreadId}
                  onNewThread={handleNewThread}
                  onAppendMessage={handleAppendMessage}
                  onClearActiveThread={handleClearActiveThread}
                  onDeleteThread={handleDeleteThread}
                  onLanguageChange={handleLanguageChange}
                  defaultLanguage={settings.preferredLanguage}
                  records={records}
                  earthquakes={earthquakes}
                  eonetEvents={eonetEvents}
                  gdacsEvents={gdacsEvents}
                />
              )}

              {activeSection === 'map' && (
                <GlobalMapView
                  earthquakes={earthquakes}
                  eonetEvents={eonetEvents}
                  gdacsEvents={gdacsEvents}
                  firmsHotspots={firmsHotspots}
                  records={records}
                  savedLocations={locations}
                  satComparisons={satComparisons}
                  focusSatComparison={focusSatComparison}
                  loadingFeeds={feedsLoading}
                  onRefreshFeeds={() => refreshAllFeeds()}
                  onSaveMonitoredLocation={handleSaveLocation}
                />
              )}

              {activeSection === 'satellite' && <SatelliteView />}

              {activeSection === 'satellite-compare' && (
                <SatelliteCompareView
                  comparisons={satComparisons}
                  settings={settings}
                  onSaveComparison={handleSaveSatComparison}
                  onDeleteComparison={handleDeleteSatComparison}
                  onOpenOnGlobalMap={(rec) => {
                    setFocusSatComparison(rec);
                    setActiveSection('map');
                  }}
                />
              )}

              {activeSection === 'earthquakes' && (
                <EarthquakesView
                  events={earthquakes}
                  loading={feedsLoading}
                  error={quakeError}
                  fetchedAt={feedsUpdatedAt}
                  range={quakeRange}
                  onRangeChange={(r) => {
                    setQuakeRange(r);
                    refreshEarthquakes(r);
                  }}
                  onRefresh={() => refreshEarthquakes(quakeRange)}
                />
              )}

              {activeSection === 'floods' && (
                <FloodsView eonetEvents={eonetEvents} gdacsEvents={gdacsEvents} />
              )}

              {activeSection === 'cyclones' && (
                <CyclonesView eonetEvents={eonetEvents} gdacsEvents={gdacsEvents} />
              )}

              {activeSection === 'fires' && (
                <FiresView
                  eonetEvents={eonetEvents}
                  firmsHotspots={firmsHotspots}
                  firmsConfigured={firmsConfigured}
                  firmsMessage={firmsMessage}
                />
              )}

              {activeSection === 'other' && (
                <OtherDisastersView
                  earthquakes={earthquakes}
                  eonetEvents={eonetEvents}
                  gdacsEvents={gdacsEvents}
                />
              )}

              {activeSection === 'analyze' && (
                <div className="space-y-5">
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
                    <button
                      type="button"
                      onClick={() => setBuildingTab('assess')}
                      className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                        buildingTab === 'assess'
                          ? 'bg-white text-[#142B45] shadow-sm'
                          : 'text-slate-600 hover:text-[#142B45]'
                      }`}
                    >
                      New Assessment
                    </button>
                    <button
                      type="button"
                      onClick={() => setBuildingTab('records')}
                      className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                        buildingTab === 'records'
                          ? 'bg-white text-[#142B45] shadow-sm'
                          : 'text-slate-600 hover:text-[#142B45]'
                      }`}
                    >
                      Building Records ({records.length})
                    </button>
                  </div>

                  {buildingTab === 'assess' ? (
                    <AnalyzeView
                      settings={settings}
                      onSaveRecord={handleSaveRecord}
                      onViewReport={handleViewReport}
                    />
                  ) : (
                    <RecordsView
                      records={records}
                      onUpdateStatus={handleUpdateStatus}
                      onDeleteRecord={handleDeleteRecord}
                      onViewReport={handleViewReport}
                      onStartAnalyze={() => setBuildingTab('assess')}
                    />
                  )}
                </div>
              )}

              {activeSection === 'priorities' && (
                <PrioritiesView
                  records={records}
                  onUpdateStatus={handleUpdateStatus}
                  onViewReport={handleViewReport}
                  onStartAnalyze={() => {
                    setBuildingTab('assess');
                    setActiveSection('analyze');
                  }}
                />
              )}

              {activeSection === 'reports' && (
                <ReportsView
                  records={records}
                  settings={settings}
                  initialReportId={selectedReportId}
                  onStartAnalyze={() => {
                    setBuildingTab('assess');
                    setActiveSection('analyze');
                  }}
                />
              )}

              {activeSection === 'alerts' && (
                <AlertCenterView
                  earthquakes={earthquakes}
                  eonetEvents={eonetEvents}
                  gdacsEvents={gdacsEvents}
                  savedLocations={locations}
                  onSaveLocation={handleSaveLocation}
                  onDeleteLocation={handleDeleteLocation}
                />
              )}

              {activeSection === 'settings' && (
                <SettingsView
                  settings={settings}
                  records={records}
                  locations={locations}
                  chatCount={totalChatMessages}
                  firmsConfigured={firmsConfigured}
                  onSaveSettings={handleSaveSettings}
                  onClearAll={handleClearAll}
                />
              )}
            </>
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-lg bg-[#142B45] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
