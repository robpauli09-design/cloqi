import { body, json, withUser } from '@/lib/mobile-api';
import { addCycleEntry } from '@/lib/repo';
import { isValidDate, todayIn } from '@/lib/time';
import { InputError } from '@/lib/validate';

/** The app's + → "Periode hat begonnen" { date? } – only when Cycle is switched on (consent given). */
export const POST = withUser(async (user, req) => {
  if (!user.prefs.cycleEnabled) throw new InputError('Cycle ist nicht aktiviert.');
  const b = await body(req);
  const today = todayIn(user.timezone);
  const date = b.date ? String(b.date) : today;
  if (!isValidDate(date) || date > today) throw new InputError('Ungültiges Datum.');
  await addCycleEntry(user.id, { date, type: 'period_start', mood: null, energy: null, symptoms: [], note: null });
  return json({ ok: true, message: 'Eingetragen.' });
});
