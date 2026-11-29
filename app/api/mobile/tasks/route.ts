import { body, json, withUser } from '@/lib/mobile-api';
import { applyPlan, proposePlan } from '@/lib/planning';
import { createTaskFor } from '@/lib/tasks';
import { TASK_KIND_LABELS, type TaskKind } from '@/lib/types';
import { isValidDate } from '@/lib/time';
import { InputError } from '@/lib/validate';

/** Quick add from the app's +: { subject, kind, date, difficulty } – the study time is planned right away. */
export const POST = withUser(async (user, req) => {
  const b = await body(req);
  const subject = String(b.subject ?? '').trim().slice(0, 60);
  const kind = String(b.kind ?? 'test') as TaskKind;
  const day = String(b.date ?? '');
  const difficulty = [1, 2, 3].includes(Number(b.difficulty)) ? Number(b.difficulty) as 1 | 2 | 3 : 2;
  if (!subject) throw new InputError('Bitte gib ein Fach ein.');
  if (!(kind in TASK_KIND_LABELS)) throw new InputError('Bitte wähle eine Art.');
  if (!isValidDate(day)) throw new InputError('Bitte wähle ein Datum.');
  const taskId = await createTaskFor(user, { subject, kind, day, time: '08:00', difficulty });
  const p = await proposePlan(user, { kind: 'task', taskId });
  await applyPlan(user, p);
  return json({ ok: true, message: p.blocks.length ? `Eingetragen – ${p.blocks.length} Lernblöcke eingeplant.` : 'Eingetragen. Für Lernzeit war kein freier Platz.' });
});
