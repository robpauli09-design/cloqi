import 'server-only';
// Moodle (used by many universities and schools) – read-only via Moodle's own calendar export:
// Moodle → Kalender → "Kalender exportieren" → "Kalender-URL abrufen". The link contains a personal token
// (no password), works on every Moodle and can be revoked there. CLOQI never writes to Moodle.
//  • due dates (assignments, quizzes closing) → CLOQI tasks, planned like any homework
//  • everything else (course events, lectures, user events) → appointments in a "Moodle" calendar
import { decrypt } from './crypto';
import { parseIcs } from './ics';
import { applyPlan, proposePlan } from './planning';
import { db } from './db';
import { createTask, getConnection, markConnectionSync } from './repo';
import { formatDateDe, utcToZoned } from './time';
import type { TaskKind, User } from './types';
import { fetchPublicCalendar } from './web';
import { isMoodleDeadline as isDeadline, moodleCourse as courseOf, moodleKind, moodleTitle as clean, normalizeMoodleUrl } from './moodle-ics';

export { normalizeMoodleUrl };
import { upsertFeedEvents } from './webuntis';

export interface MoodleStats { events: number; deadlines: number; newTasks: number }

export async function syncMoodle(user: User, now = new Date()): Promise<MoodleStats> {
  const conn = await getConnection(user.id, 'moodle');
  if (!conn?.secretEnc) throw new Error('Moodle ist nicht verbunden.');
  try {
    const text = await fetchPublicCalendar(normalizeMoodleUrl(decrypt(conn.secretEnc)).toString());
    const all = parseIcs(text, user.timezone, new Date(now.getTime() + 120 * 86400000));
    const deadlines = all.filter(isDeadline);
    const events = all.filter(e => !isDeadline(e)).map(e => ({ ...e, summary: courseOf(e) && !e.summary.includes(courseOf(e)) ? `${e.summary} · ${courseOf(e)}` : e.summary }));
    const st = await upsertFeedEvents(user, 'ics', conn.id, events, 'schule', now);

    // due dates → tasks (only future ones; a task the user finished or deleted is not brought back)
    let newTasks = 0;
    const q = await db();
    for (const d of deadlines) {
      const ext = `moodle:${d.uid}`;
      const due = d.start.toISOString();
      const title = clean(d.summary).slice(0, 160);
      const kind: TaskKind = moodleKind(d.summary);
      const course = courseOf(d) || 'Moodle';
      const known = user.prefs.subjects.find(s => course.toLowerCase().includes(s.name.toLowerCase()) || title.toLowerCase().includes(s.name.toLowerCase()));
      const existing = await q.get('SELECT id, status, due_at FROM tasks WHERE user_id = ? AND external_id = ?', [user.id, ext]);
      if (existing) {
        if (new Date(String(existing.due_at)).toISOString() !== due) {
          await q.run('UPDATE tasks SET due_at = ?, title = ? WHERE id = ? AND user_id = ?', [due, title, String(existing.id), user.id]);
          if (existing.status === 'open' && Date.parse(due) > now.getTime()) await applyPlan(user, await proposePlan(user, { kind: 'task', taskId: String(existing.id) })).catch(() => undefined);
        }
        continue;
      }
      if (Date.parse(due) <= now.getTime()) continue;
      const id = await createTask(user.id, {
        title, subject: known?.name ?? course.slice(0, 60), kind, dueAt: due,
        estimatedMinutes: kind === 'test' ? 90 : 60, difficulty: known?.difficulty ?? 2, priority: 2,
      });
      await q.run('UPDATE tasks SET external_id = ? WHERE id = ? AND user_id = ?', [ext, id, user.id]);
      await applyPlan(user, await proposePlan(user, { kind: 'task', taskId: id })).catch(() => undefined);
      newTasks++;
    }
    await markConnectionSync(conn.id, null);
    return { events: st.imported + st.updated, deadlines: deadlines.filter(d => d.start > now).length, newTasks };
  } catch (e) {
    await markConnectionSync(conn.id, e instanceof Error ? e.message : 'Unbekannter Fehler');
    throw e;
  }
}

/** On disconnect: open Moodle tasks go too (finished ones stay in the history). */
export async function forgetMoodle(userId: string) {
  await (await db()).run("DELETE FROM tasks WHERE user_id = ? AND external_id LIKE 'moodle:%' AND status = 'open'", [userId]);
}

export function moodleHost(secretEnc: string | null): string | null {
  try { return secretEnc ? new URL(decrypt(secretEnc)).hostname : null; } catch { return null; }
}

export const nextDueText = (iso: string, tz: string) => { const z = utcToZoned(iso, tz); return `${formatDateDe(z.date, { weekday: true })}, ${z.time}`; };
