export interface PlatformModuleInfo {
  id: string;
  label: string;
  category: 'POS & Dining' | 'PMS & Lodging' | 'Operations & Management';
  description: string;
}

export const PLATFORM_MODULES: PlatformModuleInfo[] = [
  // POS & Dining
  {
    id: 'pos',
    label: 'POS Register & Terminal',
    category: 'POS & Dining',
    description: 'High-speed touch screen checkout, quick sales, barcode scanning',
  },
  {
    id: 'orders',
    label: 'Live Orders & Billing',
    category: 'POS & Dining',
    description: 'Live order tracking, bill settlement, split payments, refunds',
  },
  {
    id: 'tables',
    label: 'Dining Tables & Floor Plan',
    category: 'POS & Dining',
    description: 'Interactive restaurant floor visualizer, table seating & transfers',
  },
  {
    id: 'menu',
    label: 'Menu & Product Catalog',
    category: 'POS & Dining',
    description: 'Dishes, beverages, categories, variants, and pricing rules',
  },
  {
    id: 'kitchen',
    label: 'Kitchen Display (KDS)',
    category: 'POS & Dining',
    description: 'Real-time kitchen order tickets (KOT) and chef prep tracking',
  },
  {
    id: 'bar',
    label: 'Bar & Beverage Management',
    category: 'POS & Dining',
    description:
      'Liquor stock, milliliter pour tracking, speed rail uncorking, spillage, and sales reports',
  },

  // PMS & Lodging
  {
    id: 'pms_hub',
    label: 'PMS Overview & Hub',
    category: 'PMS & Lodging',
    description: 'Hotel occupancy rates, RevPAR, ADR, and quick front-desk summary',
  },
  {
    id: 'pms_rooms',
    label: 'Rooms & Housekeeping',
    category: 'PMS & Lodging',
    description: 'Room inventory, room types, cleaning status, and maintenance',
  },
  {
    id: 'pms_reservations',
    label: 'Reservations & Stays',
    category: 'PMS & Lodging',
    description: 'Booking calendar, check-in, check-out, guest registration',
  },
  {
    id: 'pms_front_desk',
    label: 'Front Desk & Guest Folios',
    category: 'PMS & Lodging',
    description: 'Room charges, guest invoices, folios, and deposit collection',
  },
  {
    id: 'channel_manager',
    label: 'Channel Manager (OTA)',
    category: 'PMS & Lodging',
    description:
      'Connect Booking.com, Agoda, Airbnb, Expedia, Tripadvisor, and iCal calendars with room/rate mappings and live availability sync',
  },
  {
    id: 'pms_simplified_guest_ids',
    label: 'Simplified Guest Count & Multi-NIC Capture',
    category: 'PMS & Lodging',
    description:
      'Opt-in custom booking modal: replaces Nationality & Adults/Children with total people count, requires primary NIC/Passport, and allows adding additional guest NIC/Passports up to the guest count.',
  },
  {
    id: 'pms_referral_commissions',
    label: 'Booking Commissions',
    category: 'PMS & Lodging',
    description:
      'Opt-in internal booking commission tracker (default Rs. 500 per booking, editable) with payout status and commission ledger.',
  },

  // Operations & Management
  {
    id: 'inventory',
    label: 'Stock & Inventory Control',
    category: 'Operations & Management',
    description: 'Stock management, purchase orders, ingredient tracking, recipes',
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    category: 'Operations & Management',
    description: 'Financial reports, sales analytics, shift audits, and P&L',
  },
  {
    id: 'settings',
    label: 'Settings & Staff Access',
    category: 'Operations & Management',
    description: 'Hotel configuration, tax rates, staff roster, and user roles',
  },
  {
    id: 'dashboard',
    label: 'Executive Live Dashboard',
    category: 'Operations & Management',
    description: 'Real-time business performance, revenue cards, and today’s stats',
  },
  {
    id: 'ai_copilot',
    label: 'AI Hotel Operations Co-Pilot',
    category: 'Operations & Management',
    description:
      'Autonomous trilingual AI assistant for room turnaround, reservations, stock alerts, voice dictation, and multi-model LLM chat.',
  },
  {
    id: 'hrm',
    label: 'HRM, Shift Roster & Payroll Suite',
    category: 'Operations & Management',
    description:
      'Employee directory, hotel duty roster, daily attendance, leave management, salary advances, EPF/ETF, and 10% service charge payroll.',
  },
];

export interface AiTierDefinition {
  aiTier: 'TIER_1_BASIC' | 'TIER_2_SPECIFIC' | 'TIER_3_ALL';
  subscribedProviders: string[];
  monthlyRequestLimit: number;
  monthlyTokenLimit: number;
}

export interface PricingPackageDefinition {
  id: string;
  name: string;
  badge: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  defaultModules: string[];
  maxProperties: number;
  maxRooms: number | null;
  maxStaff: number | null;
  aiTier?: AiTierDefinition;
  popular?: boolean;
}

export const PRICING_PACKAGES: Record<string, PricingPackageDefinition> = {
  POS_STARTER: {
    id: 'POS_STARTER',
    name: 'POS Express & Dining',
    badge: 'Restaurant / Cafe',
    description:
      'Engineered for standalone cafes, restaurants, bars, and cloud kitchens.',
    monthlyPrice: 9500.0,
    annualPrice: 95000.0,
    defaultModules: [
      'pos',
      'orders',
      'tables',
      'menu',
      'kitchen',
      'bar',
      'reports',
      'settings',
      'dashboard',
      'ai_copilot',
    ],
    maxProperties: 1,
    maxRooms: 0,
    maxStaff: 5,
    aiTier: {
      aiTier: 'TIER_1_BASIC',
      subscribedProviders: ['internal'],
      monthlyRequestLimit: 1000,
      monthlyTokenLimit: 500000,
    },
  },
  PMS_BOUTIQUE: {
    id: 'PMS_BOUTIQUE',
    name: 'Boutique Hotel & PMS',
    badge: 'Lodging / B&B',
    description:
      'Purpose-built for boutique hotels, motels, guest houses, and homestays.',
    monthlyPrice: 16000.0,
    annualPrice: 160000.0,
    defaultModules: [
      'pms_hub',
      'pms_rooms',
      'pms_reservations',
      'pms_front_desk',
      'channel_manager',
      'reports',
      'settings',
      'dashboard',
      'ai_copilot',
    ],
    maxProperties: 1,
    maxRooms: 25,
    maxStaff: 8,
    aiTier: {
      aiTier: 'TIER_1_BASIC',
      subscribedProviders: ['internal'],
      monthlyRequestLimit: 1500,
      monthlyTokenLimit: 750000,
    },
  },
  HOSPITALITY_PRO: {
    id: 'HOSPITALITY_PRO',
    name: 'Hospitality Pro (Full)',
    badge: 'Full Hotel & Dining',
    description:
      'Unified hotel lodging + in-house restaurant dining, room service, and stock management.',
    monthlyPrice: 29000.0,
    annualPrice: 290000.0,
    popular: true,
    defaultModules: [
      'pos',
      'orders',
      'tables',
      'menu',
      'kitchen',
      'bar',
      'pms_hub',
      'pms_rooms',
      'pms_reservations',
      'pms_front_desk',
      'channel_manager',
      'inventory',
      'hrm',
      'reports',
      'settings',
      'dashboard',
      'ai_copilot',
    ],
    maxProperties: 2,
    maxRooms: 60,
    maxStaff: 20,
    aiTier: {
      aiTier: 'TIER_2_SPECIFIC',
      subscribedProviders: ['internal', 'gemini', 'groq'],
      monthlyRequestLimit: 5000,
      monthlyTokenLimit: 2500000,
    },
  },
  ENTERPRISE_SUITE: {
    id: 'ENTERPRISE_SUITE',
    name: 'Enterprise All-In-One',
    badge: 'Resorts & Chains',
    description:
      'Unlimited power for resorts, hotel chains, and multi-branch operations with VIP support.',
    monthlyPrice: 65000.0,
    annualPrice: 650000.0,
    defaultModules: [
      'pos',
      'orders',
      'tables',
      'menu',
      'kitchen',
      'pms_hub',
      'pms_rooms',
      'pms_reservations',
      'pms_front_desk',
      'channel_manager',
      'inventory',
      'hrm',
      'reports',
      'settings',
      'dashboard',
      'ai_copilot',
    ],
    maxProperties: 10,
    maxRooms: null,
    maxStaff: null,
    aiTier: {
      aiTier: 'TIER_3_ALL',
      subscribedProviders: ['internal', 'gemini', 'groq', 'openai', 'claude', 'deepseek'],
      monthlyRequestLimit: 25000,
      monthlyTokenLimit: 10000000,
    },
  },
  CUSTOM: {
    id: 'CUSTOM',
    name: 'Custom Tailored Plan',
    badge: 'Bespoke Setup',
    description:
      'Hand-picked module matrix and custom operational quotas configured by company manager.',
    monthlyPrice: 0.0,
    annualPrice: 0.0,
    defaultModules: [
      'pos',
      'orders',
      'pms_hub',
      'pms_rooms',
      'pms_reservations',
      'channel_manager',
      'reports',
      'settings',
      'dashboard',
      'ai_copilot',
    ],
    maxProperties: 1,
    maxRooms: 30,
    maxStaff: 10,
    aiTier: {
      aiTier: 'TIER_2_SPECIFIC',
      subscribedProviders: ['internal', 'gemini', 'groq'],
      monthlyRequestLimit: 3000,
      monthlyTokenLimit: 1500000,
    },
  },
};
