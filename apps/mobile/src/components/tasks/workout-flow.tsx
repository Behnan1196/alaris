import {
  setsIn,
  type SectionGroup,
  type WorkoutBlock,
  workoutBlocks,
  workoutSections,
  totalWorkoutSets,
  type WorkoutExercise,
  type WorkoutOptions,
  type WorkoutPayload,
  type WorkoutProgress,
  type TFunction,
} from '@alaris/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Message, PrimaryButton } from '@/components/form';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';
import { addLog, ensureInstance, previousSets, saveProgress, type Instance } from '@/lib/tasks';

import { Chip, CoachNote, DoneBanner, Panel, type TaskProps } from './common';
import { ExerciseMedia } from './exercise-media';

type Phase = 'summary' | 'exercise' | 'rpe' | 'done';

function target(e: WorkoutExercise, t: TFunction) {
  const amount = e.duration_sec ? t('m.wo.sec', { n: e.duration_sec }) : e.reps ? t('m.wo.reps', { n: e.reps }) : '';
  return [amount, e.weight_kg ? `${e.weight_kg} kg` : null].filter(Boolean).join(' · ');
}

const emptyProgress = (): WorkoutProgress => ({ exercise_index: 0, done: {} });

export function WorkoutFlow({ task, instance: initial, color, readOnly }: TaskProps) {
  const { t } = useI18n();
  const payload = task.payload as unknown as WorkoutPayload;
  const options = task.options as unknown as WorkoutOptions;
  const exercises = payload.exercises ?? [];
  const blocks = workoutBlocks(payload);
  const groups = workoutSections(payload);
  const showSections = !!payload.sections?.length;

  const [instance, setInstance] = useState<Instance | null>(initial);
  const [progress, setProgress] = useState<WorkoutProgress>(
    (initial?.progress as unknown as WorkoutProgress)?.done ? (initial!.progress as unknown as WorkoutProgress) : emptyProgress(),
  );
  const [phase, setPhase] = useState<Phase>(initial?.status === 'done' ? 'done' : 'summary');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function begin() {
    setBusy(true);
    setError(null);
    try {
      const inst = instance ?? (await ensureInstance(task.id));
      setInstance(inst);
      setPhase('exercise');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function persist(next: WorkoutProgress, status?: Instance['status']) {
    setProgress(next);
    if (instance) await saveProgress(instance.id, next, status).catch((e: Error) => setError(e.message));
  }

  async function finish(rpe?: number) {
    if (!instance) return;
    setBusy(true);
    try {
      if (rpe) await addLog(instance.id, 'rpe', { value: rpe });
      await persist({ ...progress, rpe }, 'done');
      setPhase('done');
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'exercise' && instance) {
    const step = Math.min(progress.exercise_index, Math.max(0, blocks.length - 1));
    const block = blocks[step];
    const common = {
      step,
      total: blocks.length,
      options,
      progress,
      color,
      instanceId: instance.id,
      onProgress: persist,
      onGo: (to: number) => {
        if (to >= blocks.length) return options.ask_rpe ? setPhase('rpe') : finish();
        persist({ ...progress, exercise_index: Math.max(0, to) });
      },
    };
    if (!block) return null;
    return block.kind === 'single' ? (
      <ExerciseStep key={step} {...common} exercises={exercises} index={block.index} block={block} />
    ) : (
      <GroupStep key={step} {...common} block={block} />
    );
  }

  if (phase === 'rpe') {
    return (
      <Screen>
        <ThemedText type="subtitle">{t('m.wo.rpeTitle')}</ThemedText>
        <ThemedText themeColor="textSecondary">{t('m.wo.rpeHint')}</ThemedText>
        <View style={styles.rpe}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <Chip key={n} label={String(n)} color={color} onPress={() => finish(n)} />
          ))}
        </View>
        {busy && <ThemedText themeColor="textSecondary">{t('common.saving')}</ThemedText>}
      </Screen>
    );
  }

  const doneSets = Object.values(progress.done).reduce((s, x) => s + Object.keys(x).length, 0);
  const totalSets = totalWorkoutSets(payload);

  return (
    <Screen>
      {readOnly && <Message kind="info" text={readOnly} />}
      {phase === 'done' && <DoneBanner color={color} text={t('m.wo.done')} />}
      <Panel>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {[t('b.meta.exercises', { n: exercises.length }), t('m.wo.setsN', { n: totalSets }), payload.duration_min ? `~${t('b.meta.minutes', { n: payload.duration_min })}` : null, t(`intensity.${payload.intensity}`)]
            .filter(Boolean)
            .join(' · ')}
        </ThemedText>
        {groups.map((g) =>
          g.items.length === 0 ? null : (
            <View key={g.sectionIndex} style={{ gap: Spacing.one }}>
              {showSections && <SectionTitle group={g} />}
              {g.items.map(({ exercise: e, index: i }) => (
                <View key={i} style={styles.summaryRow}>
                  <ThemedText style={{ flex: 1 }}>
                    {e.superset && g.section.kind === 'normal' ? '↳ ' : ''}
                    {e.name || t('m.wo.exerciseN', { n: i + 1 })}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {g.section.kind === 'circuit' ? target(e, t) : `${e.sets} × ${target(e, t)}`}
                  </ThemedText>
                </View>
              ))}
            </View>
          ),
        )}
      </Panel>
      <CoachNote text={task.client_note} />
      {error && <Message kind="error" text={error} />}
      {readOnly ? null : phase === 'done' ? (
        <PrimaryButton title={t('m.task.backHome')} color={color} onPress={() => router.back()} />
      ) : exercises.length === 0 ? (
        <Message kind="info" text={t('m.wo.empty')} />
      ) : (
        <PrimaryButton
          title={doneSets > 0 ? `${t('m.task.continue')} (${doneSets}/${totalSets})` : t('m.task.start')}
          color={color}
          loading={busy}
          onPress={begin}
        />
      )}
    </Screen>
  );
}

type StepProps = {
  step: number;
  total: number;
  options: WorkoutOptions;
  progress: WorkoutProgress;
  color: string;
  instanceId: string;
  onProgress: (p: WorkoutProgress) => Promise<void>;
  onGo: (to: number) => void;
};

/** Bölüm başlığı: ad · tip (· tur). */
function SectionTitle({ group }: { group: SectionGroup }) {
  const { t } = useI18n();
  const { section, sectionIndex } = group;
  const kind =
    section.kind === 'circuit'
      ? `${t('sec.kind.circuit')} · ${t('m.wo.roundsN', { n: section.rounds ?? 1 })}`
      : section.kind === 'superset'
        ? t('sec.kind.superset')
        : null;
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: Spacing.one }}>
      {[(section.title || t('sec.untitled', { n: sectionIndex + 1 })).toLocaleUpperCase(), kind].filter(Boolean).join(' · ')}
    </ThemedText>
  );
}

function useRestTimer() {
  const [rest, setRest] = useState<number | null>(null);
  useEffect(() => {
    if (rest === null) return;
    const timer = setTimeout(() => setRest((r) => (r === null || r <= 1 ? null : r - 1)), 1000);
    return () => clearTimeout(timer);
  }, [rest]);
  return [rest, setRest] as const;
}

function RestBanner({ rest, setRest, color }: { rest: number | null; setRest: (f: (r: number | null) => number | null) => void; color: string }) {
  const { t } = useI18n();
  if (rest === null) return null;
  return (
    <View style={[styles.rest, { backgroundColor: color }]}>
      <ThemedText style={styles.restLabel}>{t('m.wo.rest')}</ThemedText>
      <ThemedText style={styles.restTime}>
        {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}
      </ThemedText>
      <View style={styles.restButtons}>
        <Pressable onPress={() => setRest((r) => (r ?? 0) + 15)} style={styles.restBtn}>
          <ThemedText style={styles.restBtnText}>{`+${t('m.wo.sec', { n: 15 })}`}</ThemedText>
        </Pressable>
        <Pressable onPress={() => setRest(() => null)} style={styles.restBtn}>
          <ThemedText style={styles.restBtnText}>{t('m.wo.skip')}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

/** Bir setin "Yap" hücresi: kilo/tekrar girişi ve onay düğmesi. */
function SetDo({
  e,
  d,
  logSets,
  color,
  onDone,
}: {
  e: WorkoutExercise;
  d: { kg: number | null; reps: number | null } | undefined;
  logSets: boolean;
  color: string;
  onDone: (kg: number | null, reps: number | null) => void;
}) {
  const { t } = useI18n();
  const theme = useTheme();
  const [kg, setKg] = useState('');
  const [reps, setReps] = useState('');
  return (
    <View style={[styles.colDo, styles.doCell]}>
      {logSets && !d && (
        <>
          <TextInput
            style={[styles.smallInput, { color: theme.text, backgroundColor: theme.background }]}
            placeholder={e.weight_kg ? String(e.weight_kg) : 'kg'}
            placeholderTextColor={theme.textSecondary}
            keyboardType="decimal-pad"
            value={kg}
            onChangeText={setKg}
          />
          <TextInput
            style={[styles.smallInput, { color: theme.text, backgroundColor: theme.background }]}
            placeholder={e.reps ? String(e.reps) : t('m.wo.repsShort')}
            placeholderTextColor={theme.textSecondary}
            keyboardType="number-pad"
            value={reps}
            onChangeText={setReps}
          />
        </>
      )}
      {d && logSets && (
        <ThemedText type="small">
          {d.kg ?? '-'} × {d.reps ?? '-'}
        </ThemedText>
      )}
      <Pressable
        onPress={() =>
          !d &&
          onDone(kg !== '' ? Number(kg.replace(',', '.')) : (e.weight_kg ?? null), reps !== '' ? Number(reps) : (e.reps ?? null))
        }
        style={[styles.check, { borderColor: color, backgroundColor: d ? color : 'transparent' }]}>
        <ThemedText style={{ color: d ? '#fff' : color, fontWeight: '700' }}>✓</ThemedText>
      </Pressable>
    </View>
  );
}

function StepNav({ step, total, allDone, color, onGo }: { step: number; total: number; allDone: boolean; color: string; onGo: (to: number) => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.nav}>
      {step > 0 && (
        <View style={{ flex: 1 }}>
          <PrimaryButton title={t('m.wo.prev')} color="#71717A" onPress={() => onGo(step - 1)} />
        </View>
      )}
      <View style={{ flex: 2 }}>
        <PrimaryButton
          title={step === total - 1 ? t('m.wo.finish') : allDone ? t('m.wo.nextStep') : t('m.wo.skipStep')}
          color={allDone ? color : '#71717A'}
          onPress={() => onGo(step + 1)}
        />
      </View>
    </View>
  );
}

function ExerciseStep({
  step,
  total,
  index,
  exercises,
  block,
  options,
  progress,
  color,
  instanceId,
  onProgress,
  onGo,
}: StepProps & { index: number; exercises: WorkoutExercise[]; block: Extract<WorkoutBlock, { kind: 'single' }> }) {
  const { t } = useI18n();
  const e = exercises[index];
  const sets = setsIn(e, block.group.section);
  const done = progress.done[index] ?? {};
  const [prev, setPrev] = useState<{ set_index: number; kg: number | null; reps: number | null }[]>([]);
  const [rest, setRest] = useRestTimer();

  useEffect(() => {
    if (e?.name) previousSets(e.name).then(setPrev).catch(() => setPrev([]));
  }, [e?.name]);

  async function completeSet(s: number, kg: number | null, reps: number | null) {
    const next: WorkoutProgress = {
      ...progress,
      done: { ...progress.done, [index]: { ...done, [s]: { kg, reps } } },
    };
    await onProgress(next);
    addLog(instanceId, 'set', { exercise_index: index, exercise_name: e.name, set_index: s, kg, reps }).catch(
      () => {},
    );
    if (options.auto_rest && e.rest_sec > 0 && s < sets - 1) setRest(e.rest_sec);
  }

  const allDone = Object.keys(done).length >= sets;
  const next = exercises[index + 1];

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        {t('m.wo.step', { n: step + 1, total })}
        {block.group.section.title ? ` · ${block.group.section.title}` : ''}
        {e.superset ? ` · ${t('m.wo.supersetPrev')}` : next?.superset && (next.section ?? 0) === (e.section ?? 0) ? ` · ${t('m.wo.supersetNext')}` : ''}
      </ThemedText>
      <ThemedText type="subtitle">{e.name || t('m.wo.exerciseN', { n: index + 1 })}</ThemedText>
      <ExerciseMedia exerciseId={e.exercise_id} />
      {e.note ? <CoachNote text={e.note} /> : null}

      <RestBanner rest={rest} setRest={setRest} color={color} />

      <Panel>
        <View style={styles.tableRow}>
          <ThemedText type="smallBold" style={styles.colSet}>{t('m.wo.colSet')}</ThemedText>
          <ThemedText type="smallBold" style={styles.colTarget}>{t('m.wo.colTarget')}</ThemedText>
          <ThemedText type="smallBold" style={styles.colPrev}>{t('m.wo.colPrev')}</ThemedText>
          <ThemedText type="smallBold" style={styles.colDo}>{t('m.wo.colDo')}</ThemedText>
        </View>
        {Array.from({ length: sets }, (_, s) => {
          const d = done[s];
          const p = prev.find((x) => x.set_index === s);
          return (
            <View key={s} style={styles.tableRow}>
              <ThemedText style={styles.colSet}>{s + 1}</ThemedText>
              <ThemedText type="small" style={styles.colTarget}>{target(e, t)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.colPrev}>
                {p ? `${p.kg ?? '-'} kg × ${p.reps ?? '-'}` : '–'}
              </ThemedText>
              <SetDo e={e} d={d} logSets={options.log_sets} color={color} onDone={(kg, reps) => completeSet(s, kg, reps)} />
            </View>
          );
        })}
        <ThemedText type="small" themeColor="textSecondary">
          {t('m.wo.restInfo', { n: e.rest_sec })}
        </ThemedText>
      </Panel>

      <StepNav step={step} total={total} allDone={allDone} color={color} onGo={(to) => { setRest(() => null); onGo(to); }} />
    </Screen>
  );
}

/** Süperset ve devre: bölümün hareketleri tur tur. */
function GroupStep({ step, total, block, options, progress, color, instanceId, onProgress, onGo }: StepProps & { block: Extract<WorkoutBlock, { kind: 'group' }> }) {
  const { t } = useI18n();
  const { group, rounds } = block;
  const [rest, setRest] = useRestTimer();
  const [open, setOpen] = useState<number | null>(null);

  const isDone = (i: number, r: number) => !!progress.done[i]?.[r];
  const inRound = (r: number) => group.items.filter((it) => r < setsIn(it.exercise, group.section));
  const roundDone = (r: number) => inRound(r).every((it) => isDone(it.index, r));
  const current = Array.from({ length: rounds }, (_, r) => r).find((r) => !roundDone(r)) ?? rounds - 1;
  const allDone = Array.from({ length: rounds }, (_, r) => r).every(roundDone);

  async function complete(i: number, r: number, kg: number | null, reps: number | null) {
    const e = group.items.find((it) => it.index === i)!.exercise;
    const next: WorkoutProgress = { ...progress, done: { ...progress.done, [i]: { ...(progress.done[i] ?? {}), [r]: { kg, reps } } } };
    await onProgress(next);
    addLog(instanceId, 'set', { exercise_index: i, exercise_name: e.name, set_index: r, kg, reps }).catch(() => {});
    const finishedRound = inRound(r).every((it) => it.index === i || !!next.done[it.index]?.[r]);
    const last = inRound(r).at(-1)?.exercise;
    if (finishedRound && options.auto_rest && last && last.rest_sec > 0 && r < rounds - 1) setRest(() => last.rest_sec);
  }

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        {t('m.wo.step', { n: step + 1, total })}
      </ThemedText>
      <ThemedText type="subtitle">{group.section.title || t(`sec.kind.${group.section.kind}`)}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {t(`sec.kindHint.${group.section.kind}`)}
      </ThemedText>

      <RestBanner rest={rest} setRest={setRest} color={color} />

      {Array.from({ length: rounds }, (_, r) => (
        <Panel key={r} style={r === current && !allDone ? { borderWidth: 2, borderColor: color } : undefined}>
          <ThemedText type="smallBold">{t('m.wo.round', { n: r + 1, total: rounds })}</ThemedText>
          {inRound(r).map(({ exercise: e, index: i }) => (
            <View key={i} style={{ gap: Spacing.one }}>
              <View style={styles.tableRow}>
                <Pressable style={{ flex: 4 }} onPress={() => setOpen(open === i ? null : i)}>
                  <ThemedText type="small">{e.name || t('m.wo.exerciseN', { n: i + 1 })}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {target(e, t)}
                  </ThemedText>
                </Pressable>
                <SetDo e={e} d={progress.done[i]?.[r]} logSets={options.log_sets} color={color} onDone={(kg, reps) => complete(i, r, kg, reps)} />
              </View>
              {open === i && r === current && <ExerciseMedia exerciseId={e.exercise_id} />}
            </View>
          ))}
        </Panel>
      ))}

      <StepNav step={step} total={total} allDone={allDone} color={color} onGo={(to) => { setRest(() => null); onGo(to); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  rpe: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 40 },
  colSet: { width: 32 },
  colTarget: { flex: 2 },
  colPrev: { flex: 2 },
  colDo: { flex: 3 },
  doCell: { flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'flex-end' },
  smallInput: { width: 44, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 4, textAlign: 'center' },
  check: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  rest: { borderRadius: Spacing.three, padding: Spacing.three, alignItems: 'center', gap: Spacing.one },
  restLabel: { color: '#fff', opacity: 0.85 },
  restTime: { color: '#fff', fontSize: 44, lineHeight: 52, fontWeight: '700' },
  restButtons: { flexDirection: 'row', gap: Spacing.two },
  restBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 },
  restBtnText: { color: '#fff', fontWeight: '600' },
  nav: { flexDirection: 'row', gap: Spacing.two },
});
