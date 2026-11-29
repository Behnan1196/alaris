import {
  DOMAINS,
  activeWeeks,
  localDate,
  programDay,
  programOn,
  tasksForDay,
  type DomainKey,
  type ProgramRepeat,
  type TaskTypeKey,
} from '@alaris/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Message } from '@/components/form';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

type ProgramRow = {
  name: string;
  weeks: number;
  start_date: string | null;
  repeat: string;
  status: string;
  domain_key: string;
  program_tasks: { id: string; week_no: number; day_of_week: number; task_type_key: string; title: string; sort_order: number }[];
};

type DayTask = { id: string; domainKey: string; programName: string; type: string; title: string };

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** Ajanda: tarihe göre program görevleri (geçmiş, bugün, gelecek). */
export default function AjandaScreen() {
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const theme = useTheme();
  const today = localDate();
  const [selected, setSelected] = useState(today);
  const [programs, setPrograms] = useState<ProgramRow[] | null>(null);
  const [statuses, setStatuses] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const from = localDate(mondayOf(new Date(selected + 'T00:00:00')));
  const to = localDate(addDays(mondayOf(new Date(selected + 'T00:00:00')), 6));
  const monday = mondayOf(new Date(selected + 'T00:00:00'));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const load = useCallback(async () => {
    const uid = session?.user.id;
    if (!uid) return;
    const [coachings, instances] = await Promise.all([
      supabase
        .from('coachings')
        .select('id, programs(name, weeks, start_date, repeat, status, domain_key, program_tasks(id, week_no, day_of_week, task_type_key, title, sort_order))')
        .eq('client_id', uid)
        .neq('status', 'ended'),
      supabase.from('task_instances').select('program_task_id, date, status').eq('client_id', uid).gte('date', from).lte('date', to),
    ]);
    if (coachings.error) return setError(coachings.error.message);
    setError(null);
    setPrograms(coachings.data.flatMap((c) => c.programs as ProgramRow[]).filter((p) => p.status === 'active' && p.start_date));
    setStatuses(new Map((instances.data ?? []).map((i) => [`${i.program_task_id}|${i.date}`, i.status])));
  }, [session?.user.id, from, to, setError, setPrograms, setStatuses]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const tasksOn = useCallback(
    (d: Date): DayTask[] => {
      const out: DayTask[] = [];
      const all = programs ?? [];
      const domains = [...new Set(all.map((p) => p.domain_key))];
      for (const p of domains.map((k) => programOn(all, k, d)).filter((p): p is ProgramRow => !!p)) {
        const pos = programDay(p.start_date!, activeWeeks(p.repeat as ProgramRepeat, p.weeks), d);
        if (!pos) continue;
        tasksForDay(p.program_tasks, pos.week, pos.dayOfWeek)
          .sort((a, b) => a.sort_order - b.sort_order)
          .forEach((x) => out.push({ id: x.id, domainKey: p.domain_key, programName: p.name, type: x.task_type_key, title: x.title }));
      }
      const order = Object.keys(DOMAINS);
      return out.sort((a, b) => order.indexOf(a.domainKey) - order.indexOf(b.domainKey));
    },
    [programs],
  );

  const selectedTasks = useMemo(() => tasksOn(new Date(selected + 'T00:00:00')), [tasksOn, selected]);
  const weekday = new Intl.DateTimeFormat(intl, { weekday: 'short' });
  const longDate = new Intl.DateTimeFormat(intl, { weekday: 'long', day: 'numeric', month: 'long' });
  const range = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short' });

  function statusLabel(id: string) {
    const s = statuses.get(`${id}|${selected}`);
    if (s === 'done') return { text: `✓ ${t('m.task.completed')}`, strong: true };
    if (s === 'in_progress') return { text: t('m.agenda.inProgress'), strong: false };
    if (selected < today) return { text: t('m.agenda.notDone'), strong: false };
    return null;
  }

  return (
    <Screen tabs>
      <ThemedText style={styles.title}>{t('m.tab.agenda')}</ThemedText>

      <View style={styles.weekHead}>
        <Pressable onPress={() => setSelected(localDate(addDays(monday, -7)))} hitSlop={12}>
          <ThemedText type="linkPrimary">‹ {t('m.agenda.prevWeek')}</ThemedText>
        </Pressable>
        <ThemedText type="small" themeColor="textSecondary">
          {range.format(days[0])} – {range.format(days[6])}
        </ThemedText>
        <Pressable onPress={() => setSelected(localDate(addDays(monday, 7)))} hitSlop={12}>
          <ThemedText type="linkPrimary">{t('m.agenda.nextWeek')} ›</ThemedText>
        </Pressable>
      </View>

      <View style={styles.strip}>
        {days.map((d) => {
          const key = localDate(d);
          const active = key === selected;
          const count = programs ? tasksOn(d).length : 0;
          return (
            <Pressable
              key={key}
              onPress={() => setSelected(key)}
              style={[styles.day, { backgroundColor: active ? theme.text : theme.backgroundElement }]}>
              <ThemedText type="small" style={{ color: active ? theme.background : theme.textSecondary }}>
                {weekday.format(d)}
              </ThemedText>
              <ThemedText style={[styles.dayNum, { color: active ? theme.background : theme.text }]}>{d.getDate()}</ThemedText>
              <View style={[styles.dot, { backgroundColor: count ? (active ? theme.background : theme.text) : 'transparent' }]} />
              {key === today && <View style={[styles.todayBar, { backgroundColor: active ? theme.background : theme.text }]} />}
            </Pressable>
          );
        })}
      </View>

      {selected !== today && (
        <Pressable onPress={() => setSelected(today)}>
          <ThemedText type="linkPrimary">{t('m.agenda.backToToday')}</ThemedText>
        </Pressable>
      )}

      <ThemedText type="smallBold">{longDate.format(new Date(selected + 'T00:00:00'))}</ThemedText>

      {error && <Message kind="error" text={error} />}
      {!programs && !error && <ActivityIndicator />}
      {programs && selectedTasks.length === 0 && (
        <ThemedText themeColor="textSecondary">{programs.length ? t('m.agenda.empty') : t('m.agenda.noProgram')}</ThemedText>
      )}

      {selectedTasks.map((x) => {
        const color = DOMAINS[x.domainKey as DomainKey]?.color ?? '#333';
        const st = statusLabel(x.id);
        return (
          <Pressable
            key={x.id}
            onPress={() => router.push({ pathname: '/gorev/[id]', params: selected === today ? { id: x.id } : { id: x.id, date: selected } })}>
            {({ pressed }) => (
              <ThemedView type="backgroundElement" style={[styles.task, pressed && { opacity: 0.7 }]}>
                <View style={[styles.stripe, { backgroundColor: color }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t(`domain.${x.domainKey as DomainKey}`)} · {t(`taskType.${x.type as TaskTypeKey}`)}
                  </ThemedText>
                  <ThemedText type="smallBold">{x.title}</ThemedText>
                </View>
                {st && (
                  <ThemedText type="small" style={{ color: st.strong ? color : theme.textSecondary, fontWeight: st.strong ? '700' : '400' }}>
                    {st.text}
                  </ThemedText>
                )}
              </ThemedView>
            )}
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  strip: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', borderRadius: Spacing.two, paddingVertical: Spacing.two, gap: 2 },
  dayNum: { fontSize: 18, lineHeight: 22, fontWeight: '700' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  todayBar: { position: 'absolute', bottom: 3, width: 14, height: 2, borderRadius: 1 },
  task: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Spacing.three, padding: Spacing.three, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
});
