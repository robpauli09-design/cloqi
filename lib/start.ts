import 'server-only';
import { dayRange, getCalendarItems } from './calendar';
import { buildDashboard } from './insights';
import { listBlocks, listCalendars, listTasks, listThreads } from './repo';
import { listTemplates } from './sport';
import { setLabel } from './sport-data';
import { getProgress } from './stats';
import { addDays, formatDateDe, relativeDayDe, startOfWeek, todayIn, utcToZoned, weekdayOf, WEEKDAYS_DE, WEEKDAYS_SHORT_DE } from './time';
import { TASK_KIND_LABELS, type CalendarItem, type Category, type Suggestion, type User } from './types';
import type { Conflict } from './conflicts';

/**
 * "Start" – one day with everything on it instead of separate tabs (Heute/Kalender/Lernen/Life/Sport).
 * The areas become filters on the same timeline; the week shows how full each day is.
 * Shared by the website (/dashboard) and the app (/api/mobile/start).
 */

export type Lens = 'schule' | 'lernen' | 'sport' | 'frei';
export interface StartItem {
  key: string; kind: CalendarItem['kind'] | 'school'; id: string; title: string; sub: string | null;
  date: string; start: string; end: string; allDay: boolean; category: Category; lens: Lens | null;
  status: CalendarItem['status']; taskId: string | null; occurrenceDate: string | null; location: string | null;
  templateId: string | null;
  lessons?: { title: string; start: string; end: string; room: string | null; cancelled: boolean }[];
}
export interface StartDay { date: string; label: string; items: StartItem[] }
export interface StartWeekDay { date: string; short: string; long: string; today: boolean; past: boolean; hours: Record<Lens, number> }
export interface StartTest { id: string; title: string; subject: string; due: string; dueLabel: string; blocksDone: number; blocksTotal: number; blocks: { date: string; start: string; done: boolean }[] }
export interface StartTraining { id: string; name: string; when: string | null; eventId: string | null; exercises: { name: string; sets: string }[] }
export interface StartData {
  today: string; nowTime: string; name: string;
  days: StartDay[]; week: StartWeekDay[];
  note: string; weekNote: string;
  tests: StartTest[]; trainings: StartTraining[];
  suggestions: Suggestion[]; conflicts: Conflict[];
  progress: { weekDone: number; weekPlanned: number; streak: number; todayMinutes: number; dailyGoal: number };
  lenses: Lens[]; cycle: boolean; firstChat: boolean;
  /** calendars switched off – Start offers to show them again (e.g. WebUntis hidden on the desktop) */
  hiddenCalendars: { id: string; name: string }[];
}

const LENS_OF: Partial<Record<Category, Lens>> = { schule: 'schule', lernen: 'lernen', pruefung: 'lernen', hausuebung: 'lernen', training: 'sport', freizeit: 'frei', privat: 'frei' };
const lensOf = (i: CalendarItem): Lens | null => (i.kind === 'study' || i.kind === 'deadline' ? 'lernen' : i.kind === 'lesson' ? 'schule' : LENS_OF[i.category] ?? null);
const hours = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / 3600000);

export async function buildStart(user: User, now = new Date()): Promise<StartData> {
  const tz = user.timezone;
  const today = todayIn(tz, now);
  const weekStart = startOfWeek(today);
  const until = addDays(today, 14);
  const [items, dash, progress, tasks, blocks, templates, threads, calendars] = await Promise.all([
    getCalendarItems(user, dayRange(weekStart, tz).from, dayRange(until, tz).from),
    buildDashboard(user, now), getProgress(user, now), listTasks(user.id, { openOnly: true }), listBlocks(user.id),
    user.prefs.navTabs.includes('sport') ? listTemplates(user.id) : Promise.resolve([]), listThreads(user.id, 1), listCalendars(user.id),
  ]);
  const t = (iso: string) => utcToZoned(iso, tz).time;
  const d = (iso: string) => utcToZoned(iso, tz).date;
  const templateFor = (i: CalendarItem) => templates.find(x => x.eventId === i.id || `Training: ${x.name}` === i.title)?.id ?? null;
  const toItem = (i: CalendarItem): StartItem => ({
    key: i.key, kind: i.kind, id: i.id, title: i.category === 'training' ? i.title.replace(/^Training:\s*/, '') : i.title, date: d(i.startAt), start: i.allDay ? '' : t(i.startAt), end: i.allDay ? '' : t(i.endAt),
    allDay: i.allDay, category: i.category, lens: lensOf(i), status: i.status, taskId: i.taskId, occurrenceDate: i.occurrenceDate,
    location: i.location, templateId: i.category === 'training' ? templateFor(i) : null,
    sub: i.kind === 'study' ? (i.description || null) : i.kind === 'deadline' ? 'Prüfungstermin' : i.location,
  });

  // days: today … +13, consecutive lessons of a day folded into one "Schule" row
  const days: StartDay[] = [];
  for (let n = 0; n < 14; n++) {
    const date = addDays(today, n);
    const ofDay = items.filter(i => d(i.startAt) === date && i.status !== 'missed').sort((a, b) => a.startAt.localeCompare(b.startAt));
    const out: StartItem[] = [];
    const lessons = ofDay.filter(i => i.kind === 'lesson');
    if (lessons.length) {
      const live = lessons.filter(l => l.status !== 'cancelled');
      const first = live[0] ?? lessons[0], last = (live.length ? live : lessons).at(-1)!;
      out.push({
        key: `school:${date}`, kind: 'school', id: date, title: live.length ? `Schule · ${live.length} ${live.length === 1 ? 'Stunde' : 'Stunden'}` : 'Schule fällt aus',
        sub: [...new Set(live.map(l => l.title))].slice(0, 6).join(', ') || null, date, start: t(first.startAt), end: t(last.endAt), allDay: false,
        category: 'schule', lens: 'schule', status: live.length ? 'active' : 'cancelled', taskId: null, occurrenceDate: null, location: null, templateId: null,
        lessons: lessons.map(l => ({ title: l.title, start: t(l.startAt), end: t(l.endAt), room: l.location, cancelled: l.status === 'cancelled' })),
      });
    }
    for (const i of ofDay) if (i.kind !== 'lesson') out.push(toItem(i));
    out.sort((a, b) => (a.allDay === b.allDay ? a.start.localeCompare(b.start) : a.allDay ? -1 : 1));
    days.push({ date, label: n === 0 ? 'Heute' : n === 1 ? 'Morgen' : formatDateDe(date, { weekday: true }), items: out });
  }

  // week: the next 7 days (a rolling week – on a Sunday the calendar week would be nearly over)
  const week: StartWeekDay[] = [];
  for (let n = 0; n < 7; n++) {
    const date = addDays(today, n);
    const h: Record<Lens, number> = { schule: 0, lernen: 0, sport: 0, frei: 0 };
    for (const i of items) {
      if (d(i.startAt) !== date || i.allDay || i.status === 'cancelled' || i.status === 'missed' || i.kind === 'deadline') continue;
      const l = lensOf(i);
      if (l) h[l] += hours(i.startAt, i.endAt);
    }
    for (const k of Object.keys(h) as Lens[]) h[k] = Math.round(h[k] * 2) / 2;
    const wd = weekdayOf(date) - 1;
    week.push({ date, short: WEEKDAYS_SHORT_DE[wd], long: WEEKDAYS_DE[wd], today: date === today, past: false, hours: h });
  }

  // tests with their study blocks (next 4 weeks)
  const soon = tasks.filter(x => x.dueAt > now.toISOString() && d(x.dueAt) <= addDays(today, 28)).slice(0, 6);
  const tests: StartTest[] = soon.map(x => {
    const bs = blocks.filter(b => b.taskId === x.id && b.status !== 'missed').sort((a, b) => a.startAt.localeCompare(b.startAt));
    return {
      id: x.id, title: x.title || `${TASK_KIND_LABELS[x.kind]} ${x.subject}`, subject: x.subject, due: d(x.dueAt),
      dueLabel: `${relativeDayDe(d(x.dueAt), today)}${x.kind === 'hausuebung' ? '' : `, ${t(x.dueAt)}`}`,
      blocksDone: bs.filter(b => b.status === 'done').length, blocksTotal: bs.length,
      blocks: bs.map(b => ({ date: d(b.startAt), start: t(b.startAt), done: b.status === 'done' })),
    };
  });
  const trainings: StartTraining[] = templates.map(x => ({
    id: x.id, name: x.name, eventId: x.eventId,
    when: x.schedule ? `${x.schedule.weekdays.map(w => WEEKDAYS_SHORT_DE[w - 1]).join(' + ')} ${x.schedule.time}` : null,
    exercises: x.exercises.map(e => ({ name: e.name, sets: e.sets.length ? `${e.sets.length} × ${setLabel(e.kind, e.sets[0])}` : '' })),
  }));

  // an honest week note from real numbers
  const rest = week.filter(w => !w.past);
  const total = (w: StartWeekDay) => w.hours.schule + w.hours.lernen + w.hours.sport + w.hours.frei;
  const busiest = rest.reduce<StartWeekDay | null>((m, w) => (!m || total(w) > total(m) ? w : m), null);
  const parts: string[] = [];
  if (busiest && total(busiest) >= 4) parts.push(`${busiest.today ? 'Heute' : busiest.long} ist dein vollster Tag (${String(total(busiest)).replace('.', ',')} h).`);
  if (progress.weekPlanned) parts.push(`${progress.weekDone} von ${progress.weekPlanned} Lernblöcken diese Woche sind erledigt.`);
  if (tests[0]) parts.push(`Als Nächstes: ${tests[0].title} – ${tests[0].dueLabel}.`);
  const weekNote = parts.join(' ') || 'Diese Woche ist noch ruhig. Sag mir, was ansteht – ich plane drumherum.';

  const tabs = user.prefs.navTabs;
  return {
    today, nowTime: t(now.toISOString()), name: user.name,
    days, week, note: dash.insight, weekNote, tests, trainings,
    suggestions: dash.suggestions, conflicts: dash.conflicts,
    progress: { weekDone: progress.weekDone, weekPlanned: progress.weekPlanned, streak: progress.streak, todayMinutes: progress.todayMinutes, dailyGoal: progress.dailyGoal },
    lenses: ['schule', ...(tabs.includes('learn') ? ['lernen' as const] : []), ...(tabs.includes('sport') ? ['sport' as const] : []), ...(tabs.includes('life') ? ['frei' as const] : [])],
    cycle: user.prefs.cycleEnabled, firstChat: threads.length === 0,
    hiddenCalendars: calendars.filter(c => !c.visible).map(c => ({ id: c.id, name: c.name })),
  };
}


