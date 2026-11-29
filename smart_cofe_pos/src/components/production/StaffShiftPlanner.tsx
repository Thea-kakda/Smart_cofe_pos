import React from 'react';
import { CalendarRange, ArrowLeft } from 'lucide-react';

interface StaffShiftPlannerProps {
  onReturnToTelemetry?: () => void;
  onNavigateToAttendance?: () => void;
}

/**
 * Shift planner — BACKEND API GAP, not connected.
 *
 * The backend exposes no shift-scheduling domain, so there is no authoritative
 * roster, shift definition or assignment to plan against. This view previously
 * built its week from a fabricated staff roster and hard-coded shift presets;
 * those mock imports are removed. We state the gap honestly rather than let a
 * manager plan against imaginary people and hours. See the plan's standing
 * assumption: staff attendance/shifts stays OUT as a backend domain.
 */
export const StaffShiftPlanner: React.FC<StaffShiftPlannerProps> = ({
  onReturnToTelemetry,
}) => (
  <div className="space-y-4">
    <div className="p-4 bg-card text-card-foreground rounded-2xl border border-border shadow-xs flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 rounded-2xl">
          <CalendarRange className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-display font-black text-xl text-foreground">Shift Planner</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Weekly staff scheduling and coverage</p>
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

    <div className="p-10 bg-card text-card-foreground rounded-2xl border border-dashed border-indigo-500/40 shadow-xs flex flex-col items-center justify-center text-center gap-3">
      <div className="p-4 bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 rounded-2xl">
        <CalendarRange className="w-8 h-8" />
      </div>
      <h3 className="font-display font-black text-lg text-foreground">BACKEND API GAP — not connected</h3>
      <p className="max-w-md text-sm text-muted-foreground">
        Shift scheduling has no backend domain yet, so there is no real staff roster or assignment store to
        plan against. This panel is intentionally empty rather than showing a fabricated schedule. Once the
        scheduling API exists, the planner will read and write through it.
      </p>
    </div>
  </div>
);
