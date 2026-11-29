import { body, json, withUser } from '@/lib/mobile-api';
import { getCalendar, listCalendars, updateCalendar } from '@/lib/repo';
import { InputError } from '@/lib/validate';

/** The app's "Kalender anzeigen": list the calendars and switch them on/off (same as the website's calendar list). */
export const GET = withUser(async user => json({
  calendars: (await listCalendars(user.id)).map(c => ({ id: c.id, name: c.name, color: c.color, kind: c.kind, visible: c.visible })),
}));

/** { id, visible } */
export const PATCH = withUser(async (user, req) => {
  const b = await body(req);
  const id = String(b.id ?? '');
  if (!id || !await getCalendar(user.id, id)) throw new InputError('Kalender nicht gefunden.');
  await updateCalendar(user.id, id, { visible: b.visible === true });
  return json({ ok: true });
});
