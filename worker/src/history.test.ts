import { describe, expect, it } from "vitest";
import { habitHistory } from "./history";

const habits = [{ prop: "Gym", label: "Gym", target: 4 }, { prop: "Code", label: "Code", target: 7 }];

describe("habit history", () => {
  const checked = new Map([
    ["Gym", new Set(["2026-01-01", "2026-01-02", "2026-02-10"])],
    ["Code", new Set(["2026-01-01", "2026-01-02", "2026-01-03"])],
  ]);
  const h = habitHistory("2026", "2026-02-15", habits, checked);

  it("lists every day of the year, with nothing after today", () => {
    expect(h.days).toHaveLength(365);
    expect(h.days[0]).toEqual({ date: "2026-01-01", done: "11" });
    expect(h.days.find((d) => d.date === "2026-02-16")!.done).toBeNull();
  });
  it("counts perfect days per month", () => {
    expect(h.perfectDays).toBe(2);
    expect(h.monthPerfect.slice(0, 2)).toEqual([2, 0]);
  });
  it("gives each habit its monthly and yearly results, only up to today", () => {
    const gym = h.habits[0];
    expect(gym.months[0]).toMatchObject({ done: 2, possible: 31 });
    expect(gym.months[1]).toMatchObject({ done: 1, possible: 15 });
    expect(gym.months[5]).toEqual({ done: 0, possible: 0, rate: null, best: 0 });
    expect(gym.year).toMatchObject({ done: 3, possible: 46 });
    expect(h.habits[1].months[0].best).toBe(3);
  });
  it("measures each rate against the weekly target, capped at 100%", () => {
    const days = Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, "0")}`);
    const gym4 = new Set(days.filter((_, i) => i % 7 < 4)); // 4 days every week
    const r = habitHistory("2026", "2026-12-31", habits, new Map([["Gym", gym4], ["Code", new Set(days)]]));
    expect(r.habits[0].months[1].rate).toBeCloseTo(1);
    expect(r.habits[1].months[1].rate).toBeCloseTo(1);
    const half = habitHistory("2026", "2026-12-31", habits, new Map([["Gym", new Set(days.filter((_, i) => i % 7 < 2))]]));
    expect(half.habits[0].months[1].rate).toBeCloseTo(0.5);
    const over = habitHistory("2026", "2026-12-31", habits, new Map([["Gym", new Set(days)]]));
    expect(over.habits[0].months[1].rate).toBe(1);
  });
  it("handles leap years", () => {
    expect(habitHistory("2028", "2029-01-01", habits, new Map()).days).toHaveLength(366);
  });
});
