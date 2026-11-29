'use client';

import { createContext, useActionState, useContext, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock3, Dumbbell, Flower2, MapPin, MessageCircleHeart, Play, Plus, Repeat, Sparkles, X } from 'lucide-react';
import { createEventAction, addRoutineAction, toggleCalendarVisibility } from '@/app/actions/calendar';
import { quickTaskAction } from '@/app/actions/learn';
import { logCycle } from '@/app/actions/settings';
import { startWorkoutAction } from '@/app/actions/sport';
import { MissedActions, StudyCheck, SuggestionActions } from '@/components/ItemActions';
import { MascotAvatar, type MascotName } from '@/components/Mascot';
import { toast } from '@/components/Toaster';
import type { Lens, StartData, StartItem, StartTest, StartTraining } from '@/lib/start';
import { CATEGORY_META, TASK_KIND_LABELS } from '@/lib/types';

import type { ActionResult as ActionResultLike } from '@/lib/validate';

const LENS: Record<Lens, { label: string; color: string; more: { label: string; href: string } }> = {
  schule: { label: 'Schule', color: CATEGORY_META.schule.color, more: { label: 'Stundenplan', href: '/calendar?view=week' } },
  lernen: { label: 'Lernen', color: CATEGORY_META.lernen.color, more: { label: 'Alle Tests', href: '/learn' } },
  sport: { label: 'Sport', color: CATEGORY_META.training.color, more: { label: 'Trainingspläne', href: '/sport' } },
  frei: { label: 'Freizeit', color: CATEGORY_META.freizeit.color, more: { label: 'Routinen', href: '/life' } },
};
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

type Sheet =
  | { type: 'item'; item: StartItem } | { type: 'test'; test: StartTest } | { type: 'training'; training: StartTraining }
  | { type: 'add'; form?: 'termin' | 'test' | 'training' | 'routine' | 'cycle' };

export function StartView({ data, mascot }: { data: StartData; mascot: MascotName }) {
  const router = useRouter();
  const [view, setView] = useState<'tag' | 'woche'>('tag');
  const [lens, setLens] = useState<Lens | null>(null);
  const [dayIdx, setDayIdx] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const day = data.days[dayIdx];
  const missed = data.suggestions.filter(s => s.kind === 'missed');
  const missedLabels = missed.map(m => m.message.match(/deinen (.+?)-Lernblock \((\d\d:\d\d) Uhr\)/)).filter(Boolean).map(m => `${m![1]} ${m![2]}`).join(', ');
  const others = data.suggestions.filter(s => missed.length < 2 || s.kind !== 'missed');

  // the + follows the lens: Sport → training, Lernen → test, Freizeit → routine
  const openAdd = () => setSheet({ type: 'add', form: lens === 'sport' ? 'training' : lens === 'lernen' ? 'test' : lens === 'frei' ? 'routine' : undefined });

  return (
    <div className="space-y-5">
      {/* header */}
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{data.days[0].label === 'Heute' && new Date(`${data.today}T12:00:00`).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Hey{data.name ? `, ${data.name}` : ''}!</h1>
        </div>
        <Link href="/calendar" className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-ink-soft transition hover:border-leaf/50 hover:text-leaf-dark active:scale-95" aria-label="Ganzer Kalender" title="Ganzer Kalender">
          <CalendarDays size={19} />
        </Link>
        <button onClick={openAdd} className="btn-primary hidden h-10 lg:inline-flex"><Plus size={17} /> Eintragen</button>
      </header>

      {/* CLOQI's note – derived from real data */}
      <div className="flex items-start gap-3 rounded-2xl border border-line bg-white p-3.5 pr-4 shadow-card">
        <MascotAvatar name={mascot} size={36} />
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[.12em] text-leaf-dark">CLOQI · {view === 'tag' ? day.label : 'Diese Woche'}</p>
          <p className="text-sm text-ink">{view === 'tag' && dayIdx === 0 ? data.note : view === 'woche' ? data.weekNote : noteFor(day.items)}</p>
        </div>
      </div>

      {data.hiddenCalendars.length > 0 && <HiddenCalendars list={data.hiddenCalendars} />}

      {data.firstChat && (
        <Link href="/ai" className="flex items-center gap-3 rounded-2xl border-2 border-leaf/30 bg-white p-3.5 text-sm font-semibold transition hover:border-leaf/60">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-leaf-soft text-leaf-dark"><MessageCircleHeart size={18} /></span>
          <span className="flex-1">Schreib CLOQI deine erste Nachricht<span className="block text-xs font-normal text-ink-soft">Sag einfach, was ansteht – oder trag es mit + selbst ein.</span></span>
          <ArrowRight size={16} className="text-leaf-dark" />
        </Link>
      )}

      {(missed.length > 1 || others.length > 0 || data.conflicts.length > 0) && (
        <section className="space-y-2" aria-label="Was hat sich verändert?">
          {missed.length > 1 && (
            <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
              <p className="text-sm font-medium">Du hast {missed.length} Lernblöcke verpasst{missedLabels ? ` (${missedLabels})` : ''}. Soll ich die Zeit neu einplanen?</p>
              <div className="mt-3"><MissedActions ids={missed.map(m => m.id)} /></div>
            </div>
          )}
          {others.map(s => (
            <div key={s.id} className="rounded-2xl border border-line bg-white p-4 shadow-card">
              <p className="text-sm font-medium">{s.message}</p>
              <div className="mt-3"><SuggestionActions id={s.id} kind={s.kind} /></div>
            </div>
          ))}
          {data.conflicts.slice(0, 2).map(c => (
            <Link key={`${c.a.key}-${c.b.key}`} href="/calendar" className="block rounded-2xl border border-danger/25 bg-danger-soft/60 p-4 text-sm">
              <b className="text-danger">Überschneidung:</b> „{c.a.title}“ und „{c.b.title}“ – im Kalender lösen →
            </Link>
          ))}
        </section>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {/* Tag | Woche with a sliding indicator */}
          <div className="relative grid grid-cols-2 rounded-2xl border border-line bg-white p-1" role="tablist" aria-label="Ansicht">
            <span aria-hidden className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-leaf-dark shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] ${view === 'woche' ? 'translate-x-full' : ''}`} />
            {(['tag', 'woche'] as const).map(v => (
              <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
                className={`relative z-10 rounded-xl py-2 text-sm font-semibold transition-colors duration-200 ${view === v ? 'text-white' : 'text-ink-soft hover:text-ink'}`}>
                {v === 'tag' ? 'Tag' : 'Woche'}
              </button>
            ))}
          </div>

          {/* areas are lenses on the same day, not separate apps */}
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0" role="group" aria-label="Filter">
            <Chip on={lens === null} onClick={() => setLens(null)}>Alles</Chip>
            {data.lenses.map(l => <Chip key={l} on={lens === l} dot={LENS[l].color} onClick={() => setLens(lens === l ? null : l)}>{LENS[l].label}</Chip>)}
          </div>

          {view === 'tag'
            ? <DayView key={`${dayIdx}-${lens}`} data={data} dayIdx={dayIdx} setDayIdx={setDayIdx} lens={lens} open={item => setSheet({ type: 'item', item })} onStart={id => startTraining(id, router)} />
            : <WeekView key={`w-${lens}`} data={data} lens={lens} pickDay={date => { const i = data.days.findIndex(x => x.date === date); if (i >= 0) { setDayIdx(i); setView('tag'); } }}
                openTest={test => setSheet({ type: 'test', test })} openTraining={training => setSheet({ type: 'training', training })} />}
        </div>

        {/* desktop: what's next, always in view */}
        <aside className="hidden space-y-4 xl:block">
          <NextLists data={data} lens={null} openTest={test => setSheet({ type: 'test', test })} openTraining={training => setSheet({ type: 'training', training })} />
          {(() => {
            // the next 7 days, like the week view (a calendar week would be nearly empty on a Sunday)
            const study = data.days.slice(0, 7).flatMap(x => x.items).filter(i => i.kind === 'study');
            const done = study.filter(i => i.status === 'done').length;
            return (
              <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">Nächste 7 Tage</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular">{study.length ? <>{done}<span className="text-base text-ink-faint"> / {study.length} Lernblöcke erledigt</span></> : <span className="text-base">Keine Lernblöcke geplant</span>}</p>
                {study.length > 0 && <div className="mt-2 h-2 overflow-hidden rounded-full bg-leaf-soft"><div className="h-full rounded-full bg-leaf transition-[width] duration-700" style={{ width: `${(done / study.length) * 100}%` }} /></div>}
                {data.progress.streak > 0 && <p className="mt-2 text-xs text-ink-soft">{data.progress.streak} {data.progress.streak === 1 ? 'Tag' : 'Tage'} in Folge gelernt</p>}
              </div>
            );
          })()}
        </aside>
      </div>

      {/* phone: + floats above the bottom navigation */}
      <button onClick={openAdd} aria-label="Eintragen"
        className="fixed bottom-28 right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-leaf-dark text-white shadow-lift transition duration-200 active:scale-90 lg:hidden">
        <Plus size={26} className={`transition-transform duration-300 ${sheet?.type === 'add' ? 'rotate-45' : ''}`} />
      </button>

      {sheet && <SheetFrame onClose={() => setSheet(null)} title={sheetTitle(sheet)}>
        <SheetBody sheet={sheet} data={data} setSheet={setSheet} />
      </SheetFrame>}
    </div>
  );
}

/** a short honest line for days other than today */
function noteFor(items: StartItem[]): string {
  if (!items.length) return 'Noch nichts geplant – ein freier Tag.';
  const study = items.filter(i => i.kind === 'study').length;
  const parts = [
    items.some(i => i.kind === 'school') ? 'Schule' : '',
    study ? `${study} ${study === 1 ? 'Lernblock' : 'Lernblöcke'}` : '',
    items.some(i => i.category === 'training') ? 'Training' : '',
    items.some(i => i.kind === 'deadline') ? 'ein Test' : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ').replace(/, ([^,]*)$/, ' und $1')}.` : `${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}.`;
}

async function startTraining(templateId: string | null, router: ReturnType<typeof useRouter>) {
  const r = await startWorkoutAction(templateId);
  if (!r.ok) { toast(r.error ?? 'Konnte das Training nicht starten.', 'error'); return; }
  router.push('/sport');
}

/** a hidden calendar (e.g. WebUntis switched off on the desktop) would silently empty the day – say so, one tap to undo */
function HiddenCalendars({ list }: { list: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const show = () => start(async () => {
    for (const c of list) await toggleCalendarVisibility(c.id, true);
    toast(list.length === 1 ? `${list[0].name} ist wieder sichtbar.` : 'Alle Kalender sind wieder sichtbar.');
    router.refresh();
  });
  return (
    <div className="flex animate-rise items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 text-ink-soft"><b className="text-ink">{list.map(c => c.name).join(', ')}</b> {list.length === 1 ? 'ist' : 'sind'} ausgeblendet.</span>
      <button onClick={show} disabled={pending} className="btn-outline btn-sm shrink-0">{pending ? '…' : 'Einblenden'}</button>
    </div>
  );
}

function Chip({ on, dot, onClick, children }: { on: boolean; dot?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition duration-200 active:scale-95 ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white text-ink-soft hover:border-ink/30 hover:text-ink'}`}>
      {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}{children}
    </button>
  );
}

// ---------------------------------------------------------------- Tag
function DayView({ data, dayIdx, setDayIdx, lens, open, onStart }: {
  data: StartData; dayIdx: number; setDayIdx: (i: number) => void; lens: Lens | null; open: (i: StartItem) => void; onStart: (templateId: string | null) => void;
}) {
  const day = data.days[dayIdx];
  const weekend = [0, 6].includes(new Date(`${day.date}T12:00:00`).getDay());
  const rows = useMemo(() => withGaps(day.items, dayIdx === 0 ? data.nowTime : '00:00', weekend ? 10 : 13).filter(r => !lens || (r.gap ? lens === 'frei' : r.item.lens === lens)), [day, dayIdx, data.nowTime, lens]);
  const now = dayIdx === 0 ? data.nowTime : null;
  return (
    <div className="mt-4">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => setDayIdx(Math.max(0, dayIdx - 1))} disabled={dayIdx === 0} aria-label="Vorheriger Tag"
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition hover:bg-white disabled:opacity-30"><ChevronLeft size={18} /></button>
        <p className="min-w-0 flex-1 text-center text-sm font-semibold">{day.label}{dayIdx > 1 ? '' : ` · ${new Date(`${day.date}T12:00:00`).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short' })}`}</p>
        <button onClick={() => setDayIdx(Math.min(data.days.length - 1, dayIdx + 1))} disabled={dayIdx === data.days.length - 1} aria-label="Nächster Tag"
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition hover:bg-white disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>

      {lens && (
        <div className="mb-3 flex items-center justify-between px-1 text-sm">
          <span className="text-ink-soft">{LENS[lens].label} am {day.label === 'Heute' || day.label === 'Morgen' ? day.label.toLowerCase() : day.label}</span>
          <Link href={LENS[lens].more.href} className="font-semibold text-leaf-dark">{LENS[lens].more.label} →</Link>
        </div>
      )}

      {rows.length === 0 ? (() => {
        // empty filter (e.g. Schule on a Sunday): offer the next day that has something of it
        const next = lens ? data.days.findIndex((x, i) => i > dayIdx && x.items.some(it => it.lens === lens)) : -1;
        return (
          <div className="animate-rise rounded-2xl border border-dashed border-line px-4 py-7 text-center text-sm text-ink-soft">
            <p>{lens ? (lens === 'schule' ? `Keine Schule ${dayIdx === 0 ? 'heute' : 'an diesem Tag'}.` : `Nichts aus „${LENS[lens].label}“ an diesem Tag.`) : 'Noch nichts geplant. Tipp auf + oder sag es CLOQI.'}</p>
            {next > 0 && (
              <button onClick={() => setDayIdx(next)} className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold text-leaf-dark shadow-sm transition hover:shadow-card active:scale-95">
                Nächste: {data.days[next].label} <ChevronRight size={15} />
              </button>
            )}
          </div>
        );
      })() : (
        <ol className="stagger relative space-y-2 before:absolute before:bottom-3 before:left-[47px] before:top-3 before:w-px before:bg-line">
          {rows.map(r => r.gap
            ? <li key={r.key} className="grid grid-cols-[40px_16px_minmax(0,1fr)] items-center">
                <span className="pr-1.5 text-right text-xs font-semibold tabular text-ink-faint">{r.from}</span><span />
                <span className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-ink-faint"><Clock3 size={12} className="mr-1 inline -translate-y-px" />Frei · {dur(r.minutes)}</span>
              </li>
            : <Row key={r.item.key} item={r.item} past={!!now && r.item.end !== '' && r.item.end <= now} open={open} onStart={onStart} />)}
        </ol>
      )}

      {!lens && data.tests[0] && dayIdx === 0 && (
        <p className="mt-4 flex items-center gap-2 px-1 text-sm text-ink-soft"><BookOpen size={15} className="text-leaf-dark" /> Bald: {data.tests[0].title} · {data.tests[0].dueLabel}</p>
      )}
    </div>
  );
}

type RowT = { gap: true; key: string; from: string; minutes: number } | { gap: false; item: StartItem };
/** free stretches of 45+ min after school (13:00, weekends 10:00) until 21:00 – only from "now" on */
function withGaps(items: StartItem[], from: string, startHour: number): RowT[] {
  const out: RowT[] = [];
  let cursor = Math.max(minutes(from), startHour * 60);
  const timed = items.filter(i => !i.allDay && i.status !== 'cancelled');
  for (const i of items) {
    if (!i.allDay && i.status !== 'cancelled' && timed.includes(i)) {
      const s = minutes(i.start);
      if (s - cursor >= 45 && s <= 21 * 60) out.push({ gap: true, key: `gap-${cursor}`, from: `${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`, minutes: s - cursor });
      cursor = Math.max(cursor, minutes(i.end));
    }
    out.push({ gap: false, item: i });
  }
  if (21 * 60 - cursor >= 45) out.push({ gap: true, key: `gap-${cursor}`, from: `${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`, minutes: 21 * 60 - cursor });
  return out;
}

function Row({ item, past, open, onStart }: { item: StartItem; past: boolean; open: (i: StartItem) => void; onStart: (id: string | null) => void }) {
  const m = CATEGORY_META[item.kind === 'deadline' ? 'pruefung' : item.category];
  const cancelled = item.status === 'cancelled';
  const done = item.status === 'done';
  return (
    <li className={`grid grid-cols-[40px_16px_minmax(0,1fr)] items-center transition-opacity ${past && !done ? 'opacity-60' : ''}`}>
      <span className="pr-1.5 text-right text-xs font-semibold tabular text-ink-soft">{item.allDay ? 'Ganzt.' : item.start}</span>
      <span className="relative z-10 h-3 w-3 justify-self-center rounded-full border-2 border-paper shadow" style={{ background: m.color }} />
      <div role="button" tabIndex={0} onClick={() => open(item)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(item); } }}
        className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 transition duration-200 hover:-translate-y-px hover:shadow-card active:scale-[.99]" style={{ background: m.soft }}>
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-semibold ${cancelled || done ? 'line-through decoration-2' : ''}`} style={{ color: m.text }}>{item.title}</p>
          <p className="truncate text-xs text-ink-soft">
            {item.allDay ? 'ganztägig' : `${item.start}–${item.end}`}{item.sub ? ` · ${item.sub}` : ''}{item.location && item.sub !== item.location ? <> · <MapPin size={11} className="inline -translate-y-px" /> {item.location}</> : null}
          </p>
        </div>
        {item.kind === 'study' && <span onClick={e => e.stopPropagation()}><StudyCheck id={item.id} done={done} /></span>}
        {item.category === 'training' && item.kind === 'event' && !past && (
          <button onClick={e => { e.stopPropagation(); onStart(item.templateId); }}
            className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-white transition active:scale-95" style={{ background: m.color }}>
            <Play size={12} fill="currentColor" /> Starten
          </button>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- Woche
function WeekView({ data, lens, pickDay, openTest, openTraining }: {
  data: StartData; lens: Lens | null; pickDay: (date: string) => void; openTest: (t: StartTest) => void; openTraining: (t: StartTraining) => void;
}) {
  const shown = lens ? [lens] : data.lenses;
  const max = Math.max(8, ...data.week.map(w => shown.reduce((s, l) => s + w.hours[l], 0)));
  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
        <ul className="space-y-2.5">
          {data.week.map((w, i) => {
            const total = shown.reduce((s, l) => s + w.hours[l], 0);
            return (
              <li key={w.date}>
                <button onClick={() => pickDay(w.date)} disabled={w.past} className="grid w-full grid-cols-[30px_minmax(0,1fr)_42px] items-center gap-2.5 rounded-lg text-left transition hover:bg-paper/60 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent">
                  <span className={`text-xs font-bold ${w.today ? 'text-leaf-dark' : 'text-ink-soft'}`}>{w.short}</span>
                  <span className="flex h-4 overflow-hidden rounded-md bg-paper">
                    {shown.map(l => w.hours[l] > 0 && (
                      <span key={l} className="h-full origin-left animate-[grow_.6s_cubic-bezier(.2,.8,.2,1)_both]" style={{ width: `${(w.hours[l] / max) * 100}%`, background: LENS[l].color, animationDelay: `${i * 40}ms` }} />
                    ))}
                  </span>
                  <span className="text-right text-xs tabular text-ink-faint">{total ? `${String(total).replace('.', ',')} h` : '–'}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
          {shown.map(l => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: LENS[l].color }} />{LENS[l].label}</span>)}
          <span className="ml-auto text-ink-faint">Tipp auf einen Tag</span>
        </div>
      </div>
      <div className="xl:hidden"><NextLists data={data} lens={lens} openTest={openTest} openTraining={openTraining} /></div>
    </div>
  );
}

function NextLists({ data, lens, openTest, openTraining }: {
  data: StartData; lens: Lens | null; openTest: (t: StartTest) => void; openTraining: (t: StartTraining) => void;
}) {
  const showTests = (!lens || lens === 'lernen') && data.lenses.includes('lernen') && data.tests.length > 0;
  const showTrain = (!lens || lens === 'sport') && data.lenses.includes('sport') && data.trainings.length > 0;
  if (!showTests && !showTrain) return null;
  return (
    <div className="space-y-4">
      {showTests && (
        <section>
          <div className="mb-2 flex items-center justify-between px-1"><h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">Als Nächstes</h2><Link href="/learn" className="text-xs font-semibold text-leaf-dark">Alle →</Link></div>
          <ul className="space-y-2">
            {data.tests.slice(0, 4).map(t => (
              <li key={t.id}>
                <button onClick={() => openTest(t)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left transition duration-200 hover:-translate-y-px hover:shadow-card active:scale-[.99]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-danger-soft text-center text-[11px] font-bold leading-tight text-danger">{new Date(`${t.due}T12:00:00`).toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '')}<br />{t.due.slice(8)}.</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t.title}</span>
                    <span className="mt-1 flex items-center gap-2 text-xs text-ink-soft">
                      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-leaf-soft"><span className="block h-full rounded-full bg-leaf" style={{ width: `${t.blocksTotal ? (t.blocksDone / t.blocksTotal) * 100 : 0}%` }} /></span>
                      {t.blocksTotal ? `${t.blocksDone}/${t.blocksTotal} Lernblöcke` : 'noch keine Lernzeit'}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {showTrain && (
        <section>
          <div className="mb-2 flex items-center justify-between px-1"><h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">Training</h2><Link href="/sport" className="text-xs font-semibold text-leaf-dark">Alle →</Link></div>
          <ul className="space-y-2">
            {data.trainings.slice(0, 3).map(t => (
              <li key={t.id}>
                <button onClick={() => openTraining(t)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left transition duration-200 hover:-translate-y-px hover:shadow-card active:scale-[.99]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#13706A]" style={{ background: CATEGORY_META.training.soft }}><Dumbbell size={18} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t.name}</span><span className="block text-xs text-ink-soft">{t.when ?? `${t.exercises.length} Übungen`}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Sheets
function sheetTitle(s: Sheet): string {
  if (s.type === 'item') return s.item.title;
  if (s.type === 'test') return s.test.title;
  if (s.type === 'training') return s.training.name;
  const titles = { termin: 'Neuer Termin', test: 'Test oder Hausübung', training: 'Training', routine: 'Routine', cycle: 'Periode' } as const;
  return s.form ? titles[s.form] : 'Was möchtest du eintragen?';
}

/** bottom sheet on phones, centred panel on desktop; Esc/backdrop close; body doesn't scroll behind it */
function SheetFrame({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const [leaving, setLeaving] = useState(false);
  const close = () => { setLeaving(true); setTimeout(onClose, 160); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[2px] transition-opacity duration-150 lg:items-center ${leaving ? 'opacity-0' : 'animate-[fadeIn_.18s_ease-out]'}`}
      onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift transition duration-150 lg:rounded-[28px] ${leaving ? 'translate-y-4 opacity-0' : 'animate-[sheetUp_.28s_cubic-bezier(.2,.8,.2,1)]'}`}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line lg:hidden" />
        <div className="mb-3 flex items-start gap-3">
          <h2 className="min-w-0 flex-1 font-display text-xl font-semibold">{title}</h2>
          <button onClick={close} className="grid h-8 w-8 place-items-center rounded-full text-ink-faint transition hover:bg-white" aria-label="Schließen"><X size={18} /></button>
        </div>
        <CloseCtx.Provider value={close}>{children}</CloseCtx.Provider>
      </div>
    </div>
  );
}
const CloseCtx = createContext<() => void>(() => undefined);

function SheetBody({ sheet, data, setSheet }: { sheet: Sheet; data: StartData; setSheet: (s: Sheet | null) => void }) {
  const close = useContext(CloseCtx);
  const router = useRouter();
  if (sheet.type === 'add') return <AddSheet data={data} form={sheet.form} pick={form => setSheet({ type: 'add', form })} done={() => { close(); router.refresh(); }} />;
  if (sheet.type === 'test') return <TestDetail test={sheet.test} />;
  if (sheet.type === 'training') return <TrainingDetail training={sheet.training} />;
  const it = sheet.item;
  const cal = <Link href={`/calendar?view=day&date=${it.date}`} className="btn-outline w-full justify-center">Im Kalender öffnen</Link>;
  if (it.kind === 'school') return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">{it.start}–{it.end}</p>
      <ul className="space-y-1.5">{it.lessons!.map((l, i) => (
        <li key={i} className={`flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm ${l.cancelled ? 'text-ink-faint line-through' : ''}`}>
          <span className="w-12 text-xs font-semibold tabular text-ink-soft">{l.start}</span><span className="flex-1 font-medium">{l.title}</span>{l.room && <span className="text-xs text-ink-faint">{l.room}</span>}
        </li>))}</ul>
      {cal}
    </div>
  );
  const test = it.taskId ? data.tests.find(t => t.id === it.taskId) : undefined;
  if (it.kind === 'study' || it.kind === 'deadline') return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">{it.kind === 'study' ? `${it.start}–${it.end}${test ? ` · für ${test.title}` : ''}` : `Prüfung · ${it.start} Uhr`}</p>
      {test && <TestDetail test={test} embedded />}
      {it.kind === 'study' && <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5 text-sm"><span>Erledigt?</span><StudyCheck id={it.id} done={it.status === 'done'} /></div>}
      {cal}
    </div>
  );
  if (it.category === 'training') {
    const tpl = data.trainings.find(t => t.id === it.templateId);
    return tpl ? <TrainingDetail training={tpl} when={`${it.start}–${it.end}`} /> : (
      <div className="space-y-3"><p className="text-sm text-ink-soft">{it.start}–{it.end}</p><StartButton id={null} label="Leeres Training starten" />{cal}</div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">{it.allDay ? 'ganztägig' : `${it.start}–${it.end}`}{it.location ? ` · ${it.location}` : ''}</p>
      <p className="rounded-xl bg-white px-3 py-2.5 text-sm text-ink-soft">{CATEGORY_META[it.category].label}</p>
      {cal}
    </div>
  );
}

function TestDetail({ test, embedded = false }: { test: StartTest; embedded?: boolean }) {
  return (
    <div className="space-y-3">
      {!embedded && <p className="text-sm text-ink-soft">{test.dueLabel}</p>}
      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">Lernblöcke · {test.blocksDone}/{test.blocksTotal}</p>
        {test.blocks.length ? <ul className="space-y-1.5">{test.blocks.map((b, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm">
            <span className={`grid h-5 w-5 place-items-center rounded-md border-2 ${b.done ? 'border-leaf bg-leaf text-white' : 'border-line'}`}>{b.done ? '✓' : ''}</span>
            <span className="flex-1">{new Date(`${b.date}T12:00:00`).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="text-xs tabular text-ink-faint">{b.start}</span>
          </li>))}</ul> : <p className="text-sm text-ink-soft">Noch keine Lernzeit eingeplant.</p>}
      </div>
      {!embedded && <div className="grid gap-2">
        <Link href={`/ai?q=${encodeURIComponent(`Mach mir einen Übungstest für ${test.title}.`)}`} className="btn-primary w-full justify-center"><Sparkles size={16} /> Übungstest erstellen lassen</Link>
        <Link href="/learn" className="btn-outline w-full justify-center">In Learn öffnen</Link>
      </div>}
      {embedded && <Link href={`/ai?q=${encodeURIComponent(`Hilf mir beim Lernen für ${test.title}.`)}`} className="btn-primary w-full justify-center"><Sparkles size={16} /> Mit CLOQI lernen</Link>}
    </div>
  );
}

function TrainingDetail({ training, when }: { training: StartTraining; when?: string }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">{when ?? training.when ?? 'Trainingsplan'}</p>
      <ul className="space-y-1.5">{training.exercises.map((e, i) => (
        <li key={i} className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm"><span className="font-medium">{e.name}</span><span className="text-xs text-ink-faint">{e.sets}</span></li>))}</ul>
      <p className="rounded-xl bg-leaf-soft px-3 py-2 text-xs text-leaf-dark">CLOQI plant deine Lernzeit um dieses Training herum.</p>
      <StartButton id={training.id} label="Training starten" />
    </div>
  );
}

function StartButton({ id, label }: { id: string | null; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button disabled={pending} onClick={() => start(() => startTraining(id, router))} className="btn-primary w-full justify-center"><Play size={15} fill="currentColor" /> {pending ? 'Startet …' : label}</button>;
}

// ---------------------------------------------------------------- + (everything without AI)
function AddSheet({ data, form, pick, done }: { data: StartData; form?: Extract<Sheet, { type: 'add' }>['form']; pick: (f: Extract<Sheet, { type: 'add' }>['form']) => void; done: () => void }) {
  if (!form) {
    const opts = [
      { id: 'termin' as const, icon: CalendarPlus, label: 'Termin', hint: 'Arzt, Treffen, Kino', tone: CATEGORY_META.freizeit },
      ...(data.lenses.includes('lernen') ? [{ id: 'test' as const, icon: BookOpen, label: 'Test / Hausübung', hint: 'Lernzeit plant CLOQI', tone: CATEGORY_META.pruefung }] : []),
      ...(data.lenses.includes('sport') ? [{ id: 'training' as const, icon: Dumbbell, label: 'Training', hint: 'starten oder nachtragen', tone: CATEGORY_META.training }] : []),
      ...(data.lenses.includes('frei') ? [{ id: 'routine' as const, icon: Repeat, label: 'Routine', hint: 'jede Woche gleich', tone: CATEGORY_META.schule }] : []),
      ...(data.cycle ? [{ id: 'cycle' as const, icon: Flower2, label: 'Periode', hint: 'privat & verschlüsselt', tone: CATEGORY_META.freizeit }] : []),
    ];
    return (
      <div>
        <p className="-mt-1 mb-4 text-sm text-ink-soft">Alles auch ohne KI – oder sag es einfach CLOQI AI.</p>
        <div className="stagger grid grid-cols-2 gap-2.5">
          {opts.map(o => (
            <button key={o.id} onClick={() => pick(o.id)} className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-white p-3.5 text-left transition duration-200 hover:-translate-y-px hover:shadow-card active:scale-[.98]">
              <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: o.tone.soft, color: o.tone.text }}><o.icon size={18} /></span>
              <span><span className="block text-sm font-semibold">{o.label}</span><span className="block text-xs text-ink-soft">{o.hint}</span></span>
            </button>
          ))}
          {/* an odd number would leave one tile alone – the last one is then "just tell CLOQI" */}
          {opts.length % 2 === 1 && (
            <Link href="/ai" className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-leaf/40 bg-leaf-soft/40 p-3.5 text-left transition duration-200 hover:-translate-y-px hover:shadow-card active:scale-[.98]">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-leaf-soft text-leaf-dark"><Sparkles size={18} /></span>
              <span><span className="block text-sm font-semibold">CLOQI fragen</span><span className="block text-xs text-ink-soft">einfach sagen, was ansteht</span></span>
            </Link>
          )}
        </div>
      </div>
    );
  }
  const back = <button type="button" onClick={() => pick(undefined)} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-ink-soft hover:text-ink"><ChevronLeft size={16} /> Zurück</button>;
  const day = data.today;
  if (form === 'termin') return <QuickForm action={createEventAction} submit="Eintragen" done={done} back={back}>
    <Field label="Was?"><input name="title" required maxLength={120} className="input" placeholder="z. B. Zahnarzt" autoFocus /></Field>
    <Field label="Tag"><input name="date" type="date" defaultValue={day} className="input" required /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="Beginn"><input name="start" type="time" defaultValue="16:00" className="input" required /></Field><Field label="Ende"><input name="end" type="time" defaultValue="17:00" className="input" required /></Field></div>
    <Field label="Kategorie"><select name="category" defaultValue="privat" className="input">{(['privat', 'freizeit', 'schule', 'training', 'arbeit', 'lernen'] as const).map(c => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}</select></Field>
  </QuickForm>;
  if (form === 'test') return <QuickForm action={quickTaskAction} submit="Eintragen & Lernzeit planen" done={done} back={back}>
    <div className="grid grid-cols-2 gap-3"><Field label="Fach"><input name="subject" required maxLength={60} className="input" placeholder="z. B. Mathe" autoFocus /></Field>
      <Field label="Art"><select name="kind" defaultValue="test" className="input">{Object.entries(TASK_KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
    <div className="grid grid-cols-2 gap-3"><Field label="Datum"><input name="date" type="date" min={day} defaultValue={day} className="input" required /></Field>
      <Field label="Schwierigkeit"><select name="difficulty" defaultValue="2" className="input"><option value="1">Leicht</option><option value="2">Mittel</option><option value="3">Schwer</option></select></Field></div>
  </QuickForm>;
  if (form === 'training') return (
    <div className="space-y-2">
      {back}
      {data.trainings.map(t => <StartButton key={t.id} id={t.id} label={`${t.name} starten`} />)}
      <StartButton id={null} label="Leeres Training starten" />
      <Link href="/sport" className="btn-outline w-full justify-center">Erledigtes Training nachtragen</Link>
    </div>
  );
  if (form === 'routine') return <QuickForm action={addRoutineAction} submit="Routine speichern" done={done} back={back}>
    <Field label="Was?"><input name="title" required maxLength={80} className="input" placeholder="z. B. Musikschule" autoFocus /></Field>
    <fieldset><legend className="label">An welchen Tagen?</legend><div className="flex gap-1.5">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d, i) => (
      <label key={d} className="flex-1"><input type="checkbox" name="weekday" value={i + 1} className="peer sr-only" />
        <span className="block cursor-pointer rounded-xl border border-line bg-white py-2 text-center text-xs font-semibold text-ink-soft transition peer-checked:border-leaf-dark peer-checked:bg-leaf-dark peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-leaf">{d}</span></label>))}</div></fieldset>
    <div className="grid grid-cols-2 gap-3"><Field label="Beginn"><input name="start" type="time" defaultValue="17:00" className="input" required /></Field><Field label="Ende"><input name="end" type="time" defaultValue="18:00" className="input" required /></Field></div>
    <Field label="Kategorie"><select name="category" defaultValue="freizeit" className="input">{(['freizeit', 'training', 'arbeit', 'privat'] as const).map(c => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}</select></Field>
  </QuickForm>;
  return <QuickForm action={logCycle} submit="Periode hat begonnen" done={done} back={back}>
    <input type="hidden" name="type" value="period_start" />
    <Field label="Seit"><input name="date" type="date" max={day} defaultValue={day} className="input" required /></Field>
    <p className="text-xs text-ink-faint">Privat und verschlüsselt – nur in CLOQI sichtbar.</p>
  </QuickForm>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}

function QuickForm({ action, submit, done, back, children }: {
  action: (prev: ActionResultLike | null, form: FormData) => Promise<ActionResultLike>; submit: string; done: () => void; back: React.ReactNode; children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(action, null);
  useEffect(() => { if (state?.ok) { toast(state.message ?? 'Eingetragen.'); done(); } }, [state, done]);
  return (
    <form action={run} className="animate-rise space-y-3">
      {back}
      {children}
      {state && !state.ok && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full justify-center">{pending ? 'Speichert …' : submit}</button>
    </form>
  );
}

