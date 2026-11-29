import React from 'react';
import { CalendarClock, ArrowLeft } from 'lucide-react';

interface StaffAttendanceShiftLogsProps {
  onReturnToTelemetry?: () => void;
  onNavigateToShiftPlanner?: () => void;
}

/**
 * Attendance & shift logs — BACKEND API GAP, not connected.
 *
 * The Spring Boot backend has no attendance / timesheet / payroll domain, so
 * there is no endpoint to source a staff roster, clock-in/out trail, worked
 * hours or payroll from. This view used to render a fabricated roster with
 * localStorage-backed clock simulations; that is gone. Rather than pretend, we
 * state plainly that the capability is not wired and never show made-up data.
 * See the plan's standing assumption: staff attendance/shifts stays OUT as a
 * backend domain.
 */
export const StaffAttendanceShiftLogs: React.FC<StaffAttendanceShiftLogsProps> = ({
  onReturnToTelemetry,
}) => (
  <div className="space-y-4">
    <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-2xl">
          <CalendarClock className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-display font-black text-xl text-foreground">Attendance &amp; Shift Logs</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Timesheet history and payroll for the store</p>
        </div>
      </div>
      {onReturnToTelemetry && (
        <button
          type="button"
          onClick={onReturnToTelemetry}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-bold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Operations Telemetry</span>
        </button>
      )}
    </div>

    <div className="p-10 bg-card text-card-foreground rounded-2xl border border-dashed border-amber-500/40 shadow-xs flex flex-col items-center justify-center text-center gap-3">
      <div className="p-4 bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-2xl">
        <CalendarClock className="w-8 h-8" />
      </div>
      <h3 className="font-display font-black text-lg text-foreground">BACKEND API GAP — not connected</h3>
      <p className="max-w-md text-sm text-muted-foreground">
        There is no backend attendance, timesheet or payroll service yet, so real clock-in/out records and
        worked-hours cannot be shown here. This panel is deliberately left unpopulated instead of displaying
        fabricated roster or clock data. When the attendance domain ships, this view will read it from the API.
      </p>
    </div>
  </div>
);
