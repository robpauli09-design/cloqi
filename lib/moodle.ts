import 'server-only';
// Moodle (used by many universities and schools) – read-only via Moodle's own calendar export:
// Moodle → Kalender → "Kalender exportieren" → "Kalender-URL abrufen". The link contains a personal token
// (no password), works on every Moodle and can be revoked there. CLOQI never writes to Moodle.
//  • due dates (assignments, quizzes closing) → CLOQI tasks, planned like any homework
//  • everything else (course events, lectures, user events) → appointments in a "Moodle" calendar
import { decrypt, encrypt } from './crypto';
import { parseIcs } from './ics';
import { applyPlan, proposePlan } from './planning';
import { db } from './db';
import { createTask, getConnection, markConnectionSync, upsertConnection } from './repo';
import { formatDateDe, utcToZoned } from './time';
import type { TaskKind, User } from './types';
import { fetchPublicCalendar, fetchPublicFile, fetchPublicJson } from './web';
import { htmlToText } from './text';
import { isMoodleDeadline as isDeadline, moodleBase, moodleCourse as courseOf, moodleKind, moodleTitle as clean, normalizeMoodleUrl } from './moodle-ics';

export { normalizeMoodleUrl };
import { upsertFeedEvents } from './webuntis';

export interface MoodleStats { events: number; deadlines: number; newTasks: number }

export async function syncMoodle(user: User, now = new Date(), forceMaterials = false): Promise<MoodleStats> {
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
    // course materials change rarely – refresh the index every 6 hours (a failure never breaks dates/deadlines)
    const m = conn.config.moodle;
    if (m?.tokenEnc && (forceMaterials || !m.matAt || now.getTime() - Date.parse(m.matAt) > 6 * 3600_000)) await syncMoodleMaterials(user).catch(() => undefined);
    return { events: st.imported + st.updated, deadlines: deadlines.filter(d => d.start > now).length, newTasks };
  } catch (e) {
    await markConnectionSync(conn.id, e instanceof Error ? e.message : 'Unbekannter Fehler');
    throw e;
  }
}

/** On disconnect: open Moodle tasks go too (finished ones stay in the history). */
export async function forgetMoodle(userId: string) {
  await (await db()).run("DELETE FROM school_items WHERE user_id = ? AND kind = 'moodle'", [userId]);
  await (await db()).run("DELETE FROM tasks WHERE user_id = ? AND external_id LIKE 'moodle:%' AND status = 'open'", [userId]);
}

export function moodleHost(secretEnc: string | null): string | null {
  try { return secretEnc ? new URL(decrypt(secretEnc)).hostname : null; } catch { return null; }
}

export const nextDueText = (iso: string, tz: string) => { const z = utcToZoned(iso, tz); return `${formatDateDe(z.date, { weekday: true })}, ${z.time}`; };

// ---------------------------------------------------------------- course materials (Moodle web service, read-only)
// The student copies the "Moodle mobile web service" key from Moodle (Einstellungen → Sicherheitsschlüssel) – no
// password, works with university single sign-on too. CLOQI only calls read functions; the key is stored encrypted.

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const PART = 2500;


async function ws(base: string, token: string, fn: string, params: Record<string, string | number> = {}): Promise<J> {
  const u = new URL(`${base}/webservice/rest/server.php`);
  u.searchParams.set('wstoken', token);
  u.searchParams.set('wsfunction', fn);
  u.searchParams.set('moodlewsrestformat', 'json');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  let r: J;
  try { r = await fetchPublicJson(u.toString()) as J; } catch (e) {
    if (e instanceof Error && /erlaubt/.test(e.message)) throw e;
    throw new Error(`Deine Moodle (${u.hostname}) antwortet gerade nicht – versuch es in ein paar Minuten nochmal.`);
  }
  if (r && typeof r === 'object' && !Array.isArray(r) && r.exception) {
    if (r.errorcode === 'invalidtoken') throw new Error('Der Moodle-Schlüssel ist ungültig oder abgelaufen. Kopiere ihn bitte neu.');
    if (r.errorcode === 'accessexception' || r.errorcode === 'webservicesnotenabled' || r.errorcode === 'enablewsdescription') throw new Error('Deine Moodle erlaubt diesen Zugriff nicht (Web-Service ausgeschaltet). Termine und Abgaben funktionieren trotzdem.');
    throw new Error(`Moodle meldet: ${String(r.message ?? r.errorcode).slice(0, 160)}`);
  }
  return r;
}

async function credentials(user: User) {
  const conn = await getConnection(user.id, 'moodle');
  const m = conn?.config.moodle;
  if (!conn?.secretEnc || !m?.tokenEnc) return null;
  return { conn, m, base: m.base ?? moodleBase(decrypt(conn.secretEnc)), token: decrypt(m.tokenEnc) };
}

/** Checks the key, stores it encrypted and builds the index of course materials. */
export async function connectMoodleMaterials(user: User, rawToken: string): Promise<{ courses: number; files: number } | null> {
  const token = rawToken.trim();
  if (!/^[a-f0-9]{32}$/i.test(token)) throw new Error('Das sieht nicht wie ein Moodle-Schlüssel aus (32 Zeichen aus 0–9 und a–f).');
  const conn = await getConnection(user.id, 'moodle');
  if (!conn?.secretEnc) throw new Error('Verbinde zuerst den Moodle-Kalender (Schritt 1).');
  const base = moodleBase(decrypt(conn.secretEnc));
  const site = await ws(base, token, 'core_webservice_get_site_info');
  await upsertConnection(user.id, 'moodle', { config: { ...conn.config, moodle: { ...(conn.config.moodle ?? { host: new URL(base).hostname }), base, tokenEnc: encrypt(token), site: String(site.sitename ?? '').slice(0, 80) } } });
  return syncMoodleMaterials(user);
}

/** Index: course › section › material (title, short description, where to read it). Files are not stored. */
export async function syncMoodleMaterials(user: User): Promise<{ courses: number; files: number } | null> {
  const c = await credentials(user);
  if (!c) return null;
  try { return await indexMaterials(user, c); } catch (e) {
    await upsertConnection(user.id, 'moodle', { config: { ...c.conn.config, moodle: { ...c.m, matAt: new Date().toISOString(), matError: e instanceof Error ? e.message : 'Fehler' } } });
    throw e;
  }
}

async function indexMaterials(user: User, c: NonNullable<Awaited<ReturnType<typeof credentials>>>): Promise<{ courses: number; files: number }> {
  const site = await ws(c.base, c.token, 'core_webservice_get_site_info');
  const courses = (await ws(c.base, c.token, 'core_enrol_get_users_courses', { userid: Number(site.userid) }) as unknown as J[])
    .filter(x => x.visible !== 0).sort((a, b) => Number(b.lastaccess ?? 0) - Number(a.lastaccess ?? 0)).slice(0, 25);
  const q = await db();
  const seen: string[] = [];
  for (const course of courses) {
    let sections: J[] = [];
    try { sections = await ws(c.base, c.token, 'core_course_get_contents', { courseid: Number(course.id) }) as unknown as J[]; } catch { continue; }
    for (const sec of sections) {
      for (const mod of (sec.modules ?? []) as J[]) {
        if (!['resource', 'folder', 'page', 'url', 'assign', 'book'].includes(mod.modname) || mod.visible === 0) continue;
        const where = [course.fullname, sec.name].filter(Boolean).join(' › ').slice(0, 200);
        const desc = htmlToText(String(mod.description ?? '')).slice(0, 1500);
        const files = ((mod.contents ?? []) as J[]).filter(f => f.type === 'file' && f.fileurl);
        const entries = mod.modname === 'resource' || mod.modname === 'folder'
          ? files.map(f => ({ id: `${course.id}:${mod.id}:${String(f.filename).replace(/[{}",\\]/g, '')}`.slice(0, 300), title: mod.modname === 'resource' ? String(mod.name) : `${mod.name} – ${f.filename}`, file: String(f.fileurl), time: Number(f.timemodified ?? 0) }))
          : [{ id: `${course.id}:${mod.id}`, title: String(mod.name), file: mod.modname === 'page' || mod.modname === 'book' ? String(files[0]?.fileurl ?? '') : '', time: Number(mod.contentsinfo?.lastmodified ?? 0) }];
        for (const e of entries.slice(0, 40)) {
          if (seen.length >= 600) break;
          seen.push(e.id);  // ids are short and free of array-literal characters (see above)
          const body = mod.modname === 'url' ? `${desc}\nLink: ${files[0]?.fileurl ?? ''}`.trim() : desc;
          await q.run(`INSERT INTO school_items (user_id, kind, external_id, title, context, body, api_path, web_url, modified_at)
            VALUES (?, 'moodle', ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (user_id, kind, external_id) DO UPDATE SET title = excluded.title, context = excluded.context, body = excluded.body,
              api_path = excluded.api_path, web_url = excluded.web_url, modified_at = excluded.modified_at`,
          [user.id, e.id, e.title.slice(0, 200), where, body.slice(0, 2000), e.file.slice(0, 1000), String(mod.url ?? '') || null, e.time ? new Date(e.time * 1000).toISOString() : null]);
        }
      }
    }
  }
  if (seen.length) await q.run(`DELETE FROM school_items WHERE user_id = ? AND kind = 'moodle' AND NOT (external_id = ANY(?::text[]))`, [user.id, `{${seen.map(x => `"${x.replace(/["\\]/g, '')}"`).join(',')}}`]);
  await upsertConnection(user.id, 'moodle', { config: { ...c.conn.config, moodle: { ...c.m, courses: courses.length, files: seen.length, matAt: new Date().toISOString(), matError: null } } });
  return { courses: courses.length, files: seen.length };
}

/** Reads one Moodle material in parts: PDF/text/HTML files as text, otherwise the description. */
export async function readMoodle(user: User, externalId: string, part = 1) {
  const q = await db();
  const r = await q.get("SELECT * FROM school_items WHERE user_id = ? AND kind = 'moodle' AND external_id = ?", [user.id, externalId]);
  if (!r) throw new Error('Diese Unterlage kenne ich nicht (mehr).');
  let text = String(r.body ?? '');
  let note: string | undefined;
  const file = String(r.api_path ?? '');
  if (file) {
    const c = await credentials(user);
    if (!c) throw new Error('Moodle-Unterlagen sind nicht verbunden.');
    const u = new URL(file);
    if (u.hostname !== new URL(c.base).hostname) throw new Error('Diese Datei liegt nicht auf deiner Moodle.');
    u.searchParams.set('token', c.token);
    const { type, bytes } = await fetchPublicFile(u.toString());
    const name = file.toLowerCase();
    if (type.includes('pdf') || name.endsWith('.pdf')) {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text: pages } = await extractText(pdf, { mergePages: true });
      text = String(pages).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (!text) note = 'Das PDF enthält keinen Text (vermutlich eingescannt) – öffne es in Moodle.';
    } else if (/text\/html/.test(type) || name.endsWith('.html')) text = htmlToText(bytes.toString('utf8'));
    else if (/text\/plain|text\/markdown|text\/csv/.test(type) || /\.(txt|md|csv)$/.test(name)) text = bytes.toString('utf8');
    else note = 'Diesen Dateityp (z. B. Word/PowerPoint) kann ich noch nicht lesen – öffne ihn in Moodle.';
  }
  const parts = Math.max(1, Math.ceil(text.length / PART));
  const n = Math.min(Math.max(1, Math.floor(part) || 1), parts);
  return { title: r.title, where: r.context, part: n, parts, link: r.web_url ?? null, text: text.slice((n - 1) * PART, n * PART) || '(kein Text)', note };
}

export async function forgetMoodleMaterials(userId: string) {
  await (await db()).run("DELETE FROM school_items WHERE user_id = ? AND kind = 'moodle'", [userId]);
  const conn = await getConnection(userId, 'moodle');
  if (conn?.config.moodle) await upsertConnection(userId, 'moodle', { config: { ...conn.config, moodle: { host: conn.config.moodle.host } } });
}

/** For the AI prompt: which Moodle (if materials are connected) and how much is indexed. */
export async function moodleStats(user: User): Promise<{ site: string; courses: number; files: number } | null> {
  const conn = await getConnection(user.id, 'moodle');
  const m = conn?.config.moodle;
  if (!m?.tokenEnc) return null;
  return { site: m.site || m.host, courses: m.courses ?? 0, files: m.files ?? 0 };
}
