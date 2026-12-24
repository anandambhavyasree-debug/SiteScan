import {
  Activity,
  AlertTriangle,
  Bell,
  Building2,
  CloudRain,
  FileText,
  Flame,
  GitCompareArrows,
  Globe2,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Satellite,
  Settings,
  ShieldCheck,
  Wind,
  X,
} from 'lucide-react';
import type { NavSection } from '../types';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  criticalCount: number;
  alertCount: number;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Disaster Chatbot', icon: MessageSquare },
  { id: 'map', label: 'Global Disaster Map', icon: Globe2 },
  { id: 'satellite', label: 'Satellite Monitoring', icon: Satellite },
  { id: 'satellite-compare', label: 'Satellite Damage Comparison', icon: GitCompareArrows },
  { id: 'earthquakes', label: 'Earthquake Monitoring', icon: Activity },
  { id: 'floods', label: 'Flood Monitoring', icon: CloudRain },
  { id: 'cyclones', label: 'Cyclone Monitoring', icon: Wind },
  { id: 'fires', label: 'Forest Fire Monitoring', icon: Flame },
  { id: 'other', label: 'Other Disasters', icon: Layers },
  { id: 'analyze', label: 'Building Assessment', icon: Building2 },
  { id: 'priorities', label: 'Emergency Priorities', icon: AlertTriangle },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'alerts', label: 'Alert Center', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  mobileOpen,
  onCloseMobile,
  criticalCount,
  alertCount,
}: SidebarProps) {
  const handleSelect = (id: NavSection) => {
    onSelect(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#142B45] text-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F28C28] text-[#142B45]">
            <ShieldCheck className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-white">
            SiteScan
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Primary navigation">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const countHint =
              item.id === 'priorities' && criticalCount > 0
                ? String(criticalCount)
                : item.id === 'alerts' && alertCount > 0
                  ? String(alertCount)
                  : null;

            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition-colors duration-100 ${
                    isActive
                      ? 'bg-[#1D3B5E] text-white'
                      : 'text-slate-200/85 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#F28C28]' : 'text-slate-300'
                      }`}
                    />
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </span>
                  {countHint && (
                    <span
                      className={`ml-2 font-mono text-[11px] tabular-nums ${
                        item.id === 'priorities' ? 'text-[#FCA5A5]' : 'text-slate-300'
                      }`}
                    >
                      {countHint}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-white/10 px-5 py-3.5">
        <p className="text-[11px] font-medium leading-snug text-slate-200">
          See Disasters. Understand Damage. Prioritize Response.
        </p>
        <p className="mt-1 text-[10.5px] leading-snug text-slate-400">
          AI screening supports—never replaces—official agencies or engineers.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {navContent}
      </aside>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#0D1E31]/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}
