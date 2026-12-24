import { Camera, Menu } from 'lucide-react';
import type { NavSection } from '../types';

interface HeaderProps {
  activeSection: NavSection;
  onOpenMobile: () => void;
  onQuickAnalyze: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  assistant: 'AI Disaster Chatbot',
  map: 'Global Disaster Map',
  satellite: 'Satellite Monitoring',
  'satellite-compare': 'Satellite Damage Comparison',
  earthquakes: 'Earthquake Monitoring',
  floods: 'Flood Monitoring',
  cyclones: 'Cyclone Monitoring',
  fires: 'Forest Fire Monitoring',
  other: 'Other Disasters',
  analyze: 'Building Damage Assessment',
  priorities: 'Emergency Priorities',
  reports: 'Reports',
  alerts: 'Alert Center',
  settings: 'Settings',
};

export function Header({
  activeSection,
  onOpenMobile,
  onQuickAnalyze,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open navigation menu"
          className="rounded-lg border border-slate-200 p-2 text-[#142B45] hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="hidden text-slate-400 sm:inline whitespace-nowrap">
            SiteScan
          </span>
          <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-base font-semibold text-[#142B45] truncate whitespace-nowrap">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      {activeSection !== 'analyze' && activeSection !== 'dashboard' && (
        <button
          type="button"
          onClick={onQuickAnalyze}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F28C28] px-3 py-2 text-xs font-semibold text-[#142B45] transition-colors hover:bg-[#D9791C] whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 sm:text-sm"
        >
          <Camera className="h-4 w-4 shrink-0" />
          <span className="sm:hidden">Assess</span>
          <span className="hidden sm:inline">Assess Building</span>
        </button>
      )}
    </header>
  );
}
