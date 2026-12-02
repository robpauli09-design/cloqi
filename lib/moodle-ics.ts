// Pure Moodle helpers (no server imports) – used by lib/moodle.ts and tested in moodle-ics.test.ts.
import type { IcsEvent } from './ics';

/** Accepts the export link (https:// or webcal://) and makes it cover everything: all courses, recent + upcoming. */
export function normalizeMoodleUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://')); } catch { throw new Error('Das ist kein gültiger Link.'); }
  if (url.protocol !== 'https:') throw new Error('Der Link muss mit https:// beginnen.');
  if (url.username || url.password) throw new Error('Dieser Link wird aus Sicherheitsgründen nicht akzeptiert.');
  if (!/\/calendar\/export_execute\.php$/i.test(url.pathname) || !url.searchParams.get('authtoken') || !url.searchParams.get('userid')) {
    throw new Error('Das ist nicht der Moodle-Kalenderlink. In Moodle: Kalender → „Kalender exportieren“ → „Kalender-URL abrufen“ und diesen Link kopieren.');
  }
  url.searchParams.set('preset_what', 'all');            // all courses + own events
  url.searchParams.set('preset_time', 'recentupcoming'); // last and next 60 days
  return url;
}

const DUE = /(ist fällig|fällig|is due|\bdue\b|abgabe(termin)?|schließt|closes|deadline|endet)/i;
const QUIZ = /\b(quiz|test|prüfung|klausur|exam|klassenarbeit|schularbeit)\b/i;

export const moodleCourse = (e: IcsEvent) => (e.categories[0] ?? '').trim();
/** a due date in Moodle is a moment (start = end) whose title says so */
export const isMoodleDeadline = (e: IcsEvent) => DUE.test(e.summary) && e.end.getTime() - e.start.getTime() <= 60_000;
/** "Übungsblatt 3 ist fällig" → "Übungsblatt 3" */
export const moodleTitle = (s: string) => s.replace(/\s*(ist fällig|is due|schließt|closes|endet|\(fällig\))\s*$/i, '').replace(/^(fällig|abgabe):\s*/i, '').trim() || 'Abgabe';
export const moodleKind = (s: string): 'test' | 'hausuebung' => (QUIZ.test(s) ? 'test' : 'hausuebung');

/** https://moodle.uni.at/moodle/calendar/export_execute.php → https://moodle.uni.at/moodle */
export function moodleBase(calendarLink: string): string {
  const u = new URL(calendarLink);
  return `${u.origin}${u.pathname.replace(/\/calendar\/export_execute\.php$/i, '')}`;
}
