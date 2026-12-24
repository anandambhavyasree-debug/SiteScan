import type {
  AppSettings,
  DamageCategory,
  DisasterType,
  FurtherDamageRisk,
  InspectionStatus,
  OccupancyStatus,
  PriorityLevel,
} from '../types';

export const HERO_BANNER_IMAGE =
  '/src/assets/images/sitescan_hero_banner_1798022761783.jpg';

export const SAMPLE_FIELD_PHOTOS: Array<{
  id: string;
  label: string;
  disasterType: DisasterType;
  suggestedBuildingId: string;
  suggestedName: string;
  src: string;
  caption: string;
}> = [
  {
    id: 'sample-eq',
    label: 'Earthquake Facade Photo',
    disasterType: 'Earthquake',
    suggestedBuildingId: 'EQ-DEMO-01',
    suggestedName: 'Reinforced Concrete Corner Block',
    src: '/src/assets/images/sample_earthquake_building_1798022760591.jpg',
    caption: 'Diagonal shear cracks, spalled concrete corner, and street debris.',
  },
  {
    id: 'sample-fl',
    label: 'Flood Exterior Photo',
    disasterType: 'Flood',
    suggestedBuildingId: 'FL-DEMO-02',
    suggestedName: 'Two-Story Residential House',
    src: '/src/assets/images/sample_flood_building_1798022759730.jpg',
    caption: 'Receded waterline stain, damp plaster peeling, and ground debris.',
  },
  {
    id: 'sample-fi',
    label: 'Fire Damage Photo',
    disasterType: 'Fire',
    suggestedBuildingId: 'FI-DEMO-03',
    suggestedName: 'Brick Commercial Storefront',
    src: '/src/assets/images/sample_fire_building_1798022761628.jpg',
    caption: 'Soot plumes above broken upper windows and charred roof fascia.',
  },
];

export const DISASTER_TYPES: DisasterType[] = [
  'Earthquake',
  'Flood',
  'Cyclone',
  'Fire',
  'Landslide',
];

export const DAMAGE_CATEGORIES: DamageCategory[] = [
  'No Visible Damage',
  'Minor Visible Damage',
  'Moderate Visible Damage',
  'Severe Visible Damage',
  'Possible Partial or Complete Collapse',
];

export const OCCUPANCY_STATUSES: OccupancyStatus[] = [
  'Occupied',
  'Evacuated',
  'Vacant',
  'Critical Facility',
  'Unknown',
];

export const FURTHER_DAMAGE_RISKS: FurtherDamageRisk[] = [
  'Low',
  'Moderate',
  'High',
];

export const INSPECTION_STATUSES: InspectionStatus[] = [
  'Pending Review',
  'Inspection Scheduled',
  'In Progress',
  'Inspected',
  'Access Restricted',
];

export const PRIORITY_ORDER: PriorityLevel[] = [
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
];

export const DAMAGE_COLORS: Record<DamageCategory, string> = {
  'No Visible Damage': '#269B69',
  'Minor Visible Damage': '#3B82A6',
  'Moderate Visible Damage': '#F28C28',
  'Severe Visible Damage': '#D64545',
  'Possible Partial or Complete Collapse': '#8B1E24',
};

export const DAMAGE_SHORT_LABELS: Record<DamageCategory, string> = {
  'No Visible Damage': 'None Visible',
  'Minor Visible Damage': 'Minor',
  'Moderate Visible Damage': 'Moderate',
  'Severe Visible Damage': 'Severe',
  'Possible Partial or Complete Collapse': 'Possible Collapse',
};

export const PRIORITY_META: Record<
  PriorityLevel,
  {
    label: string;
    color: string;
    textClass: string;
    softBgClass: string;
    borderClass: string;
    description: string;
  }
> = {
  CRITICAL: {
    label: 'Critical',
    color: '#D64545',
    textClass: 'text-[#B42323]',
    softBgClass: 'bg-[#FDF2F2]',
    borderClass: 'border-[#F3C6C6]',
    description:
      'Immediate emergency inspection and restricted access assessment.',
  },
  HIGH: {
    label: 'High',
    color: '#F28C28',
    textClass: 'text-[#B85E0A]',
    softBgClass: 'bg-[#FEF6ED]',
    borderClass: 'border-[#F7D7B5]',
    description: 'Urgent professional inspection.',
  },
  MEDIUM: {
    label: 'Medium',
    color: '#2F6F9F',
    textClass: 'text-[#1F4F73]',
    softBgClass: 'bg-[#F0F6FA]',
    borderClass: 'border-[#C7DCEB]',
    description: 'Scheduled professional inspection.',
  },
  LOW: {
    label: 'Low',
    color: '#269B69',
    textClass: 'text-[#1A744D]',
    softBgClass: 'bg-[#EFF8F4]',
    borderClass: 'border-[#BFE3D3]',
    description: 'Routine follow-up inspection.',
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  inspectorName: '',
  organizationName: 'SiteScan Field Response',
  defaultDisasterType: 'Earthquake',
  showNumericConfidence: true,
  preferredLanguage: 'en',
};

export const SAFETY_DISCLAIMER =
  'AI visual observations are strictly preliminary screening outputs based only on the uploaded photograph. They cannot detect hidden, internal, foundation, or subsurface structural damage and never declare a building safe to enter or occupy. Always defer to local emergency services and licensed structural engineers.';
