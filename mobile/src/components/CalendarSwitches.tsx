import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api, errorText } from '@/api';
import { Card, ErrorBox, T } from '@/components/ui';
import { colors, font } from '@/theme';

type Cal = { id: string; name: string; color: string; kind: string; visible: boolean };

/** "Kalender anzeigen" – the same switches as the website's calendar list, so nothing stays hidden on the phone. */
export function CalendarSwitches() {
  const [list, setList] = useState<Cal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    api<{ calendars: Cal[] }>('/calendars').then(r => { setList(r.calendars); setError(null); }).catch(e => setError(errorText(e)));
  }, []));
  const toggle = async (c: Cal, visible: boolean) => {
    void Haptics.selectionAsync();
    setList(l => l?.map(x => (x.id === c.id ? { ...x, visible } : x)) ?? null);
    try { await api('/calendars', { method: 'PATCH', body: { id: c.id, visible } }); } // Start reloads when it comes back into view
    catch (e) { setError(errorText(e)); setList(l => l?.map(x => (x.id === c.id ? { ...x, visible: !visible } : x)) ?? null); }
  };
  if (!list?.length && !error) return null;
  return (
    <Card style={{ gap: 10 }}>
      <T variant="h2">Kalender anzeigen</T>
      <ErrorBox text={error} />
      {list?.map(c => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.color }} />
          <T style={{ flex: 1, fontFamily: font.medium }}>{c.name}</T>
          <Switch value={c.visible} onValueChange={v => void toggle(c, v)} trackColor={{ true: colors.leaf, false: colors.line }} thumbColor={colors.white} {...{ activeThumbColor: colors.white }} accessibilityLabel={`${c.name} anzeigen`} />
        </View>
      ))}
    </Card>
  );
}
