// Habit history for the archive: one year, day by day, with per-month and per-year results.
import { addDays } from "./dates";
import type { HabitDef } from "./config";
import { computeStreak } from "./streaks";

/**
 * `rate` is measured against the habit's weekly target: a 4×/week habit done 4 days every week is 1 (100%).
 * Capped at 1, so doing more than the target never shows above 100%.
 */
export interface PeriodResult { done: number; possible: number; rate: number | null; best: number }
export interface HabitYear { prop: string; label: string; target: number; year: PeriodResult; months: PeriodResult[] }
export interface HistoryYear {
  year: string;
  /** Every day of the year; `done` is one character per habit ("1" checked, "0" not), null after today. */
  days: { date: string; done: string | null }[];
  habits: HabitYear[];
  perfectDays: number;
  monthPerfect: number[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

function period(checked: Set<string>, target: number, from: string, to: string, today: string): PeriodResult {
  if (from > today) return { done: 0, possible: 0, rate: null, best: 0 };
  const end = to < today ? to : today;
  let done = 0, possible = 0;
  for (let d = from; d <= end; d = addDays(d, 1)) { possible++; if (checked.has(d)) done++; }
  return { done, possible, rate: possible ? Math.min(1, done / ((possible * target) / 7)) : null, best: computeStreak(checked, target, from, end).best };
}

/** `checked` maps each habit's property to the dates it was ticked. */
export function habitHistory(year: string, today: string, habits: HabitDef[], checked: Map<string, Set<string>>): HistoryYear {
  const y = Number(year);
  const first = `${year}-01-01`, last = `${year}-12-31`;
  const days: HistoryYear["days"] = [];
  const monthPerfect = Array(12).fill(0);
  let perfectDays = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (d > today) { days.push({ date: d, done: null }); continue; }
    const bits = habits.map((h) => (checked.get(h.prop)?.has(d) ? "1" : "0")).join("");
    days.push({ date: d, done: bits });
    if (habits.length && !bits.includes("0")) { perfectDays++; monthPerfect[Number(d.slice(5, 7)) - 1]++; }
  }
  return {
    year,
    days,
    perfectDays,
    monthPerfect,
    habits: habits.map((h) => {
      const set = checked.get(h.prop) ?? new Set<string>();
      return {
        prop: h.prop, label: h.label, target: h.target,
        year: period(set, h.target, first, last, today),
        months: Array.from({ length: 12 }, (_, m) => period(set, h.target, `${year}-${pad(m + 1)}-01`, `${year}-${pad(m + 1)}-${pad(lastDay(y, m))}`, today)),
      };
    }),
  };
}
