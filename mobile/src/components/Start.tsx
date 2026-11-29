import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { api, errorText, type Lens, type StartData, type StartItem, type StartTest, type StartTraining } from '@/api';
import { useAuth } from '@/auth';
import { addDays, formatLong } from '@/dates';
import { onSynced, syncSoon } from '@/sync';
import { Mascot } from '@/components/Mascot';
import { Bone, Card, ErrorBox, T } from '@/components/ui';
import { categoryColor, categorySoft, colors, font, radius, shadow } from '@/theme';

/**
 * Start – the same idea as the website: one day with everything on it; Schule/Lernen/Sport/Freizeit are filters,
 * not separate apps. Woche shows how full each of the next 7 days is. Everything can be entered without AI (+).
 */
const LENS: Record<Lens, { label: string; color: string }> = {
  schule: { label: 'Schule', color: categoryColor.schule }, lernen: { label: 'Lernen', color: categoryColor.lernen },
  sport: { label: 'Sport', color: categoryColor.training }, frei: { label: 'Freizeit', color: categoryColor.freizeit },
};
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const tint = (i: StartItem) => (i.kind === 'deadline' ? 'pruefung' : i.category);

type Sheet = { type: 'item'; item: StartItem } | { type: 'test'; test: StartTest } | { type: 'training'; training: StartTraining } | { type: 'add'; form?: 'test' | 'cycle' };

export function StartView({ mode }: { mode: 'tag' | 'woche' }) {
  const router = useRouter();
  const [data, setData] = useState<StartData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lens, setLens] = useState<Lens | null>(null);
  const [dayIdx, setDayIdx] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const reload = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try { setData(await api<StartData>('/start')); setError(null); } catch (e) { setError(errorText(e)); } finally { setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { void reload(); void syncSoon(); }, [reload]));
  useEffect(() => onSynced(() => { void reload(); }), [reload]);

  // + follows the filter: Lernen → test form directly
  const openAdd = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSheet({ type: 'add', form: lens === 'lernen' ? 'test' : undefined }); };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} tintColor={colors.leaf} />}>
        <ErrorBox text={error} />
        {!data && !error ? <StartBones /> : data && (
          <>
            <Note data={data} mode={mode} dayIdx={dayIdx} />
            {!!data.hiddenCalendars?.length && (
              // a hidden calendar (e.g. WebUntis switched off on the desktop) would silently empty the day – one tap to undo
              <View style={st.hidden}>
                <T style={{ flex: 1, fontSize: 13 }}><T style={{ fontFamily: font.semibold, fontSize: 13 }}>{data.hiddenCalendars.map(c => c.name).join(', ')}</T> {data.hiddenCalendars.length === 1 ? 'ist' : 'sind'} ausgeblendet.</T>
                <Pressable onPress={async () => {
                  void Haptics.selectionAsync();
                  try { for (const c of data.hiddenCalendars ?? []) await api('/calendars', { method: 'PATCH', body: { id: c.id, visible: true } }); await reload(); } catch (e) { setError(errorText(e)); }
                }} style={({ pressed }) => [st.chip, pressed && st.pressed]} accessibilityRole="button">
                  <T style={[st.chipText, { color: colors.leafDark }]}>Einblenden</T>
                </Pressable>
              </View>
            )}
            {data.firstChat && (
              <Pressable onPress={() => router.push('/ai')} style={({ pressed }) => [st.first, pressed && st.pressed]} accessibilityRole="button">
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.leafDark} />
                <View style={{ flex: 1 }}><T style={{ fontFamily: font.semibold }}>Schreib CLOQI deine erste Nachricht</T><T variant="small">Oder trag mit + selbst ein – alles geht auch ohne KI.</T></View>
                <Ionicons name="chevron-forward" size={18} color={colors.leafDark} />
              </Pressable>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
              <Chip on={lens === null} onPress={() => setLens(null)} label="Alles" />
              {data.lenses.map(l => <Chip key={l} on={lens === l} dot={LENS[l].color} onPress={() => setLens(lens === l ? null : l)} label={LENS[l].label} />)}
            </ScrollView>
            {mode === 'tag'
              ? <DayList key={`${dayIdx}-${lens}`} data={data} dayIdx={dayIdx} setDayIdx={setDayIdx} lens={lens} open={item => setSheet({ type: 'item', item })} />
              : <WeekList key={`w-${lens}`} data={data} lens={lens} pickDay={date => { const i = data.days.findIndex(d => d.date === date); if (i >= 0) setDayIdx(i); }}
                  openTest={test => setSheet({ type: 'test', test })} openTraining={training => setSheet({ type: 'training', training })} />}
          </>
        )}
      </ScrollView>
      <Pressable onPress={openAdd} style={({ pressed }) => [st.fab, pressed && { transform: [{ scale: 0.92 }] }]} accessibilityRole="button" accessibilityLabel="Eintragen">
        <Ionicons name="add" size={30} color={colors.white} />
      </Pressable>
      {data && <SheetModal sheet={sheet} close={() => setSheet(null)} data={data} setSheet={setSheet} reload={() => reload()} />}
    </View>
  );
}

function StartBones() {
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Bone w={36} h={36} r={18} /><View style={{ flex: 1, gap: 6 }}><Bone w="40%" h={10} /><Bone w="85%" h={13} /></View></Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>{[60, 72, 72, 60].map((w, i) => <Bone key={i} w={w} h={32} r={16} />)}</View>
      {[0, 1, 2, 3].map(i => <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Bone w={38} h={12} /><Bone w="78%" h={54} r={16} /></View>)}
    </View>
  );
}

function Note({ data, mode, dayIdx }: { data: StartData; mode: 'tag' | 'woche'; dayIdx: number }) {
  const { user } = useAuth();
  const day = data.days[dayIdx];
  const text = mode === 'woche' ? data.weekNote : dayIdx === 0 ? data.note : noteFor(day.items);
  return (
    <View>
      <T variant="eyebrow">{formatLong(data.days[0].date)}</T>
      <T variant="h1" style={{ marginBottom: 10 }}>Hey{data.name ? `, ${data.name}` : ''}!</T>
      <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12 }}>
        <Mascot name={user?.mascot} variant="head" size={34} />
        <View style={{ flex: 1 }}>
          <T style={st.noteLabel}>CLOQI · {mode === 'woche' ? 'Nächste 7 Tage' : day.label}</T>
          <T style={{ fontSize: 14 }}>{text}</T>
        </View>
      </Card>
    </View>
  );
}

function noteFor(items: StartItem[]): string {
  if (!items.length) return 'Noch nichts geplant – ein freier Tag.';
  const study = items.filter(i => i.kind === 'study').length;
  const parts = [items.some(i => i.kind === 'school') ? 'Schule' : '', study ? `${study} ${study === 1 ? 'Lernblock' : 'Lernblöcke'}` : '', items.some(i => i.category === 'training') ? 'Training' : '', items.some(i => i.kind === 'deadline') ? 'ein Test' : ''].filter(Boolean);
  return parts.length ? `${parts.join(', ').replace(/, ([^,]*)$/, ' und $1')}.` : `${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}.`;
}

function Chip({ on, dot, label, onPress }: { on: boolean; dot?: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { void Haptics.selectionAsync(); onPress(); }} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={({ pressed }) => [st.chip, on && st.chipOn, pressed && st.pressed]}>
      {dot && <View style={[st.dot, { backgroundColor: dot }]} />}
      <T style={[st.chipText, on && { color: colors.paper }]}>{label}</T>
    </Pressable>
  );
}

/** fades and lifts in, a little later per row – calm, not bouncy */
function Rise({ i, children }: { i: number; children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 280, delay: Math.min(i, 6) * 30, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [v, i]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>{children}</Animated.View>;
}

// ---------------------------------------------------------------- Tag
function DayList({ data, dayIdx, setDayIdx, lens, open }: { data: StartData; dayIdx: number; setDayIdx: (i: number) => void; lens: Lens | null; open: (i: StartItem) => void }) {
  const day = data.days[dayIdx];
  const weekend = [0, 6].includes(new Date(`${day.date}T12:00:00`).getDay());
  const rows = useMemo(() => withGaps(day.items, dayIdx === 0 ? data.nowTime : '00:00', weekend ? 10 : 13)
    .filter(r => !lens || (r.gap ? lens === 'frei' : r.item.lens === lens)), [day, dayIdx, data.nowTime, lens, weekend]);
  return (
    <View style={{ gap: 8 }}>
      <View style={st.dayNav}>
        <Pressable onPress={() => setDayIdx(Math.max(0, dayIdx - 1))} disabled={dayIdx === 0} hitSlop={10} accessibilityLabel="Vorheriger Tag" style={{ opacity: dayIdx === 0 ? 0.3 : 1 }}><Ionicons name="chevron-back" size={20} color={colors.inkSoft} /></Pressable>
        <T style={{ fontFamily: font.semibold, fontSize: 14 }}>{day.label}{dayIdx > 1 ? '' : ` · ${formatLong(day.date).split(',')[0]}`}</T>
        <Pressable onPress={() => setDayIdx(Math.min(data.days.length - 1, dayIdx + 1))} disabled={dayIdx === data.days.length - 1} hitSlop={10} accessibilityLabel="Nächster Tag"><Ionicons name="chevron-forward" size={20} color={colors.inkSoft} /></Pressable>
      </View>
      {rows.length === 0
        ? <View style={[st.empty, { alignItems: 'center', gap: 10 }]}>
            <T variant="muted" style={{ textAlign: 'center' }}>{lens ? (lens === 'schule' ? `Keine Schule ${dayIdx === 0 ? 'heute' : 'an diesem Tag'}.` : `Nichts aus „${LENS[lens].label}“ an diesem Tag.`) : 'Noch nichts geplant. Tipp auf + oder sag es CLOQI.'}</T>
            {/* empty filter (e.g. Schule on a Sunday): jump to the next day that has something of it */}
            {(() => {
              const next = lens ? data.days.findIndex((x, i) => i > dayIdx && x.items.some(it => it.lens === lens)) : -1;
              return next > 0 ? (
                <Pressable onPress={() => { void Haptics.selectionAsync(); setDayIdx(next); }} style={({ pressed }) => [st.chip, pressed && st.pressed]} accessibilityRole="button">
                  <T style={[st.chipText, { color: colors.leafDark }]}>Nächste: {data.days[next].label}</T><Ionicons name="chevron-forward" size={14} color={colors.leafDark} />
                </Pressable>
              ) : null;
            })()}
          </View>
        : rows.map((r, i) => (
          <Rise key={r.gap ? r.key : r.item.key} i={i}>
            {r.gap
              ? <View style={st.row}><T style={[st.time, { color: colors.inkFaint }]}>{r.from}</T><View style={st.gap}><Ionicons name="time-outline" size={12} color={colors.inkFaint} /><T variant="small">Frei · {dur(r.minutes)}</T></View></View>
              : <Row item={r.item} past={dayIdx === 0 && !!r.item.end && r.item.end <= data.nowTime} open={open} />}
          </Rise>
        ))}
      {!lens && dayIdx === 0 && data.tests[0] && <T variant="muted" style={{ marginTop: 4 }}>Bald: {data.tests[0].title} · {data.tests[0].dueLabel}</T>}
    </View>
  );
}

type RowT = { gap: true; key: string; from: string; minutes: number } | { gap: false; item: StartItem };
function withGaps(items: StartItem[], from: string, startHour: number): RowT[] {
  const out: RowT[] = [];
  let cursor = Math.max(minutes(from), startHour * 60);
  for (const i of items) {
    if (!i.allDay && i.status !== 'cancelled') {
      const s = minutes(i.start);
      if (s - cursor >= 45 && s <= 21 * 60) out.push({ gap: true, key: `gap-${cursor}`, from: hm(cursor), minutes: s - cursor });
      cursor = Math.max(cursor, minutes(i.end));
    }
    out.push({ gap: false, item: i });
  }
  if (21 * 60 - cursor >= 45) out.push({ gap: true, key: `gap-${cursor}`, from: hm(cursor), minutes: 21 * 60 - cursor });
  return out;
}

function Row({ item, past, open }: { item: StartItem; past: boolean; open: (i: StartItem) => void }) {
  const c = tint(item);
  const done = item.status === 'done', cancelled = item.status === 'cancelled';
  return (
    <View style={[st.row, past && !done && { opacity: 0.6 }]}>
      <T style={st.time}>{item.allDay ? 'Ganzt.' : item.start}</T>
      <Pressable onPress={() => open(item)} accessibilityRole="button" accessibilityLabel={item.title}
        style={({ pressed }) => [st.item, { backgroundColor: categorySoft[c] ?? colors.leafSoft, borderLeftColor: categoryColor[c] ?? colors.leaf }, pressed && st.pressed]}>
        <View style={{ flex: 1 }}>
          <T numberOfLines={1} style={[st.itemTitle, (done || cancelled) && { textDecorationLine: 'line-through', opacity: 0.7 }]}>{item.title}</T>
          <T variant="small" numberOfLines={1}>{item.allDay ? 'ganztägig' : `${item.start}–${item.end}`}{item.sub ? ` · ${item.sub}` : ''}</T>
        </View>
        {item.kind === 'study' && <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={categoryColor.lernen} />}
        {item.category === 'training' && <Ionicons name="barbell-outline" size={18} color={categoryColor.training} />}
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- Woche
function WeekList({ data, lens, pickDay, openTest, openTraining }: { data: StartData; lens: Lens | null; pickDay: (d: string) => void; openTest: (t: StartTest) => void; openTraining: (t: StartTraining) => void }) {
  const shown = lens ? [lens] : data.lenses;
  const max = Math.max(8, ...data.week.map(w => shown.reduce((s, l) => s + w.hours[l], 0)));
  return (
    <View style={{ gap: 14 }}>
      <Card style={{ gap: 10 }}>
        {data.week.map((w, i) => {
          const total = shown.reduce((s, l) => s + w.hours[l], 0);
          return (
            <Pressable key={w.date} onPress={() => pickDay(w.date)} style={st.wrow} accessibilityRole="button" accessibilityLabel={`${w.long}: ${total} Stunden`}>
              <T style={[st.wday, w.today && { color: colors.leafDark }]}>{w.short}</T>
              <View style={st.bar}>{shown.map(l => w.hours[l] > 0 && <GrowBar key={l} i={i} width={(w.hours[l] / max) * 100} color={LENS[l].color} />)}</View>
              <T variant="small" style={{ width: 40, textAlign: 'right' }}>{total ? `${String(total).replace('.', ',')} h` : '–'}</T>
            </Pressable>
          );
        })}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {shown.map(l => <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={[st.dot, { backgroundColor: LENS[l].color, borderRadius: 3 }]} /><T variant="small">{LENS[l].label}</T></View>)}
        </View>
      </Card>
      {(!lens || lens === 'lernen') && data.tests.length > 0 && (
        <View style={{ gap: 8 }}>
          <T variant="eyebrow">Als Nächstes</T>
          {data.tests.slice(0, 4).map(t => (
            <Pressable key={t.id} onPress={() => openTest(t)} style={({ pressed }) => [st.li, pressed && st.pressed]}>
              <View style={[st.badge, { backgroundColor: colors.dangerSoft }]}><T style={{ color: colors.danger, fontFamily: font.bold, fontSize: 12 }}>{t.due.slice(8)}.{t.due.slice(5, 7)}.</T></View>
              <View style={{ flex: 1 }}><T style={{ fontFamily: font.semibold }}>{t.title}</T><T variant="small">{t.blocksTotal ? `${t.blocksDone}/${t.blocksTotal} Lernblöcke` : 'noch keine Lernzeit'} · {t.dueLabel}</T></View>
            </Pressable>
          ))}
        </View>
      )}
      {(!lens || lens === 'sport') && data.trainings.length > 0 && (
        <View style={{ gap: 8 }}>
          <T variant="eyebrow">Training</T>
          {data.trainings.slice(0, 3).map(t => (
            <Pressable key={t.id} onPress={() => openTraining(t)} style={({ pressed }) => [st.li, pressed && st.pressed]}>
              <View style={[st.badge, { backgroundColor: categorySoft.training }]}><Ionicons name="barbell-outline" size={18} color={categoryColor.training} /></View>
              <View style={{ flex: 1 }}><T style={{ fontFamily: font.semibold }}>{t.name}</T><T variant="small">{t.when ?? `${t.exercises.length} Übungen`}</T></View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function GrowBar({ width, color, i }: { width: number; color: string; i: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 520, delay: i * 40, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [v, i]);
  return <Animated.View style={{ height: '100%', backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${width}%`] }) }} />;
}

// ---------------------------------------------------------------- sheets
function SheetModal({ sheet, close, data, setSheet, reload }: { sheet: Sheet | null; close: () => void; data: StartData; setSheet: (s: Sheet) => void; reload: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const title = !sheet ? '' : sheet.type === 'item' ? sheet.item.title : sheet.type === 'test' ? sheet.test.title : sheet.type === 'training' ? sheet.training.name
    : sheet.form === 'test' ? 'Test oder Hausübung' : sheet.form === 'cycle' ? 'Periode' : 'Was möchtest du eintragen?';
  const go = (path: string, params?: Record<string, string>) => { close(); router.push({ pathname: path as never, params }); };
  return (
    <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={st.backdrop} onPress={close} accessibilityLabel="Schließen" />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={st.grab} />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <T variant="h2" style={{ flex: 1 }} numberOfLines={2}>{title}</T>
          <Pressable onPress={close} hitSlop={10} accessibilityLabel="Schließen"><Ionicons name="close" size={22} color={colors.inkFaint} /></Pressable>
        </View>
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
          {sheet?.type === 'add' && !sheet.form && (
            <View style={{ gap: 10 }}>
              <T variant="muted">Alles auch ohne KI – oder sag es einfach CLOQI AI.</T>
              <View style={st.grid}>
                <AddOpt icon="calendar-outline" c="freizeit" label="Termin" hint="Arzt, Treffen, Kino" onPress={() => go('/neuer-termin')} />
                {data.lenses.includes('lernen') && <AddOpt icon="book-outline" c="pruefung" label="Test / Hausübung" hint="Lernzeit plant CLOQI" onPress={() => setSheet({ type: 'add', form: 'test' })} />}
                {data.lenses.includes('sport') && <AddOpt icon="barbell-outline" c="training" label="Training" hint="fix einplanen" onPress={() => go('/neuer-termin', { cat: 'training' })} />}
                {data.lenses.includes('frei') && <AddOpt icon="repeat-outline" c="schule" label="Routine" hint="jede Woche gleich" onPress={() => go('/neuer-termin', { routine: '1' })} />}
                {data.cycle && <AddOpt icon="flower-outline" c="freizeit" label="Periode" hint="privat & verschlüsselt" onPress={() => setSheet({ type: 'add', form: 'cycle' })} />}
                {/* an odd number would leave one tile alone – the last one is then "just tell CLOQI" */}
                {(1 + [data.lenses.includes('lernen'), data.lenses.includes('sport'), data.lenses.includes('frei'), data.cycle].filter(Boolean).length) % 2 === 1 &&
                  <AddOpt icon="sparkles-outline" c="lernen" label="CLOQI fragen" hint="einfach sagen, was ansteht" onPress={() => go('/ai')} />}
              </View>
            </View>
          )}
          {sheet?.type === 'add' && sheet.form === 'test' && <TestForm today={data.today} done={() => { close(); reload(); }} />}
          {sheet?.type === 'add' && sheet.form === 'cycle' && <CycleForm done={() => { close(); reload(); }} />}
          {sheet?.type === 'test' && <TestInfo test={sheet.test} openAi={q => go('/ai', { q })} />}
          {sheet?.type === 'training' && <TrainingInfo training={sheet.training} />}
          {sheet?.type === 'item' && <ItemInfo item={sheet.item} data={data} openAi={q => go('/ai', { q })} reload={reload} />}
        </ScrollView>
      </View>
    </Modal>
  );
}

function AddOpt({ icon, c, label, hint, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; c: string; label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.opt, pressed && st.pressed]} accessibilityRole="button">
      <View style={[st.badge, { backgroundColor: categorySoft[c] }]}><Ionicons name={icon} size={18} color={categoryColor[c]} /></View>
      <T style={{ fontFamily: font.semibold }}>{label}</T><T variant="small">{hint}</T>
    </Pressable>
  );
}

function TestInfo({ test, openAi }: { test: StartTest; openAi: (q: string) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <T variant="muted">{test.dueLabel}</T>
      <T variant="eyebrow">Lernblöcke · {test.blocksDone}/{test.blocksTotal}</T>
      {test.blocks.length ? test.blocks.map((b, i) => (
        <View key={i} style={st.pill}><Ionicons name={b.done ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={categoryColor.lernen} /><T style={{ flex: 1 }}>{formatLong(b.date).split(',')[0]}, {formatLong(b.date).split(',')[1]?.trim()}</T><T variant="small">{b.start}</T></View>
      )) : <T variant="muted">Noch keine Lernzeit eingeplant.</T>}
      <Pressable onPress={() => openAi(`Mach mir einen Übungstest für ${test.title}.`)} style={({ pressed }) => [st.btn, pressed && st.pressed]}><T style={st.btnText}>Übungstest erstellen lassen</T></Pressable>
    </View>
  );
}

function TrainingInfo({ training, when }: { training: StartTraining; when?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <T variant="muted">{when ?? training.when ?? 'Trainingsplan'}</T>
      {training.exercises.map((e, i) => <View key={i} style={st.pill}><T style={{ flex: 1, fontFamily: font.medium }}>{e.name}</T><T variant="small">{e.sets}</T></View>)}
      <View style={[st.pill, { backgroundColor: colors.leafSoft, borderColor: colors.leafSoft }]}><T style={{ color: colors.leafDark, fontSize: 13 }}>CLOQI plant deine Lernzeit um dieses Training herum.</T></View>
    </View>
  );
}

function ItemInfo({ item, data, openAi, reload }: { item: StartItem; data: StartData; openAi: (q: string) => void; reload: () => void }) {
  const [done, setDone] = useState(item.status === 'done');
  const test = item.taskId ? data.tests.find(t => t.id === item.taskId) : undefined;
  if (item.kind === 'school') return (
    <View style={{ gap: 6 }}>
      <T variant="muted">{item.start}–{item.end}</T>
      {item.lessons?.map((l, i) => <View key={i} style={st.pill}><T variant="small" style={{ width: 44 }}>{l.start}</T><T style={[{ flex: 1, fontFamily: font.medium }, l.cancelled && { textDecorationLine: 'line-through', color: colors.inkFaint }]}>{l.title}</T>{l.room && <T variant="small">{l.room}</T>}</View>)}
    </View>
  );
  if (item.kind === 'study') return (
    <View style={{ gap: 8 }}>
      <T variant="muted">{item.start}–{item.end}{test ? ` · für ${test.title}` : ''}</T>
      <Pressable onPress={async () => {
        const next = !done; setDone(next); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        try { await api(`/items/study/${item.id}`, { method: 'PATCH', body: { done: next } }); reload(); } catch { setDone(!next); }
      }} style={({ pressed }) => [st.pill, pressed && st.pressed]} accessibilityRole="checkbox" accessibilityState={{ checked: done }}>
        <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={categoryColor.lernen} /><T style={{ flex: 1 }}>{done ? 'Erledigt' : 'Als erledigt markieren'}</T>
      </Pressable>
      {test && <Pressable onPress={() => openAi(`Hilf mir beim Lernen für ${test.title}.`)} style={({ pressed }) => [st.btn, pressed && st.pressed]}><T style={st.btnText}>Mit CLOQI lernen</T></Pressable>}
    </View>
  );
  if (item.kind === 'deadline' && test) return <TestInfo test={test} openAi={openAi} />;
  if (item.category === 'training') {
    const tpl = data.trainings.find(t => t.id === item.templateId);
    if (tpl) return <TrainingInfo training={tpl} when={`${item.start}–${item.end}`} />;
  }
  return <View style={{ gap: 6 }}><T variant="muted">{item.allDay ? 'ganztägig' : `${item.start}–${item.end}`}{item.location ? ` · ${item.location}` : ''}</T></View>;
}

const KINDS = [['test', 'Test'], ['schularbeit', 'Schularbeit'], ['hausuebung', 'Hausübung'], ['referat', 'Referat']] as const;
function TestForm({ today, done }: { today: string; done: () => void }) {
  const [subject, setSubject] = useState('');
  const [kind, setKind] = useState<string>('test');
  const [day, setDay] = useState(addDays(today, 7));
  const [difficulty, setDifficulty] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i + 1));
  const save = async () => {
    setBusy(true); setError(null);
    try { await api('/tasks', { method: 'POST', body: { subject, kind, date: day, difficulty } }); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); done(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <TextInput value={subject} onChangeText={setSubject} placeholder="Fach, z. B. Mathe" placeholderTextColor={colors.inkFaint} style={st.input} autoFocus accessibilityLabel="Fach" />
      <View style={st.wrap}>{KINDS.map(([k, l]) => <Chip key={k} on={kind === k} onPress={() => setKind(k)} label={l} />)}</View>
      <T variant="label">Wann?</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {days.map(d => <Chip key={d} on={day === d} onPress={() => setDay(d)} label={formatLong(d).split(',').slice(0, 2).join(',').replace(/^(\w{2})\w*/, '$1')} />)}
      </ScrollView>
      <T variant="label">Schwierigkeit</T>
      <View style={st.wrap}>{[[1, 'Leicht'], [2, 'Mittel'], [3, 'Schwer']].map(([v, l]) => <Chip key={v} on={difficulty === v} onPress={() => setDifficulty(v as number)} label={l as string} />)}</View>
      <ErrorBox text={error} />
      <Pressable onPress={save} disabled={busy || !subject.trim()} style={({ pressed }) => [st.btn, (busy || !subject.trim()) && { opacity: 0.5 }, pressed && st.pressed]}>
        <T style={st.btnText}>{busy ? 'Speichert …' : 'Eintragen & Lernzeit planen'}</T>
      </Pressable>
    </View>
  );
}

function CycleForm({ done }: { done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <T variant="muted">Privat und verschlüsselt – nur in CLOQI sichtbar.</T>
      <ErrorBox text={error} />
      <Pressable disabled={busy} onPress={async () => {
        setBusy(true);
        try { await api('/cycle', { method: 'POST', body: {} }); done(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
      }} style={({ pressed }) => [st.btn, pressed && st.pressed]}><T style={st.btnText}>{busy ? 'Speichert …' : 'Periode hat heute begonnen'}</T></Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  scroll: { padding: 16, gap: 14, paddingBottom: 140 },
  hidden: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10 },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.92 },
  noteLabel: { fontSize: 10, fontFamily: font.bold, letterSpacing: 1.2, color: colors.leafDark, textTransform: 'uppercase' },
  first: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: '#7CC51B55', backgroundColor: colors.white },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.full, paddingHorizontal: 13, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontFamily: font.semibold, fontSize: 13, color: colors.inkSoft },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingVertical: 2 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, borderRadius: radius.lg, paddingVertical: 28, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { width: 44, textAlign: 'right', fontSize: 12, fontFamily: font.semibold, color: colors.inkSoft },
  gap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, borderLeftWidth: 4, paddingHorizontal: 12, paddingVertical: 10 },
  itemTitle: { fontFamily: font.semibold, fontSize: 14 },
  wrow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wday: { width: 26, fontFamily: font.bold, fontSize: 12, color: colors.inkSoft },
  bar: { flex: 1, height: 16, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.paper, flexDirection: 'row' },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 12 },
  badge: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.leafDark, alignItems: 'center', justifyContent: 'center', ...shadow, shadowOpacity: 0.25 },
  backdrop: { flex: 1, backgroundColor: 'rgba(25,26,23,0.35)' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 18 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  opt: { width: '48%', gap: 6, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 12 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  btn: { backgroundColor: colors.leafDark, borderRadius: radius.md, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  btnText: { color: colors.white, fontFamily: font.bold, fontSize: 15 },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.regular, fontSize: 16, color: colors.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
