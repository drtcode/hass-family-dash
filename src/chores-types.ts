// Shapes the house_chores integration sends over the websocket. Dates are 'YYYY-MM-DD' in HA's time zone.
// The integration (custom_components/house_chores/) mirrors these as plain dicts; keep both in step.
export type WhereKind = 'area' | 'floor' | 'house';
export type OccState = 'open' | 'done' | 'skipped' | 'replaced';
export interface ChoreCategory { id: string; name: string; icon: string; sort: number }
export interface Chore {
  id: string; category_id: string; where_kind: WhereKind; where_id: string | null;
  name: string; description: string; reset_days: number; show_before_days: number; snooze_days: number;
  fixed_schedule: boolean; active: boolean;
  /** v0.36: the assigned person's key ('person.x' or 'name:kai'), null for anyone. Absent from an older integration. */
  person?: string | null;
  /** v0.36: a version id that changes with every new photo, null for none. The picture itself is asked for on its own. */
  photo?: string | null;
}
export interface Occurrence {
  id: string; chore_id: string; due: string; state: OccState; snoozed_until: string | null; snooze_count: number;
}
export interface ChoresSettings { summary_enabled: boolean; summary_time: string; summary_targets: string[] }
export interface ChoresSnapshot {
  today: string;                 // the server's today, so the dash never uses the browser's date
  categories: ChoreCategory[];
  chores: Chore[];               // active only
  open: Occurrence[];            // one per active chore
  settings: ChoresSettings;
  rev: number;                   // bumps on every change; starts again at 0 when the integration restarts
  boot?: string;                 // a new random id at every start of the integration (v0.31.1; absent on 0.31.0), so the dash knows `rev` restarted
  streaks?: Record<string, number>; // v0.36: person key -> done on time in a row. Its presence says the integration knows people (chores.ts hasPeople).
}
export type ChoreInput = Pick<Chore, 'category_id' | 'where_kind' | 'where_id' | 'name' | 'description'
  | 'reset_days' | 'show_before_days' | 'snooze_days' | 'fixed_schedule' | 'person'>;
export interface HistoryItem {
  occurrence_id: string; chore_id: string; chore_name: string; category_id: string;
  where_kind: WhereKind; where_id: string | null; due: string; closed_on: string;
  state: 'done' | 'skipped' | 'replaced' | 'restart'; by: string | null; snooze_count: number;
}
export interface ReportCell { ok: number; total: number }
export interface ChoreReport {
  days: number; since: string; today: string;
  done: number; on_time: number; skipped: number; overdue_now: number; overdue_in_period: number;
  avg_late_days: number | null;
  grid: Array<{ where_kind: WhereKind; where_id: string | null; by_category: Record<string, ReportCell>; all: ReportCell }>;
  overdue: Array<{ chore_id: string; days_late: number }>;
  most_snoozed: Array<{ chore_id: string; count: number }>;   // top 4
  recent_skips: Array<{ chore_id: string; closed_on: string }>; // last 4
  who: Array<{ by: string; done: number }>;
  history: HistoryItem[];                                      // newest 12
}
