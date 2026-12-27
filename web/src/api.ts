import { API_URL } from "./config";

const TOKEN_KEY = "p303.token";

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(t: string | null) {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
}

export class LockedError extends Error {}

async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!API_URL) throw new Error("The server address is not set yet.");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API_URL + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/auth") { setToken(null); throw new LockedError("Locked"); }
  if (!res.ok) throw new Error((data as any).error ?? `Error ${res.status}`);
  return data as T;
}

// ----- Types returned by the worker -----
export type Section<T> = { ok: true; data: T } | { ok: false; error: string };
export interface Habit { prop: string; label: string; target: number; doneToday: boolean; streak: number; best: number; weekCount: number; week: (boolean | null)[]; weeksMet: number }
export interface Priority { id: string; name: string; order: number; done: boolean }
export interface AgendaItem { start: string | null; end: string | null; title: string; kind: "Class" | "Event" | "Exam" | "Assignment" }
export interface Upcoming { title: string; date: string; kind: "Exam" | "Assignment" }
export interface Goal { id: string; name: string; kind: string; status: string; tracking: string; habit: string | null; target: number | null; current: number | null; area: string | null; source: string; due: string | null; notes?: string; progress: number | null; children: Goal[] }
export interface Photo { id: string; name: string; area: string | null; inCollage: boolean; order: number; focus: string; version: string }
export interface Vision { collage: Photo[]; covers: Record<string, Photo | null>; total: number }
export interface LearningItem { id: string; name: string; status: string; type: string | null; start: string | null; target: string | null; link: string | null; notes?: string; order?: number | null }
export interface PhotoRow extends Photo { active: boolean; board?: string }
export interface PeriodResult { done: number; possible: number; rate: number | null; best: number }
export interface HistoryYear { year: string; days: { date: string; done: string | null }[]; habits: { prop: string; label: string; target: number; year: PeriodResult; months: PeriodResult[] }[]; perfectDays: number; monthPerfect: number[] }
export interface DayCount { date: string; done: number | null }
export interface HabitStats { days: DayCount[]; monthRate: number; perfectDays: number; bestWeekday: number | null }
export interface AreaSummary { area: string; done: number; total: number; progress: number | null }
export interface ArchiveYear { year: string; done: number; total: number; areas: AreaSummary[]; goals: Goal[] }
export interface Archive { active: string; years: ArchiveYear[]; archived: Goal[] }
export interface Summary {
  today: string;
  goalsYear?: string;
  habits: Section<{ habits: Habit[]; hasTodayRow: boolean; weekHasRow?: boolean[]; stats?: HabitStats }>;
  top3: Section<Priority[]>;
  agenda: Section<{ items: AgendaItem[]; upcoming: Upcoming[]; scheduleOk: boolean }>;
  goals: Section<Goal[]>;
  vision?: Section<Vision>;
  learning?: Section<LearningItem[]>;
  generatedAt: string;
}

/** Downloads a Vision Board photo through the Worker (needs the session token). */
export async function fetchPhoto(id: string): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${API_URL}/api/photo?id=${encodeURIComponent(id)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (res.status === 401) { setToken(null); throw new LockedError("Locked"); }
  if (!res.ok) throw new Error("Photo unavailable");
  return res.blob();
}

/** Sends a new Vision Board photo (already resized by the browser). */
export async function uploadPhoto(blob: Blob, name: string, area: string, board = "Daily"): Promise<{ id: string }> {
  const token = getToken();
  const q = new URLSearchParams({ name, area, board });
  const res = await fetch(`${API_URL}/api/vision/upload?${q}`, { method: "POST", headers: { "Content-Type": blob.type, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: blob });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { setToken(null); throw new LockedError("Locked"); }
  if (!res.ok) throw new Error((data as any).error ?? `Error ${res.status}`);
  return data as { id: string };
}

export const api = {
  login: (pin: string) => request<{ token: string }>("POST", "/api/auth", { pin }),
  summary: () => request<Summary>("GET", "/api/summary"),
  setHabit: (prop: string, done: boolean, date?: string) => request("POST", "/api/habit", { prop, done, date }),
  setPriority: (id: string, done: boolean) => request("POST", "/api/top3/done", { id, done }),
  addPriority: (name: string) => request("POST", "/api/top3", { name }),
  allPhotos: () => request<{ photos: PhotoRow[] }>("GET", "/api/vision/all"),
  savePhoto: (p: Record<string, unknown>) => request("POST", "/api/vision/save", p),
  saveLearning: (x: Record<string, unknown>) => request<{ ok: true; id: string }>("POST", "/api/learning/save", x),
  board: (name: string) => request<{ board: string; photos: Photo[] }>("GET", `/api/vision/board?name=${encodeURIComponent(name)}`),
  habitHistory: (year: string) => request<HistoryYear>("GET", `/api/habits/history?year=${encodeURIComponent(year)}`),
  archive: () => request<Archive>("GET", "/api/archive"),
  closeYear: (year: string, carry: string[]) => request<{ ok: true; year: string; carried: number }>("POST", "/api/year/close", { year, carry }),
  saveGoal: (goal: Record<string, unknown>) => request<{ ok: true; id: string }>("POST", "/api/goal/save", goal),
  setGoal: (id: string, status: string) => request("POST", "/api/goal", { id, status }),
};
