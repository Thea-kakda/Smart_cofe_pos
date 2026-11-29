import { RoleCode } from './auth';

export type ShiftStation = 'BARISTA' | 'KITCHEN' | 'BAKERY' | 'POS' | 'SUPERVISOR';

export interface ShiftStaffMember {
  id: string;
  staffCode: string;
  name: string;
  role: RoleCode;
  primaryStation: ShiftStation;
  avatarUrl?: string;
  hourlyRate: number;
  maxWeeklyHours: number;
  currentWeeklyHours: number;
  skills: string[];
  isAvailableToday: boolean;
  phone?: string;
}

export interface ShiftAssignment {
  id: string;
  staffId: string;
  staffName: string;
  role: RoleCode;
  station: ShiftStation;
  startTime: string; // e.g., "06:30"
  endTime: string;   // e.g., "14:30"
  shiftName: string; // e.g., "Morning Rush Prep"
  breakMinutes?: number;
  notes?: string;
}

export interface HourlyDemandForecast {
  hour: number;          // 6 to 21 (06:00 to 21:00)
  timeLabel: string;     // "08:00"
  projectedOrders: number;
  projectedRevenue: number;
  isPeak: boolean;
  peakLabel?: string;    // "Morning Commuter Surge"
  recommendedStaff: number;
  scheduledStaff: number;
  stationBreakdown?: Record<ShiftStation, { recommended: number; scheduled: number }>;
}

export interface ShiftOptimizationSuggestion {
  id: string;
  type: 'UNDERSTAFFED_PEAK' | 'OVERSTAFFED_LULL' | 'SKILL_MISMATCH' | 'OVERTIME_WARNING';
  hourRange: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  description: string;
  recommendedAction: string;
  impact: string;
}
