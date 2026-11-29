import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Link2 } from 'lucide-react';
import { requireReadyUser } from '@/lib/auth';
import { buildStart } from '@/lib/start';
import { StartView } from './StartView';

export const metadata: Metadata = { title: 'Start' };

const SETUP: Record<string, { label: string; href: string }> = {
  webuntis: { label: 'WebUntis verbinden', href: '/connect#webuntis' },
  import: { label: 'Stundenplan importieren', href: '/connect#import' },
  manual: { label: 'Stundenplan erstellen', href: '/connect#manual' },
  kalender: { label: 'Kalender verbinden', href: '/connect' },
};

/** Start: one day with everything on it – the areas are filters, not separate apps. */
export default async function StartPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const user = await requireReadyUser();
  const { setup } = await searchParams;
  const next = setup ? SETUP[setup] : undefined;
  const data = await buildStart(user);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {next && (
        <Link href={next.href} className="flex animate-rise items-center gap-3 rounded-2xl border border-leaf/30 bg-leaf-soft px-4 py-3 text-sm font-semibold text-leaf-dark">
          <Link2 size={17} /> Nächster Schritt: {next.label} <ArrowRight size={15} className="ml-auto" />
        </Link>
      )}
      <StartView data={data} mascot={user.prefs.mascot} />
    </div>
  );
}
