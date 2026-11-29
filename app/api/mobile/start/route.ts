import { json, withUser } from '@/lib/mobile-api';
import { buildStart } from '@/lib/start';

/** Start for the app: one day with everything on it, the week, tests and training plans (same as the website). */
export const GET = withUser(async user => json(await buildStart(user)));
