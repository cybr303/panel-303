import "./styles.css";
import { api, fetchPhoto, getToken, LockedError, setToken, uploadPhoto, type Archive, type HistoryYear, type Goal, type Habit, type HabitStats, type LearningItem, type Photo, type PhotoRow, type Summary } from "./api";
import { WEATHER } from "./config";

// Phone: 3 tabs. Desktop (≥1024px): one dashboard with a sidebar that jumps between sections.
type Tab = "today" | "habits" | "life";
const TABS: Tab[] = ["today", "habits", "life"];
const WIDE = window.matchMedia("(min-width: 1024px)");
const CACHE_KEY = "p303.summary";
const TAB_KEY = "p303.tab";
const REFRESH_MS = 5 * 60_000;

/** Life areas, in the order they are shown. Names match the "Area" property in Notion. */
const AREAS = ["Health & Gym", "Career & Code", "Money & Home", "Apolo", "Travel", "Personal Growth"];

const store = {
  get<T>(k: string): T | null { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const state = {
  tab: (TABS.includes(store.get<Tab>(TAB_KEY)!) ? store.get<Tab>(TAB_KEY)! : "today") as Tab,
  data: store.get<Summary>(CACHE_KEY),
  weather: null as null | { temp: number; text: string; max: number; min: number },
  loading: false,
  locked: !getToken(),
  lockError: "",
  showArchived: false,
  view: "dashboard" as "dashboard" | "archive" | "board",
  archiveTab: "goals" as "goals" | "habits",
  hist: { mode: "month" as "month" | "year", year: new Date().getFullYear(), month: new Date().getMonth() },
  board: null as Photo[] | null,
  boardError: "",
  archive: null as Archive | null,
  archiveError: "",
};
const goalsYear = (d: Summary) => d.goalsYear ?? d.today.slice(0, 4);

const app = document.getElementById("app")!;

// ---------- helpers ----------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const eur = (v: number) => `${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}€`;
let toastTimer: number | undefined;
function toast(msg: string) {
  let t = document.querySelector<HTMLDivElement>(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t!.hidden = true), 2200);
}
function greeting() {
  const h = new Date().getHours();
  return h < 6 ? "Good night" : h < 12 ? "Good morning" : h < 20 ? "Good afternoon" : "Good evening";
}
function yearProgress() {
  const n = new Date(), s = new Date(n.getFullYear(), 0, 1), e = new Date(n.getFullYear() + 1, 0, 1);
  return (n.getTime() - s.getTime()) / (e.getTime() - s.getTime());
}
const shortDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const monthYear = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const clockNow = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function addDaysISO(d: string, n: number) {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

const I = {
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  star: '<path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  life: '<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  sun: '<path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4"/><circle cx="12" cy="12" r="3.5"/>',
  pill: '<rect x="4" y="9" width="16" height="6" rx="3" transform="rotate(-35 12 12)"/><path d="m9.5 8.5 5 7"/>',
  dumb: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  paw: '<circle cx="7" cy="9" r="1.6"/><circle cx="12" cy="6.5" r="1.6"/><circle cx="17" cy="9" r="1.6"/><path d="M8 16c0-2.5 1.8-4.5 4-4.5s4 2 4 4.5-2 2.5-4 2.5-4 0-4-2.5z"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>',
  leaf: '<path d="M5 19c0-8 6-13 14-13 0 8-5 14-13 14"/><path d="M5 19 13 11"/>',
  spine: '<path d="M12 3v18M9 6h6M8.5 10h7M9 14h6M9.5 18h5"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  drop: '<path d="M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.5 1 2.5 2.5 3-.5-3 0-5.5 0-8z"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  box: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
};
const svg = (p: string, sw = 1.7) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

// One colour and icon per habit, all within the blue range (one step darker so they read on light glass).
const LOOK: Record<string, { c: string; i: keyof typeof I }> = {
  "AM skincare": { c: "#1fb5e0", i: "sun" },
  "Creatine": { c: "#1a9be6", i: "pill" },
  "Gym": { c: "#2f6fe4", i: "dumb" },
  "Apolo walk": { c: "#14a8bd", i: "paw" },
  "Code": { c: "#5470e8", i: "code" },
  "healthy meal": { c: "#3d8fe0", i: "leaf" },
  "Posture": { c: "#4b55d6", i: "spine" },
  "Night shower + read": { c: "#7a63e6", i: "moon" },
  "PM Skincare": { c: "#5f8fd0", i: "drop" },
};
const look = (h: Habit) => LOOK[h.prop] ?? { c: "#2f6fe4", i: "check" as const };
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HEAT = ["#e4e8ee", "#dbe6f5", "#a9c6f2", "#5b9dff", "#2f6fe4"]; // first = nothing done, last = perfect day

// ---------- photos (fetched through the Worker, only after the PIN) ----------
const photoUrls = new Map<string, string>(); // key: id@version → blob URL
const photoLoading = new Set<string>();
const photoKey = (p: Photo) => `${p.id}@${p.version}`;
function photoAttrs(p: Photo | null | undefined, label = "") {
  if (!p) return `class="ph empty"`;
  const url = photoUrls.get(photoKey(p));
  return `class="ph${url ? "" : " loading"}" data-photo="${p.id}" data-v="${esc(p.version)}" data-l="${esc(label)}" style="background-position:${esc(p.focus)};${url ? `background-image:url(${url})` : ""}"`;
}
function paintPhoto(el: HTMLElement, url: string) {
  if (el instanceof HTMLImageElement) {
    // In the year board each photo grows in proportion to its own shape, so every column ends flush.
    el.onload = () => { if (el.naturalWidth) el.style.flexGrow = String(el.naturalHeight / el.naturalWidth); };
    el.src = url;
  }
  else el.style.backgroundImage = `url(${url})`;
  el.classList.remove("loading");
}
function hydratePhotos(root: ParentNode = app) {
  root.querySelectorAll<HTMLElement>("[data-photo]").forEach((el) => {
    const key = `${el.dataset.photo}@${el.dataset.v}`;
    const ready = photoUrls.get(key);
    if (ready) { paintPhoto(el, ready); return; }
    if (photoLoading.has(key)) return;
    photoLoading.add(key);
    fetchPhoto(el.dataset.photo!)
      .then((blob) => {
        photoUrls.set(key, URL.createObjectURL(blob));
        document.querySelectorAll<HTMLElement>(`[data-photo="${el.dataset.photo}"]`).forEach((x) => paintPhoto(x, photoUrls.get(key)!));
      })
      .catch((e) => { if (e instanceof LockedError) { state.locked = true; render(); } })
      .finally(() => photoLoading.delete(key));
  });
}

// ---------- data ----------
async function refresh(manual = false) {
  if (state.locked || state.loading) return;
  state.loading = true;
  render();
  try {
    state.data = await api.summary();
    store.set(CACHE_KEY, state.data);
    if (manual) toast("Updated");
  } catch (e) {
    if (e instanceof LockedError) { state.locked = true; }
    else toast(navigator.onLine ? (e as Error).message : "Offline: showing the last saved data");
  } finally {
    state.loading = false;
    render();
  }
}

async function loadWeather() {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER.lat}&longitude=${WEATHER.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=Europe%2FMadrid&forecast_days=1`;
    const r = await (await fetch(u)).json();
    state.weather = { temp: Math.round(r.current.temperature_2m), text: weatherText(r.current.weather_code), max: Math.round(r.daily.temperature_2m_max[0]), min: Math.round(r.daily.temperature_2m_min[0]) };
    render();
  } catch { /* the chip just stays hidden */ }
}
function weatherText(c: number) {
  if (c === 0) return "Clear";
  if (c <= 2) return "Partly cloudy";
  if (c === 3) return "Cloudy";
  if (c <= 48) return "Fog";
  if (c <= 57) return "Drizzle";
  if (c <= 67) return "Rain";
  if (c <= 77) return "Snow";
  if (c <= 82) return "Showers";
  return "Storm";
}

// ---------- derived values ----------
/** The house savings goal: a manual Money & Home goal with a target and a current amount. Archived still counts: it can live outside the goals list. */
function houseGoal(d: Summary): Goal | null {
  if (!d.goals.ok) return null;
  const all = d.goals.data.filter((g) => g.area === "Money & Home" && g.target && g.current !== null);
  return all.find((g) => /house|casa/i.test(g.name)) ?? all[0] ?? null;
}
function goalsDone(d: Summary) {
  if (!d.goals.ok) return null;
  const gs = d.goals.data.filter((g) => g.status !== "Archived");
  return { done: gs.filter((g) => g.status === "Done").length, total: gs.length };
}
function goalDetail(g: Goal): string {
  if (g.status === "Done") return "Done";
  const ms = g.children.filter((c) => c.status !== "Archived");
  if (g.tracking === "Milestones" && ms.length) return `${ms.filter((c) => c.status === "Done").length}/${ms.length} milestones`;
  if (g.tracking === "Habit" && g.target && g.progress !== null) return `${Math.round(g.progress * g.target)}/${g.target} weeks`;
  if (g.target && g.current !== null) return `${eur(g.current)} / ${eur(g.target)}`;
  return g.status;
}
const goalValue = (g: Goal) => (g.status === "Done" ? 1 : g.progress);

// ---------- views ----------
const card = (cls: string, icon: keyof typeof I | null, title: string, right: string, body: string, id = "") =>
  `<section class="${cls} pad"${id ? ` id="${id}"` : ""}><div class="card-h"><h3>${icon ? svg(I[icon]) : ""}${title}</h3>${right}</div>${body}</section>`;
const errorCard = (title: string, error: string) => card("glass", null, title, "", `<div class="err">${esc(error)}</div>`);

function render() {
  if (state.locked) { app.innerHTML = lockView(); bindLock(); return; }
  const d = state.data;
  const wide = WIDE.matches;
  const date = new Date();
  const head = `<header class="top" id="top">
      <div><div class="eyebrow">${date.toLocaleDateString("en-GB", { weekday: "long" })} · ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</div>
        <h1>${greeting()}, <em>303</em></h1></div>
      <div class="top-r">
        ${state.weather ? `<span class="chip">${WEATHER.city} · ${state.weather.temp}° · ${state.weather.text} · ${state.weather.min}°/${state.weather.max}°</span>` : ""}
        <span class="chip num">${date.getFullYear()} · ${(yearProgress() * 100).toFixed(1)}%</span>
        <button class="icon-btn ${state.loading ? "spin" : ""}" data-act="refresh" aria-label="Refresh">${svg(I.refresh, 1.8)}</button>
      </div>
    </header>`;
  // On the dashboard (and the phone's Today tab) the greeting sits on top of the vision photos.
  const heroOn = !!d && state.view === "dashboard" && (wide || state.tab === "today") && !!(d.vision?.ok && d.vision.data.collage.length);
  heroHead = heroOn ? head : "";
  const body = !d
    ? `<section class="glass pad"><div class="empty">${state.loading ? "Loading your day…" : "No data yet. Tap refresh to load it."}</div></section>`
    : state.view === "archive" ? archiveView() : state.view === "board" ? boardView() : wide ? dashboard(d) : view(d);
  const top = heroOn ? "" : head;
  app.innerHTML = wide
    ? `<div class="shell">${sidebar(d)}<main class="main">${top}${body}</main></div>`
    : `<div class="phone">${top}${body}</div>
       <nav class="tabs" aria-label="Sections"><div class="in" role="tablist">
         ${TABS.map((t) => `<button role="tab" data-tab="${t}" aria-selected="${state.tab === t}">${svg(I[t === "today" ? "sun" : t === "habits" ? "flame" : "life"])}${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
       </div></nav>`;
  hydratePhotos();
}

function sidebar(d: Summary | null) {
  const links: [string, keyof typeof I, string][] = [["top", "grid", "Dashboard"]];
  const h = d ? houseGoal(d) : null;
  return `<aside class="glass side" aria-label="Sections">
    <div class="logo"><span>303</span>Life</div>
    <nav class="nav">${links.map(([id, ic, label], i) => `<a href="#${id}" data-jump="${id}"${i === 0 && state.view === "dashboard" ? ' aria-current="page"' : ""}>${svg(I[ic])}${label}</a>`).join("")}
      <a href="#vision-2027" data-view="board"${state.view === "board" ? ' aria-current="page"' : ""}>${svg(I.star)}Vision ${BOARD}</a>
      <a href="#archive" data-view="archive"${state.view === "archive" ? ' aria-current="page"' : ""}>${svg(I.box)}Archive</a></nav>
    ${h ? `<button type="button" class="side-foot" data-edit-goal="${h.id}" title="Update the amount"><b>${esc(h.name)}</b><span class="num">${eur(h.current ?? 0)} saved · ${pct(h.progress ?? 0)}</span><div class="bar"><i style="width:${pct(h.progress ?? 0)}"></i></div></button>` : ""}
  </aside>`;
}

function dashboard(d: Summary) {
  return `${visionSection(d)}
    <div class="row3">${todayCard(d)}${top3Card(d)}${agendaCard(d)}</div>
    ${areasSection(d)}
    <div class="row2">
      ${habitsCard(d)}
      <div class="stack">${learningCard(d)}${goalsCard(d)}</div>
    </div>`;
}

function view(d: Summary) {
  switch (state.tab) {
    case "today": return `<div class="stack">${visionSection(d)}${todayCard(d)}${top3Card(d)}${agendaCard(d)}${habitsToday(d)}</div>`;
    case "habits": return `<div class="stack">${habitsCard(d)}</div>`;
    case "life": return `<div class="stack">${areasSection(d)}${goalsCard(d)}${learningCard(d)}<button type="button" class="btn wide-btn" data-view="board">${svg(I.star)} Vision ${BOARD}</button><button type="button" class="btn ghost wide-btn" data-view="archive">${svg(I.box)} Open the archive</button></div>`;
  }
}

function ring(p: number, label: string) {
  return `<div class="ring" style="--p:${Math.round(p * 100)}" data-v="${esc(label)}"></div>`;
}

let heroHead = "";

/** Grid placement of the 8 hero photos: one large on the left, seven around it. */
const HERO_AREAS = ["1 / 1 / 4 / 3", "1 / 3 / 3 / 4", "3 / 3 / 4 / 4", "1 / 4 / 2 / 5", "2 / 4 / 4 / 5", "1 / 5 / 2 / 6", "2 / 5 / 3 / 6", "3 / 5 / 4 / 6"];

function visionSection(d: Summary) {
  const v = d.vision;
  if (v && !v.ok) return errorCard("Vision", v.error);
  const photos = v?.ok ? v.data.collage : [];
  const h = houseGoal(d), g = goalsDone(d);
  const stats = `<div class="vision-stats">
      ${h ? `<button type="button" class="vstat" data-edit-goal="${h.id}" title="Update the amount">${ring(h.progress ?? 0, pct(h.progress ?? 0))}<div><b class="num">${eur(h.current ?? 0)}</b><span>of ${eur(h.target!)} for the house</span></div></button>` : ""}
      ${g && g.total ? `<div class="vstat">${ring(g.done / g.total, `${g.done}/${g.total}`)}<div><b class="num">${g.done} of ${g.total}</b><span>${goalsYear(d)} goals done</span></div></div>` : ""}
    </div>`;
  if (!photos.length) {
    return `<section class="glass vision empty-vision" id="vision"><div class="vision-empty"><b>Your vision board is empty</b><span>Add photos of the life you are building. A new set shows every day.</span><button type="button" class="btn small" data-act="photos">Add photos</button></div>${stats}</section>`;
  }
  const n = Math.min(photos.length, 8);
  const tile = (p: Photo, i: number) => `<div class="tile" style="${n === 8 ? `grid-area:${HERO_AREAS[i]}` : ""}"><div ${photoAttrs(p, p.name)} data-i="${i}"></div></div>`;
  return `<section class="hero n${n}" id="vision" aria-label="Vision board">
    <div class="hero-grid">${photos.slice(0, 8).map(tile).join("")}</div>
    <div class="hero-shade" aria-hidden="true"></div>
    <button type="button" class="vision-edit" data-act="photos">Edit photos</button>
    <div class="hero-content">${heroHead}${stats}</div>
  </section>
  ${photos.length > 1 ? `<div class="strip" aria-label="More of your vision board">${photos.slice(1).map((p) => `<div ${photoAttrs(p, p.name)}></div>`).join("")}</div>` : ""}`;
}

function todayCard(d: Summary) {
  const hs = d.habits.ok ? d.habits.data.habits : [];
  const best = hs.reduce((m, h) => Math.max(m, h.streak), 0);
  const month = d.habits.ok && d.habits.data.stats ? pct(d.habits.data.stats.monthRate) : "–";
  let exams = 0;
  if (d.agenda.ok) {
    const limit = addDaysISO(d.today, 7);
    exams = d.agenda.data.items.filter((i) => i.kind === "Exam").length + d.agenda.data.upcoming.filter((u) => u.kind === "Exam" && u.date <= limit).length;
  }
  return `<section class="deep pad" id="today">
    <div class="card-h"><h3>${svg(I.clock)}Today</h3>${hs.length ? `<span class="chip num">${hs.filter((h) => h.doneToday).length} of ${hs.length} habits</span>` : ""}</div>
    <div class="clock num" data-clock>${clockNow()}</div>
    <div class="meta">${new Date(d.today + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</div>
    <div class="mini-stats">
      <div class="mini"><b class="num">${best}</b><span>Best streak now</span></div>
      <div class="mini"><b class="num">${month}</b><span>Habits this month</span></div>
      <div class="mini"><b class="num">${exams}</b><span>${exams === 1 ? "Exam" : "Exams"} in 7 days</span></div>
    </div>
  </section>`;
}

function top3Card(d: Summary) {
  if (!d.top3.ok) return errorCard("Top 3", d.top3.error);
  const list = d.top3.data;
  return card("glass", "star", "Top 3", `<span class="meta num">${list.filter((p) => p.done).length} / ${list.length}</span>`,
    `${list.length ? list.map((p) => `<button type="button" class="prio" data-prio="${p.id}" aria-pressed="${p.done}"><span class="box">${p.done ? svg(I.check, 3) : ""}</span><span>${esc(p.name)}</span></button>`).join("") : `<div class="empty">No priorities for today yet.</div>`}
     ${list.length < 3 ? `<form class="add" data-form="prio"><input id="prio-input" name="name" placeholder="Add a priority" autocomplete="off" maxlength="200" aria-label="New priority"><button class="btn" type="submit">Add</button></form>` : ""}`);
}

function agendaCard(d: Summary) {
  if (!d.agenda.ok) return errorCard("Agenda", d.agenda.error);
  const { items, upcoming, scheduleOk } = d.agenda.data;
  const row = (time: string, title: string, sub: string, kind: string) =>
    `<div class="ev"><time class="num">${time}</time><i class="${kind === "Class" ? "cls" : kind === "Exam" ? "exam" : ""}"></i><div><b>${esc(title)}</b><small>${esc(sub)}</small></div></div>`;
  return card("glass", "cal", "Agenda", `<span class="meta">${items.length ? `${items.length} today` : "Free day"}</span>`,
    `${items.length ? items.map((i) => row(i.start ?? "All day", i.title, `${i.kind}${i.end ? ` · until ${i.end}` : ""}`, i.kind)).join("") : `<div class="empty">Nothing scheduled today.</div>`}
     ${!scheduleOk ? `<div class="err">Couldn't read the class schedule from Notion.</div>` : ""}
     ${upcoming.length ? `<div class="eyebrow sub-h">Coming up</div>${upcoming.map((u) => row(shortDate(u.date).split(" ").slice(1).join(" "), u.title, u.kind, u.kind)).join("")}` : ""}`);
}

function habitsToday(d: Summary) {
  if (!d.habits.ok) return errorCard("Habits today", d.habits.error);
  const hs = d.habits.data.habits, can = d.habits.data.hasTodayRow;
  return card("glass", "flame", "Habits today", `<span class="meta num">${hs.filter((h) => h.doneToday).length} / ${hs.length}</span>`,
    `${can ? "" : `<div class="err">There is no row for today in the Habit Tracker yet.</div>`}
     <div class="habit-grid">${hs.map((h) => `<button type="button" class="hbtn" data-habit="${esc(h.prop)}" aria-pressed="${h.doneToday}" ${can ? "" : "disabled"} style="--c:${look(h).c}"><span class="ico">${svg(I[look(h).i])}</span><span>${esc(h.label)}</span></button>`).join("")}</div>`);
}

function areasSection(d: Summary) {
  const covers = d.vision?.ok ? d.vision.data.covers : {};
  const goals = d.goals.ok ? d.goals.data : [];
  const cards = AREAS.map((a) => {
    const gs = goals.filter((g) => g.area === a && g.status !== "Archived");
    const vals = gs.map(goalValue).filter((v): v is number => v !== null);
    const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    const sub = gs.length ? `${esc(gs[0].name)} · ${esc(goalDetail(gs[0]))}${gs.length > 1 ? ` · +${gs.length - 1}` : ""}` : "No goals yet";
    return `<div class="area poster"><div ${photoAttrs(covers[a])}></div><div class="poster-shade" aria-hidden="true"></div><div class="area-b">
      <div class="area-t"><b>${esc(a)}</b><span class="num">${avg === null ? "–" : pct(avg)}</span></div>
      <div class="bar"><i style="width:${avg === null ? 0 : pct(avg)}"></i></div><small>${sub}</small>
      <button type="button" class="link-btn" data-act="goal-new" data-area="${esc(a)}">+ Add goal</button></div></div>`;
  }).join("");
  return `<section id="areas"><div class="sec-h"><h2>Life areas</h2><span class="meta">Photo from your Vision Board · progress from your goals</span></div>
    ${!d.goals.ok ? `<div class="err">${esc(d.goals.error)}</div>` : ""}
    <div class="areas">${cards}</div></section>`;
}

function habitsCard(d: Summary) {
  if (!d.habits.ok) return errorCard("Habits", d.habits.error);
  const { habits: hs, weekHasRow, stats } = d.habits.data;
  const todayIdx = (new Date(d.today + "T12:00:00").getDay() + 6) % 7;
  const monday = addDaysISO(d.today, -todayIdx);
  const rows = hs.map((h) => {
    const { c, i } = look(h);
    const best = h.streak > 0 && h.streak >= h.best;
    const days = h.week.map((v, k) => {
      if (v === null) return `<span class="day fut" aria-hidden="true"></span>`;
      const can = weekHasRow ? weekHasRow[k] : k === todayIdx;
      return `<button type="button" class="day ${v ? "on" : ""} ${k === todayIdx ? "today" : ""}" data-day="${esc(h.prop)}" data-date="${addDaysISO(monday, k)}" aria-pressed="${v}" aria-label="${esc(`${h.label}, ${WEEKDAYS[k]}`)}" ${can ? "" : "disabled"}>${v ? svg(I.check, 3) : ""}</button>`;
    }).join("");
    return `<div class="hrow" style="--c:${c}">
      <div class="hn"><span class="ico">${svg(I[i])}</span><div><b>${esc(h.label)}</b><small class="${best ? "best" : ""}">${best ? "Your best streak!" : `Best: ${h.best} ${h.best === 1 ? "day" : "days"} · ${h.weekCount}/${h.target} this week`}</small></div></div>
      <div class="days">${days}</div>
      <div class="streak num" title="Current streak">${svg(I.flame, 1.8)}${h.streak}</div>
    </div>`;
  }).join("");
  return card("glass", "flame", "Habits", `<span class="chip num">${hs.filter((h) => h.doneToday).length} of ${hs.length} today</span>`,
    `<div class="hrow head"><span></span><div class="days">${DAYS.map((x, k) => `<span class="${k === todayIdx ? "t" : ""}">${x}</span>`).join("")}</div><span class="meta" style="text-align:right">Streak</span></div>
     ${rows}${stats ? statsBlock(stats, hs.length, d.today) : ""}`, "habits");
}

function statsBlock(s: HabitStats, count: number, today: string) {
  const level = (n: number | null) => (n === null ? -1 : n === 0 ? 0 : n >= count ? 4 : Math.min(3, 1 + Math.floor((n / count) * 3)));
  const cells = s.days.map((x) => {
    const l = level(x.done);
    return `<i class="${x.date === today ? "t" : ""}" style="background:${l < 0 ? "transparent" : HEAT[l]}" title="${x.done === null ? "" : `${x.date}: ${x.done} of ${count}`}"></i>`;
  }).join("");
  return `<div class="lower">
    <div><div class="card-h small"><span class="meta">Last 20 weeks</span><span class="legend">Less ${HEAT.map((c) => `<i style="background:${c}"></i>`).join("")} Perfect</span></div>
      <div class="hm" role="img" aria-label="Habits completed per day over the last 20 weeks">${cells}</div></div>
    <div class="stats">
      <div class="stat"><span>Done this month</span><b class="num">${Math.round(s.monthRate * 100)}%</b></div>
      <div class="stat"><span>Perfect days</span><b class="num">${s.perfectDays}</b></div>
      <div class="stat"><span>Best day</span><b>${s.bestWeekday === null ? "–" : WEEKDAYS[s.bestWeekday]}</b></div>
    </div>
  </div>`;
}

function learningCard(d: Summary) {
  const l = d.learning;
  if (l && !l.ok) return errorCard("Learning roadmap", l.error);
  const items: LearningItem[] = l?.ok ? l.data : [];
  const done = items.filter((x) => x.status === "Done").length;
  const step = (x: LearningItem) => {
    const cls = x.status === "Done" ? "done" : x.status === "Learning" ? "now" : "";
    const when = x.status === "Done" ? (x.target ?? x.start) : x.target;
    return `<div class="step ${cls}"><span class="dot"></span><div><button type="button" class="step-name" data-edit-learn="${x.id}">${esc(x.name)}</button><small>${esc(x.status)}${when ? ` · ${x.status === "Done" ? "" : "target "}${monthYear(when)}` : ""}</small></div><span class="tag">${x.status === "Learning" ? "Now" : esc(x.type ?? "")}</span></div>`;
  };
  return `<section class="deep pad" id="learning"><div class="card-h"><h3>${svg(I.code)}Learning roadmap</h3><div class="row-gap">${items.length ? `<span class="chip num">${done} of ${items.length} done</span>` : ""}<button type="button" class="chip-btn" data-act="learn-new">+ Add</button></div></div>
    ${items.length ? `<div class="road">${items.map(step).join("")}</div>` : `<div class="meta">Add the technologies, courses and certifications you want to learn.</div>`}</section>`;
}

function goalRow(g: Goal): string {
  const done = g.status === "Done", archived = g.status === "Archived";
  const v = goalValue(g);
  const right = archived ? `<span class="pill">Archived</span>` : done ? `<span class="pill ok">Done</span>` : `<small class="num">${esc(goalDetail(g))}</small>`;
  const bar = v !== null && !done && !archived ? `<div class="bar"><i style="width:${pct(v)}"></i></div>` : "";
  const kids = g.children.filter((c) => c.status !== "Archived");
  const subs = kids.filter((c) => c.kind === "Sub-goal");
  const steps = kids.filter((c) => c.kind !== "Sub-goal");
  const ms = (list: Goal[]) => `<div class="ms">${list.map((m) => `<button type="button" data-goal="${m.id}" aria-pressed="${m.status === "Done"}">${esc(m.name)}</button>`).join("")}</div>`;
  return `<div class="goal${archived ? " archived" : ""}">
    <button type="button" class="goal-t" data-edit-goal="${g.id}" aria-label="Edit ${esc(g.name)}"><span>${esc(g.name)}${g.area ? `<em class="area-tag">${esc(g.area)}</em>` : ""}</span>${right}</button>${bar}
    ${!archived && steps.length ? ms(steps) : ""}
    ${archived ? "" : subs.map((s) => `<div class="sub">↳ ${esc(s.name)} ${s.status === "Done" ? "· done" : s.progress !== null ? `· ${pct(s.progress)}` : ""}</div>${s.children.length ? ms(s.children.filter((c) => c.status !== "Archived")) : ""}`).join("")}
  </div>`;
}

function goalsCard(d: Summary) {
  if (!d.goals.ok) return errorCard("Goals", d.goals.error);
  const all = d.goals.data;
  const live = all.filter((g) => g.status !== "Archived");
  const archived = all.length - live.length;
  const shown = state.showArchived ? all : live;
  return card("glass", "target", `${goalsYear(d)} goals`, `<button type="button" class="btn small" data-act="goal-new">+ New goal</button>`,
    `<div class="meta goals-sum">${live.filter((g) => g.status === "Done").length} of ${live.length} done</div>
     ${shown.length ? shown.map(goalRow).join("") : `<div class="empty">No goals yet. Add your first one.</div>`}
     <div class="goals-foot"><span class="meta">Tap a goal to edit it, a milestone to tick it.</span>
     <button type="button" class="link-btn" data-act="close-year">Close ${goalsYear(d)}</button>
     ${archived ? `<button type="button" class="link-btn" data-act="toggle-archived">${state.showArchived ? "Hide" : "Show"} archived (${archived})</button>` : ""}</div>`, "goals");
}

// ---------- goal editor (side panel on PC, sheet on the phone) ----------
type Mode = "number" | "milestones" | "habit" | "status";
const MODES: [Mode, string][] = [["number", "Number"], ["milestones", "Milestones"], ["habit", "Habit"], ["status", "Status only"]];
const modeOf = (g: Goal): Mode => (g.tracking === "Habit" ? "habit" : g.tracking === "Milestones" ? "milestones" : g.target !== null ? "number" : "status");
const drawer = document.createElement("div");
drawer.id = "drawer-root";
document.body.appendChild(drawer);
let editing: { id: string | null; pending: string[] } | null = null;

function findGoal(id: string): Goal | null {
  const d = state.data;
  if (!d?.goals.ok) return null;
  const walk = (list: Goal[]): Goal | null => { for (const g of list) { if (g.id === id) return g; const c = walk(g.children); if (c) return c; } return null; };
  return walk(d.goals.data);
}

function openEditor(goal: Goal | null, presetArea = "") {
  editing = { id: goal?.id ?? null, pending: [] };
  const g = goal;
  const mode: Mode = g ? modeOf(g) : "number";
  const opt = (v: string, label: string, sel: boolean) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
  const area = g ? g.area ?? "" : presetArea;
  drawer.dataset.kind = "goal";
  drawer.innerHTML = `<div class="drawer-bg" data-close></div>
  <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <header class="dr-h"><div><div class="eyebrow">${g ? "Edit goal" : "New goal"}</div><h2 id="dr-title">${g ? esc(g.name) : area ? esc(area) : "What do you want to achieve?"}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
    <form id="goal-form" class="dr-body" novalidate>
      <label class="fld"><span>Name</span><input id="g-name" name="name" maxlength="200" required value="${esc(g?.name ?? "")}" placeholder="e.g. Visit Tokyo"></label>
      <label class="fld"><span>Area</span><select id="g-area" name="area">${opt("", "No area", !area)}${AREAS.map((a) => opt(a, a, a === area)).join("")}</select></label>
      <fieldset class="fld"><legend>How do you track it?</legend><div class="seg">
        ${MODES.map(([m, l]) => `<label><input type="radio" name="mode" value="${m}"${m === mode ? " checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
      <div class="mode-box" data-mode="number"><div class="two">
        <label class="fld"><span>Target</span><input id="g-target" name="target" inputmode="decimal" value="${g?.target ?? ""}" placeholder="18000"></label>
        <label class="fld"><span>Current</span><input id="g-current" name="current" inputmode="decimal" value="${g?.current ?? ""}" placeholder="0"></label></div>
        <span class="hint">For savings, kilos, books read… Progress = current / target.</span></div>
      <div class="mode-box" data-mode="habit"><div class="two">
        <label class="fld"><span>Habit</span><select id="g-habit" name="habit">${opt("", "Choose a habit", !g?.habit)}${Object.keys(LOOK).map((h) => opt(h, h, g?.habit === h)).join("")}</select></label>
        <label class="fld"><span>Weeks to reach</span><input id="g-weeks" name="weeks" inputmode="numeric" value="${g?.tracking === "Habit" ? g?.target ?? "" : ""}" placeholder="12"></label></div>
        <span class="hint">Counts weeks in a row that meet the habit's weekly target.</span></div>
      <div class="mode-box" data-mode="milestones"><span class="fld-l">Milestones</span><div id="ms-list"></div>
        <div class="add"><input id="ms-new" placeholder="Add a milestone" maxlength="200" aria-label="New milestone"><button type="button" class="btn ghost" data-act="ms-add">Add</button></div></div>
      <div class="two">
        <label class="fld"><span>Due</span><input id="g-due" name="due" type="date" value="${g?.due?.slice(0, 10) ?? ""}"></label>
        <label class="fld"><span>Status</span><select id="g-status" name="status">${["Not started", "In progress", "Done", ...(g?.status === "Archived" ? ["Archived"] : [])].map((st) => opt(st, st, (g?.status ?? "In progress") === st)).join("")}</select></label></div>
      <label class="fld"><span>Notes</span><textarea id="g-notes" name="notes" rows="3" maxlength="2000">${esc(g?.notes ?? "")}</textarea></label>
      <div class="err" id="g-err" hidden></div>
    </form>
    <footer class="dr-f">
      ${g ? `<button type="button" class="btn ghost" data-act="${g.status === "Archived" ? "goal-restore" : "goal-archive"}">${g.status === "Archived" ? "Restore" : "Archive"}</button>` : "<span></span>"}
      <button type="submit" form="goal-form" class="btn" id="g-save">${g ? "Save" : "Create goal"}</button>
    </footer>
  </aside>`;
  syncMode();
  renderMilestones();
  document.body.classList.add("drawer-open");
  requestAnimationFrame(() => drawer.querySelector<HTMLInputElement>("#g-name")?.focus());
}

function closeEditor() {
  editing = null;
  if (drawer.dataset.kind === "photos" && photosChanged) { refresh(); if (state.view === "board") openBoard(); }
  photosChanged = false;
  drawer.dataset.kind = "";
  drawer.innerHTML = "";
  document.body.classList.remove("drawer-open");
}

function syncMode() {
  const mode = drawer.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value;
  drawer.querySelectorAll<HTMLElement>(".mode-box").forEach((b) => (b.hidden = b.dataset.mode !== mode));
}

function renderMilestones() {
  const list = drawer.querySelector("#ms-list");
  if (!list || !editing) return;
  const g = editing.id ? findGoal(editing.id) : null;
  const items = g ? g.children.filter((c) => c.status !== "Archived") : [];
  list.innerHTML = (items.length || editing.pending.length)
    ? items.map((m) => `<div class="ms-row"><button type="button" class="box-btn" data-ms-toggle="${m.id}" aria-pressed="${m.status === "Done"}" aria-label="Done">${m.status === "Done" ? svg(I.check, 3) : ""}</button>
        <input value="${esc(m.name)}" data-ms-rename="${m.id}" maxlength="200" aria-label="Milestone name"><button type="button" class="x-btn" data-ms-remove="${m.id}" aria-label="Remove ${esc(m.name)}">✕</button></div>`).join("")
      + editing.pending.map((name, i) => `<div class="ms-row"><span class="box-btn"></span><input value="${esc(name)}" data-ms-pending="${i}" maxlength="200" aria-label="Milestone name"><button type="button" class="x-btn" data-ms-unpend="${i}" aria-label="Remove">✕</button></div>`).join("")
    : `<div class="hint">No milestones yet.</div>`;
}

function formPayload(): Record<string, unknown> {
  const f = drawer.querySelector<HTMLFormElement>("#goal-form")!;
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value.trim() ?? "";
  const mode = v("mode") || (drawer.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ?? "status");
  const base: Record<string, unknown> = { name: v("name"), area: v("area"), due: v("due"), status: v("status"), notes: v("notes") };
  if (mode === "number") Object.assign(base, { tracking: "Manual", target: v("target"), current: v("current") || "0", habit: "" });
  if (mode === "habit") Object.assign(base, { tracking: "Habit", habit: v("habit"), target: v("weeks"), current: "" });
  if (mode === "milestones") Object.assign(base, { tracking: "Milestones", target: "", current: "", habit: "" });
  if (mode === "status") Object.assign(base, { tracking: "Manual", target: "", current: "", habit: "" });
  return base;
}

async function saveEditor() {
  if (!editing) return;
  const err = drawer.querySelector<HTMLElement>("#g-err")!;
  const btn = drawer.querySelector<HTMLButtonElement>("#g-save")!;
  const payload = formPayload();
  if (!payload.name) { err.textContent = "Write a name first."; err.hidden = false; return; }
  if (payload.tracking === "Habit" && !payload.habit) { err.textContent = "Choose which habit this goal follows."; err.hidden = false; return; }
  btn.disabled = true;
  try {
    const { id } = await api.saveGoal(editing.id ? { id: editing.id, ...payload } : payload);
    for (const name of editing.pending.filter((n) => n.trim())) await api.saveGoal({ parentId: id, name, status: "Not started" });
    closeEditor();
    toast(payload.status === "Done" ? "Goal done. Well played." : "Saved");
    await refresh();
  } catch (e) {
    err.textContent = (e as Error).message;
    err.hidden = false;
    btn.disabled = false;
  }
}

async function milestoneAction(fn: () => Promise<unknown>) {
  try { await fn(); await refresh(); renderMilestones(); }
  catch (e) { toast((e as Error).message); }
}

drawer.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  if (t.closest("[data-close]")) return closeEditor();
  const b = t.closest<HTMLElement>("button");
  if (!b || !editing || drawer.dataset.kind !== "goal") return;
  if (b.dataset.act === "ms-add") {
    const input = drawer.querySelector<HTMLInputElement>("#ms-new")!;
    const name = input.value.trim();
    if (!name) return;
    input.value = "";
    if (!editing.id) { editing.pending.push(name); renderMilestones(); return; }
    const id = editing.id;
    return milestoneAction(() => api.saveGoal({ parentId: id, name, status: "Not started" }));
  }
  if (b.dataset.msToggle) {
    const done = b.getAttribute("aria-pressed") !== "true";
    return milestoneAction(() => api.setGoal(b.dataset.msToggle!, done ? "Done" : "Not started"));
  }
  if (b.dataset.msRemove) return milestoneAction(() => api.saveGoal({ id: b.dataset.msRemove, status: "Archived" }));
  if (b.dataset.msUnpend) { editing.pending.splice(Number(b.dataset.msUnpend), 1); renderMilestones(); return; }
  if (b.dataset.act === "goal-archive" || b.dataset.act === "goal-restore") {
    const id = editing.id!;
    const status = b.dataset.act === "goal-archive" ? "Archived" : "In progress";
    try { await api.saveGoal({ id, status }); closeEditor(); toast(status === "Archived" ? "Archived" : "Restored"); await refresh(); }
    catch (err) { toast((err as Error).message); }
  }
});
drawer.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (drawer.dataset.kind === "photos") return photoChange(t);
  if (drawer.dataset.kind !== "goal") return;
  if (t.name === "mode") syncMode();
  if (t.dataset.msRename && t.value.trim()) milestoneAction(() => api.saveGoal({ id: t.dataset.msRename, name: t.value.trim() }));
  if (t.dataset.msPending && editing) editing.pending[Number(t.dataset.msPending)] = t.value;
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drawer.dataset.kind) closeEditor(); });
drawer.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.target as HTMLElement).id === "ms-new") { e.preventDefault(); drawer.querySelector<HTMLButtonElement>('[data-act="ms-add"]')?.click(); }
});
drawer.addEventListener("submit", (e) => {
  e.preventDefault();
  if (drawer.dataset.kind === "goal") saveEditor();
  if (drawer.dataset.kind === "learn") saveLearningForm();
});

// ---------- learning editor ----------
let learnId: string | null = null;
const LEARN_TYPES = ["Technology", "Course", "Certification", "Book"];
function openLearning(x: LearningItem | null) {
  learnId = x?.id ?? null;
  const opt = (v: string, label: string, sel: boolean) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
  drawer.dataset.kind = "learn";
  drawer.innerHTML = `<div class="drawer-bg" data-close></div>
  <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <header class="dr-h"><div><div class="eyebrow">Learning roadmap</div><h2 id="dr-title">${x ? esc(x.name) : "What will you learn next?"}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
    <form id="learn-form" class="dr-body" novalidate>
      <label class="fld"><span>Name</span><input name="name" maxlength="200" value="${esc(x?.name ?? "")}" placeholder="e.g. Docker, CompTIA Security+"></label>
      <fieldset class="fld"><legend>Status</legend><div class="seg three">
        ${["Planned", "Learning", "Done"].map((st) => `<label><input type="radio" name="status" value="${st}"${(x?.status ?? "Planned") === st ? " checked" : ""}><span>${st}</span></label>`).join("")}</div></fieldset>
      <label class="fld"><span>Type</span><select name="type">${opt("", "No type", !x?.type)}${LEARN_TYPES.map((t) => opt(t, t, x?.type === t)).join("")}</select></label>
      <div class="two">
        <label class="fld"><span>Start</span><input name="start" type="date" value="${x?.start?.slice(0, 10) ?? ""}"></label>
        <label class="fld"><span>Target date</span><input name="target" type="date" value="${x?.target?.slice(0, 10) ?? ""}"></label></div>
      <label class="fld"><span>Link</span><input name="link" type="url" value="${esc(x?.link ?? "")}" placeholder="https://"></label>
      <label class="fld"><span>Position in the roadmap</span><input name="order" inputmode="numeric" value="${x?.order ?? ""}" placeholder="Leave empty to add at the end"></label>
      <label class="fld"><span>Notes</span><textarea name="notes" rows="3" maxlength="2000">${esc(x?.notes ?? "")}</textarea></label>
      ${x?.link ? `<a class="link-btn" href="${esc(x.link)}" target="_blank" rel="noopener">Open link ↗</a>` : ""}
      <div class="err" id="l-err" hidden></div>
    </form>
    <footer class="dr-f"><button type="button" class="btn ghost" data-close>Cancel</button><button type="submit" form="learn-form" class="btn" id="l-save">${x ? "Save" : "Add to roadmap"}</button></footer>
  </aside>`;
  document.body.classList.add("drawer-open");
  requestAnimationFrame(() => drawer.querySelector<HTMLInputElement>('input[name="name"]')?.focus());
}

async function saveLearningForm() {
  const f = drawer.querySelector<HTMLFormElement>("#learn-form")!;
  const fd = new FormData(f);
  const payload: Record<string, unknown> = {};
  for (const k of ["name", "status", "type", "start", "target", "link", "notes"]) payload[k] = String(fd.get(k) ?? "").trim();
  const order = String(fd.get("order") ?? "").trim();
  if (order || learnId) payload.order = order;
  const err = drawer.querySelector<HTMLElement>("#l-err")!;
  if (!payload.name) { err.textContent = "Write a name first."; err.hidden = false; return; }
  const btn = drawer.querySelector<HTMLButtonElement>("#l-save")!;
  btn.disabled = true;
  try {
    await api.saveLearning(learnId ? { id: learnId, ...payload } : payload);
    closeEditor();
    toast("Saved");
    await refresh();
  } catch (e) { err.textContent = (e as Error).message; err.hidden = false; btn.disabled = false; }
}

// ---------- photo manager ----------
let photosChanged = false;
const PHOTO_AREAS = ["Vision", ...AREAS];
async function openPhotos() {
  drawer.dataset.kind = "photos";
  drawer.innerHTML = `<div class="drawer-bg" data-close></div>
  <aside class="drawer wide" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <header class="dr-h"><div><div class="eyebrow">Vision board</div><h2 id="dr-title">Your photos</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
    <div class="dr-body">
      <div class="upload">
        <label class="fld"><span>Add photos to</span><select id="up-area">${PHOTO_AREAS.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("")}<option value="board:${BOARD}"${state.view === "board" ? " selected" : ""}>Vision ${BOARD} board</option></select></label>
        <label class="btn up-btn"><input id="up-files" type="file" accept="image/*" multiple hidden>Choose photos</label>
        <span class="hint" id="up-status">Photos are resized before uploading and stay private behind your PIN.</span>
      </div>
      <div id="ph-grid" class="ph-grid"><div class="empty">Loading your photos…</div></div>
    </div>
    <footer class="dr-f"><span class="hint">Changes save on their own.</span><button type="button" class="btn" data-close>Done</button></footer>
  </aside>`;
  document.body.classList.add("drawer-open");
  await loadPhotoGrid();
}

async function loadPhotoGrid() {
  const grid = drawer.querySelector("#ph-grid");
  if (!grid) return;
  try {
    const { photos } = await api.allPhotos();
    const sel = (name: string, list: string[], v: string, label: string) => `<label class="mini-fld"><span>${label}</span><select data-k="${name}">${list.map((x) => `<option${x === v ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>`;
    grid.innerHTML = photos.length ? photos.map((p: PhotoRow) => `<div class="ph-card${p.active ? "" : " off"}" data-id="${p.id}">
        <div ${photoAttrs(p)}></div>
        <input class="ph-name" data-k="name" value="${esc(p.name)}" maxlength="200" aria-label="Photo name">
        <div class="two">${sel("area", PHOTO_AREAS, p.area ?? "Vision", "Area")}${sel("focus", ["Center", "Top", "Bottom", "Left", "Right"], p.focus.charAt(0).toUpperCase() + p.focus.slice(1), "Show")}</div>
        ${sel("board", ["Daily", BOARD], p.board ?? "Daily", "Board")}
        <div class="toggles"><label><input type="checkbox" data-k="inCollage"${p.inCollage ? " checked" : ""}> In collage</label><label><input type="checkbox" data-k="active"${p.active ? " checked" : ""}> Visible</label></div>
      </div>`).join("") : `<div class="empty">No photos yet. Choose some above.</div>`;
    hydratePhotos(grid);
  } catch (e) { grid.innerHTML = `<div class="err">${esc((e as Error).message)}</div>`; }
}

async function photoChange(t: HTMLInputElement) {
  if (t.id === "up-files") return uploadFiles(t);
  const card = t.closest<HTMLElement>(".ph-card");
  if (!card || !t.dataset.k) return;
  const k = t.dataset.k;
  const value = t.type === "checkbox" ? t.checked : t.value;
  try {
    await api.savePhoto({ id: card.dataset.id, [k]: value });
    photosChanged = true;
    if (k === "active") card.classList.toggle("off", !t.checked);
    if (k === "focus") card.querySelector<HTMLElement>(".ph")!.style.backgroundPosition = String(value).toLowerCase();
    toast("Saved");
  } catch (e) { toast((e as Error).message); }
}

/** Shrinks a photo to 1600px on its long side as JPEG, so uploads stay small. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not read this photo"))), "image/jpeg", 0.85));
}

async function uploadFiles(input: HTMLInputElement) {
  const files = [...(input.files ?? [])];
  const status = drawer.querySelector<HTMLElement>("#up-status")!;
  const choice = drawer.querySelector<HTMLSelectElement>("#up-area")!.value;
  const board = choice.startsWith("board:") ? choice.slice(6) : "Daily";
  const area = board === "Daily" ? choice : "Vision";
  let ok = 0;
  for (const [i, f] of files.entries()) {
    status.textContent = `Uploading ${i + 1} of ${files.length}…`;
    try { await uploadPhoto(await shrink(f), f.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Photo", area, board); ok++; }
    catch (e) { toast(`${f.name}: ${(e as Error).message}`); }
  }
  input.value = "";
  status.textContent = ok ? `${ok} photo${ok === 1 ? "" : "s"} added to ${board === "Daily" ? area : `the ${board} board`}.` : "Nothing was uploaded.";
  if (ok) { photosChanged = true; await loadPhotoGrid(); }
}

// ---------- archive ----------
async function openArchive() {
  state.view = "archive";
  render();
  scrollTo(0, 0);
  await loadArchive();
}

async function loadArchive() {
  try { state.archive = await api.archive(); state.archiveError = ""; }
  catch (e) { if (e instanceof LockedError) { state.locked = true; } else state.archiveError = (e as Error).message; }
  if (state.view === "archive") render();
}

function resultPill(g: Goal) {
  if (g.status === "Done") return `<span class="pill ok">Done</span>`;
  if (g.status === "Archived") return `<span class="pill">Archived</span>`;
  return `<span class="pill miss">Not finished</span>`;
}

function archiveGoalRow(g: Goal, restore = false) {
  const v = g.status === "Done" ? 1 : g.progress;
  const ms = g.children.filter((c) => c.kind === "Milestone" && c.status !== "Archived");
  return `<div class="goal">
    <div class="goal-t static"><span>${esc(g.name)}${g.area ? `<em class="area-tag">${esc(g.area)}</em>` : ""}</span>${restore ? `<button type="button" class="btn small ghost" data-restore="${g.id}">Restore</button>` : resultPill(g)}</div>
    ${v !== null && g.status !== "Archived" ? `<div class="bar"><i style="width:${pct(v)}"></i></div>` : ""}
    ${ms.length ? `<div class="meta">${ms.filter((m) => m.status === "Done").length} of ${ms.length} milestones · ${ms.map((m) => esc(m.name)).join(" · ")}</div>` : ""}
    ${g.notes ? `<div class="sub">${esc(g.notes)}</div>` : ""}
  </div>`;
}

function archiveView() {
  const a = state.archive;
  const tabs = `<div class="seg arch-tabs" role="tablist">${(["goals", "habits"] as const).map((t) => `<button type="button" role="tab" data-arch-tab="${t}" aria-selected="${state.archiveTab === t}">${t === "goals" ? "Goals" : "Habits"}</button>`).join("")}</div>`;
  const head = `<section class="glass pad archive-head"><div><div class="eyebrow">Archive</div><h2>${state.archiveTab === "goals" ? "Your years" : "Your habits over time"}</h2>
      <p class="meta">${state.archiveTab === "goals" ? "Every closed year with its goals and how each life area went. Close the current year from Goals." : "Every habit, month by month and year by year."}</p>${tabs}</div>
    <button type="button" class="btn ghost" data-act="archive-back">← Back</button></section>`;
  if (state.archiveTab === "habits") return `<div class="stack" id="archive">${head}${habitArchive()}</div>`;
  if (state.archiveError) return `<div class="stack">${head}<div class="err">${esc(state.archiveError)}</div></div>`;
  if (!a) return `<div class="stack">${head}<section class="glass pad"><div class="empty">Loading the archive…</div></section></div>`;
  const years = a.years.map((y) => `<section class="glass pad year-card">
      <div class="year-h"><div class="year-t">${ring(y.total ? y.done / y.total : 0, `${y.done}/${y.total}`)}<div><h2>${esc(y.year)}</h2><span class="meta">${y.done} of ${y.total} goals done</span></div></div></div>
      <div class="year-areas">${y.areas.map((ar) => `<div class="year-area"><b>${esc(ar.area)}</b><span class="num">${ar.progress === null ? "–" : pct(ar.progress)}</span>
        <div class="bar"><i style="width:${ar.progress === null ? 0 : pct(ar.progress)}"></i></div><small class="num">${ar.total ? `${ar.done} of ${ar.total} done` : "No goals"}</small></div>`).join("")}</div>
      <div class="year-goals">${y.goals.length ? y.goals.map((g) => archiveGoalRow(g)).join("") : `<div class="empty">No goals that year.</div>`}</div>
    </section>`).join("");
  const archived = a.archived.length ? `<section class="glass pad"><div class="card-h"><h3>${svg(I.box)}Archived in ${esc(a.active)}</h3><span class="meta">${a.archived.length}</span></div>
      ${a.archived.map((g) => archiveGoalRow(g, true)).join("")}</section>` : "";
  const empty = !a.years.length ? `<section class="glass pad"><div class="empty">No closed years yet. At the end of ${esc(a.active)}, use “Close ${esc(a.active)}” in Goals and it will appear here.</div></section>` : "";
  return `<div class="stack" id="archive">${head}${years}${empty}${archived}</div>`;
}

// ---------- habit archive ----------
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FIRST_YEAR = 2025;
const histCache = new Map<number, HistoryYear | "loading" | string>();

function loadHistory(year: number) {
  if (histCache.has(year)) return;
  histCache.set(year, "loading");
  api.habitHistory(String(year))
    .then((h) => histCache.set(year, h))
    .catch((e) => { if (e instanceof LockedError) state.locked = true; histCache.set(year, (e as Error).message); })
    .finally(() => { if (state.view === "archive" && state.archiveTab === "habits") render(); });
}

const rateTxt = (r: { rate: number | null }) => (r.rate === null ? "–" : pct(r.rate));
/** Mean of the habits' target-based rates for one period; null when nothing has happened yet. */
function meanRate(rates: (number | null)[]) {
  const v = rates.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function habitArchive() {
  const { mode, year, month } = state.hist;
  const now = new Date();
  const atEnd = mode === "year" ? year >= now.getFullYear() : year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth());
  const atStart = mode === "year" ? year <= FIRST_YEAR : year <= FIRST_YEAR && month === 0;
  const controls = `<div class="hist-bar">
      <div class="seg two-seg">${(["month", "year"] as const).map((m) => `<label><input type="radio" name="hist-mode" value="${m}"${mode === m ? " checked" : ""}><span>${m === "month" ? "Month" : "Year"}</span></label>`).join("")}</div>
      <div class="hist-nav"><button type="button" class="icon-btn" data-hist="-1" aria-label="Previous"${atStart ? " disabled" : ""}>‹</button>
        <b>${mode === "month" ? `${MONTHS[month]} ${year}` : year}</b>
        <button type="button" class="icon-btn" data-hist="1" aria-label="Next"${atEnd ? " disabled" : ""}>›</button></div></div>`;
  const h = histCache.get(year);
  if (h === undefined || h === "loading") { loadHistory(year); return `<section class="glass pad">${controls}<div class="empty">Loading ${year}…</div></section>`; }
  if (typeof h === "string") return `<section class="glass pad">${controls}<div class="err">${esc(h)}</div></section>`;
  return `<section class="glass pad hist">${controls}${mode === "month" ? monthTable(h, month) : yearView(h)}</section>`;
}

function monthTable(h: HistoryYear, m: number) {
  const prefix = `${h.year}-${String(m + 1).padStart(2, "0")}`;
  const days = h.days.filter((d) => d.date.startsWith(prefix));
  const monthMean = meanRate(h.habits.map((x) => x.months[m].rate));
  const wd = (d: string) => (new Date(d + "T12:00:00").getDay() + 6) % 7;
  const head = `<tr><th></th>${days.map((d) => `<th class="${wd(d.date) >= 5 ? "we" : ""}">${Number(d.date.slice(8))}</th>`).join("")}<th>%</th><th>Best</th></tr>`;
  const rows = h.habits.map((x, i) => {
    const lk = LOOK[x.prop] ?? { c: "#2f6fe4", i: "check" as const };
    return `<tr style="--c:${lk.c}"><th class="hn"><span class="ico">${svg(I[lk.i])}</span>${esc(x.label)}</th>
      ${days.map((d) => `<td><i class="${d.done === null ? "fut" : d.done[i] === "1" ? "on" : ""}" title="${d.date}"></i></td>`).join("")}
      <td class="num">${rateTxt(x.months[m])}</td><td class="num">${x.months[m].best}</td></tr>`;
  }).join("");
  return `<div class="hist-sum">
      <div class="stat"><span>Done this month</span><b class="num">${monthMean === null ? "–" : pct(monthMean)}</b></div>
      <div class="stat"><span>Perfect days</span><b class="num">${h.monthPerfect[m]}</b></div>
      <div class="stat"><span>Best habit</span><b>${(() => { const b = [...h.habits].filter((x) => x.months[m].rate !== null).sort((a, c) => (c.months[m].rate ?? 0) - (a.months[m].rate ?? 0))[0]; return b ? esc(b.label) : "–"; })()}</b></div>
    </div>
    <div class="table-scroll"><table class="mtable">${head}${rows}</table></div>
    <p class="hint">% = how much of each habit's weekly target was reached. Best = longest streak of the month.</p>`;
}

function yearView(h: HistoryYear) {
  const n = h.habits.length;
  const first = h.days[0]?.date ?? `${h.year}-01-01`;
  const lead = (new Date(first + "T12:00:00").getDay() + 6) % 7;
  const level = (b: string | null) => (b === null ? -1 : (() => { const k = [...b].filter((c) => c === "1").length; return k === 0 ? 0 : k >= n ? 4 : Math.min(3, 1 + Math.floor((k / n) * 3)); })());
  const cells = Array(lead).fill(`<i style="background:transparent"></i>`).concat(h.days.map((d) => { const l = level(d.done); return `<i style="background:${l < 0 ? "transparent" : HEAT[l]}" title="${d.date}"></i>`; })).join("");
  const yearMean = meanRate(h.habits.map((x) => x.year.rate));
  const tint = (r: number | null, c: string) => (r === null ? "" : `style="background:color-mix(in srgb, ${c} ${Math.round(12 + r * 70)}%, #fff);color:${r > 0.55 ? "#fff" : "inherit"}"`);
  const rows = h.habits.map((x) => {
    const lk = LOOK[x.prop] ?? { c: "#2f6fe4", i: "check" as const };
    return `<tr style="--c:${lk.c}"><th class="hn"><span class="ico">${svg(I[lk.i])}</span>${esc(x.label)}</th>
      ${x.months.map((mo) => `<td class="num cell" ${tint(mo.rate, lk.c)}>${mo.rate === null ? "" : `${Math.round(mo.rate * 100)}%`}</td>`).join("")}
      <td class="num"><b>${rateTxt(x.year)}</b></td><td class="num">${x.year.best}</td></tr>`;
  }).join("");
  return `<div class="hist-sum">
      <div class="stat"><span>Done in ${h.year}</span><b class="num">${yearMean === null ? "–" : pct(yearMean)}</b></div>
      <div class="stat"><span>Perfect days</span><b class="num">${h.perfectDays}</b></div>
      <div class="stat"><span>Best month</span><b>${(() => { let bi = -1, bv = -1; for (let m = 0; m < 12; m++) { const v = meanRate(h.habits.map((x) => x.months[m].rate)); if (v !== null && v > bv) { bv = v; bi = m; } } return bi < 0 ? "–" : MONTHS[bi]; })()}</b></div>
    </div>
    <div class="year-hm" role="img" aria-label="Habits done per day in ${h.year}">${cells}</div>
    <div class="legend" style="justify-content:flex-end;margin-top:6px">Less ${HEAT.map((c) => `<i style="background:${c}"></i>`).join("")} Perfect</div>
    <div class="table-scroll"><table class="ytable"><tr><th></th>${MONTHS.map((mo) => `<th>${mo.slice(0, 3)}</th>`).join("")}<th>Year</th><th>Best</th></tr>${rows}</table></div>
    <p class="hint">% of each habit's weekly target reached that month (Gym 4 days a week = 100%). Best = longest streak of the year.</p>`;
}

// ---------- Vision 2027 board ----------
const BOARD = "2027";
async function openBoard() {
  state.view = "board";
  render();
  scrollTo(0, 0);
  try { state.board = (await api.board(BOARD)).photos; state.boardError = ""; }
  catch (e) { if (e instanceof LockedError) state.locked = true; else state.boardError = (e as Error).message; }
  if (state.view === "board") render();
}

function boardView() {
  const bar = `<div class="board-bar"><button type="button" class="btn ghost small" data-act="archive-back">← Back</button><button type="button" class="btn ghost small" data-act="photos">Edit photos</button></div>`;
  if (state.boardError) return `${bar}<div class="err">${esc(state.boardError)}</div>`;
  if (!state.board) return `${bar}<section class="glass pad"><div class="empty">Loading your ${BOARD} board…</div></section>`;
  if (!state.board.length) return `${bar}<section class="glass pad"><div class="empty">No photos on the ${BOARD} board yet. Add some with “Edit photos” and choose “Vision ${BOARD}”.</div></section>`;
  const cols = WIDE.matches ? 4 : 2;
  const columns: Photo[][] = Array.from({ length: cols }, () => []);
  state.board.forEach((p, i) => columns[i % cols].push(p));
  const perCol = Math.ceil(state.board.length / cols);
  const img = (p: Photo) => {
    const url = photoUrls.get(`${p.id}@${p.version}`);
    return `<img class="ph${url ? "" : " loading"}" data-photo="${p.id}" data-v="${esc(p.version)}" alt="${esc(p.name)}"${url ? ` src="${url}"` : ""}>`;
  };
  return `${bar}<section class="board" id="vision-2027" aria-label="Vision ${BOARD}" style="aspect-ratio:${cols} / ${(perCol * 1.3).toFixed(2)}">${columns.map((c) => `<div class="board-col">${c.map(img).join("")}</div>`).join("")}</section>`;
}

// ---------- close the year ----------
function openCloseYear(d: Summary) {
  if (!d.goals.ok) return;
  const year = goalsYear(d), next = String(Number(year) + 1);
  const goals = d.goals.data.filter((g) => g.kind === "Goal" && g.status !== "Archived");
  const done = goals.filter((g) => g.status === "Done");
  const open = goals.filter((g) => g.status !== "Done");
  drawer.dataset.kind = "close";
  drawer.innerHTML = `<div class="drawer-bg" data-close></div>
  <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <header class="dr-h"><div><div class="eyebrow">Close the year</div><h2 id="dr-title">Close ${year} and start ${next}</h2></div>
      <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
    <form id="close-form" class="dr-body">
      <div class="close-sum">${ring(goals.length ? done.length / goals.length : 0, `${done.length}/${goals.length}`)}<div><b>${done.length} of ${goals.length} goals done in ${year}</b><span class="meta">${year} moves to the Archive with its results.</span></div></div>
      ${open.length ? `<fieldset class="fld"><legend>Which unfinished goals continue in ${next}?</legend>
        <div class="carry">${open.map((g) => `<label class="carry-row"><input type="checkbox" name="carry" value="${g.id}" checked><span><b>${esc(g.name)}</b><small>${esc(g.area ?? "No area")} · ${esc(goalDetail(g))}</small></span></label>`).join("")}</div>
        <span class="hint">Ticked goals are copied to ${next} with their open milestones. In ${year} they stay as “Not finished”.</span></fieldset>`
        : `<div class="hint">Every goal of ${year} is done. ${next} starts empty.</div>`}
      <div class="err" id="c-err" hidden></div>
    </form>
    <footer class="dr-f"><button type="button" class="btn ghost" data-close>Not yet</button><button type="submit" form="close-form" class="btn" id="c-save">Close ${year}</button></footer>
  </aside>`;
  document.body.classList.add("drawer-open");
  drawer.querySelector<HTMLFormElement>("#close-form")!.addEventListener("submit", async (e) => {
    e.preventDefault();
    const carry = [...drawer.querySelectorAll<HTMLInputElement>('input[name="carry"]:checked')].map((x) => x.value);
    const btn = drawer.querySelector<HTMLButtonElement>("#c-save")!, err = drawer.querySelector<HTMLElement>("#c-err")!;
    btn.disabled = true;
    try {
      const r = await api.closeYear(year, carry);
      closeEditor();
      toast(`${year} closed. Welcome to ${r.year}${r.carried ? ` · ${r.carried} goal${r.carried === 1 ? "" : "s"} carried over` : ""}.`);
      state.archive = null;
      await refresh();
    } catch (e2) { err.textContent = (e2 as Error).message; err.hidden = false; btn.disabled = false; }
  });
}

function lockView() {
  return `<div class="lock"><form class="glass pad" data-form="pin">
    <div class="logo"><span>303</span>Life</div>
    <input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="current-password" aria-label="PIN" placeholder="PIN" maxlength="12">
    ${state.lockError ? `<div class="err">${esc(state.lockError)}</div>` : ""}
    <button class="btn" type="submit">Unlock</button>
  </form></div>`;
}

function bindLock() {
  const form = app.querySelector<HTMLFormElement>("[data-form=pin]")!;
  const input = form.querySelector<HTMLInputElement>("#pin")!;
  input.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const { token } = await api.login(input.value.trim());
      setToken(token);
      state.locked = false;
      state.lockError = "";
      render();
      refresh();
    } catch (err) {
      state.lockError = (err as Error).message;
      render();
    }
  });
}

// ---------- interactions (event delegation) ----------
app.addEventListener("click", async (e) => {
  const jump = (e.target as HTMLElement).closest<HTMLElement>("[data-jump]");
  const viewLink = (e.target as HTMLElement).closest<HTMLElement>("[data-view]");
  if (viewLink) { e.preventDefault(); return viewLink.dataset.view === "board" ? openBoard() : openArchive(); }
  if (jump) {
    e.preventDefault();
    if (state.view !== "dashboard") { state.view = "dashboard"; render(); }
    document.getElementById(jump.dataset.jump!)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    app.querySelectorAll("[data-jump]").forEach((a) => a.toggleAttribute("aria-current", a === jump));
    return;
  }
  const el = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!el) return;
  if (el.dataset.act === "refresh") return refresh(true);
  if (el.dataset.act === "archive-back") { state.view = "dashboard"; render(); scrollTo(0, 0); return; }
  if (el.dataset.archTab) { state.archiveTab = el.dataset.archTab as "goals" | "habits"; render(); return; }
  if (el.dataset.hist) {
    const step = Number(el.dataset.hist), hs = state.hist;
    if (hs.mode === "year") hs.year += step;
    else { hs.month += step; if (hs.month < 0) { hs.month = 11; hs.year--; } if (hs.month > 11) { hs.month = 0; hs.year++; } }
    render();
    return;
  }
  if (el.dataset.restore) {
    el.setAttribute("disabled", "");
    try { await api.saveGoal({ id: el.dataset.restore, status: "In progress" }); toast("Restored"); await refresh(); await loadArchive(); }
    catch (err) { toast((err as Error).message); el.removeAttribute("disabled"); }
    return;
  }
  if (el.dataset.tab) {
    state.view = "dashboard";
    state.tab = el.dataset.tab as Tab;
    store.set(TAB_KEY, state.tab);
    render();
    scrollTo(0, 0);
    return;
  }
  const d = state.data;
  if (!d) return;
  if (el.dataset.act === "goal-new") return openEditor(null, el.dataset.area ?? "");
  if (el.dataset.act === "photos") return openPhotos();
  if (el.dataset.act === "close-year") return openCloseYear(d);
  if (el.dataset.act === "learn-new") return openLearning(null);
  if (el.dataset.editLearn) { const it = d.learning?.ok ? d.learning.data.find((x) => x.id === el.dataset.editLearn) : null; if (it) openLearning(it); return; }
  if (el.dataset.editGoal) { const g = findGoal(el.dataset.editGoal); if (g) openEditor(g); return; }
  if (el.dataset.act === "toggle-archived") { state.showArchived = !state.showArchived; render(); return; }

  if (el.dataset.habit && d.habits.ok) {
    const h = d.habits.data.habits.find((x) => x.prop === el.dataset.habit)!;
    const done = !h.doneToday;
    const ti = (new Date(d.today + "T12:00:00").getDay() + 6) % 7;
    h.doneToday = done; // optimistic
    h.week[ti] = done;
    render();
    try {
      await api.setHabit(h.prop, done);
      await refresh(); // streaks are recomputed on the server
    } catch (err) {
      h.doneToday = !done;
      h.week[ti] = !done;
      render();
      toast((err as Error).message);
    }
    return;
  }

  if (el.dataset.day && el.dataset.date && d.habits.ok) {
    const h = d.habits.data.habits.find((x) => x.prop === el.dataset.day)!;
    const k = (new Date(el.dataset.date + "T12:00:00").getDay() + 6) % 7;
    const done = !h.week[k];
    const isToday = el.dataset.date === d.today;
    h.week[k] = done; // optimistic
    if (isToday) h.doneToday = done;
    render();
    try {
      await api.setHabit(h.prop, done, el.dataset.date);
      await refresh(); // streaks and stats are recomputed on the server
    } catch (err) {
      h.week[k] = !done;
      if (isToday) h.doneToday = !done;
      render();
      toast((err as Error).message);
    }
    return;
  }

  if (el.dataset.prio && d.top3.ok) {
    const p = d.top3.data.find((x) => x.id === el.dataset.prio)!;
    p.done = !p.done;
    render();
    try { await api.setPriority(p.id, p.done); store.set(CACHE_KEY, d); }
    catch (err) { p.done = !p.done; render(); toast((err as Error).message); }
    return;
  }

  if (el.dataset.goal) {
    const done = el.getAttribute("aria-pressed") !== "true";
    el.setAttribute("aria-pressed", String(done));
    try { await api.setGoal(el.dataset.goal, done ? "Done" : "Not started"); await refresh(); }
    catch (err) { el.setAttribute("aria-pressed", String(!done)); toast((err as Error).message); }
  }
});

app.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.name === "hist-mode") { state.hist.mode = t.value as "month" | "year"; render(); }
});

app.addEventListener("submit", async (e) => {
  const form = e.target as HTMLFormElement;
  if (form.dataset.form !== "prio") return;
  e.preventDefault();
  const input = form.querySelector<HTMLInputElement>("input")!;
  const name = input.value.trim();
  if (!name) return;
  input.disabled = true;
  try { await api.addPriority(name); await refresh(); }
  catch (err) { input.disabled = false; toast((err as Error).message); }
});

// ---------- lifecycle ----------
document.addEventListener("visibilitychange", () => { if (!document.hidden) { refresh(); loadWeather(); } });
setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
setInterval(() => { const c = app.querySelector("[data-clock]"); if (c) c.textContent = clockNow(); }, 20_000);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js").catch(() => {});
}

WIDE.addEventListener("change", () => render());
render();
loadWeather();
refresh();
