import { RoleCode } from './auth';
import { ShiftStation } from './shift';

export type AttendanceStatus = 'CLOCKED_IN' | 'COMPLETED' | 'ON_BREAK' | 'LATE' | 'OVERTIME' | 'ABSENT';

export interface ShiftAttendanceLog {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  role: RoleCode;
  station: ShiftStation;
  storeId: string;
  date: string; // "YYYY-MM-DD"
  clockInTime: string; // "HH:mm" or ISO
  clockOutTime: string | null; // "HH:mm" or null if currently clocked in
  scheduledStartTime: string; // "HH:mm"
  scheduledEndTime: string; // "HH:mm"
  breakDurationMinutes: number; // e.g., 30
  netHoursWorked: number; // calculated hours excluding breaks
  regularHours: number; // up to 8.0 hours
  overtimeHours: number; // beyond 8.0 hours or scheduled shift
  hourlyRate: number; // e.g. 6.50 ($/hr)
  overtimeMultiplier: number; // standard 1.5x
  regularPay: number; // regularHours * hourlyRate
  overtimePay: number; // overtimeHours * (hourlyRate * overtimeMultiplier)
  totalGrossPay: number; // regularPay + overtimePay
  status: AttendanceStatus;
  notes?: string;
  overtimeApproved?: boolean;
  clockInMethod: 'PIN' | 'MANAGER_OVERRIDE' | 'POS_TERMINAL' | 'BIOMETRIC';
  clockInTimestamp: string; // Full ISO timestamp
  clockOutTimestamp?: string; // Full ISO timestamp
}

export interface AttendancePayrollSummary {
  totalStaffCount: number;
  currentlyClockedInCount: number;
  totalHoursWorked: number;
  totalRegularHours: number;
  totalOvertimeHours: number;
  totalPayrollLiability: number;
  averageHourlyRate: number;
  averageShiftDurationHours: number;
}

export type ShiftAuditActionType =
  | 'MANUAL_EDIT'
  | 'MANAGER_CLOCK_IN'
  | 'MANAGER_CLOCK_OUT'
  | 'BREAK_TOGGLE'
  | 'SHIFT_CREATED'
  | 'SHIFT_DELETED'
  | 'OVERTIME_APPROVED'
  | 'QR_BADGE_SCAN'
  | 'OVERRUN_ALERT_ACKNOWLEDGED'
  | 'OVERRUN_ALERT_CLOCKOUT';

export interface ShiftFieldDiff {
  fieldName: string;
  fieldLabel: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

export interface ShiftOverrunAlert {
  id: string;
  shiftId: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  role: RoleCode;
  station: ShiftStation;
  shiftDate: string;
  clockInTime: string;
  clockOutTime: string | null;
  scheduledStartTime: string;
  scheduledEndTime: string;
  scheduledDurationMinutes: number;
  actualDurationMinutes: number;
  excessMinutes: number; // actualDurationMinutes - scheduledDurationMinutes
  thresholdMinutes: number; // default 15
  status: AttendanceStatus;
  isClockedIn: boolean;
  hourlyRate: number;
  estimatedOverrunCost: number;
  severity: 'WARNING' | 'CRITICAL'; // CRITICAL if excess > 30m
  detectedAt: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
}

export interface ShiftAuditLog {
  id: string;
  shiftId: string;
  action: ShiftAuditActionType;
  staffId: string;
  staffCode: string;
  staffName: string;
  managerId: string;
  managerName: string;
  managerRole: string;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  summary: string;
  reason?: string;
  terminalId: string;
  diffs: ShiftFieldDiff[];
}
