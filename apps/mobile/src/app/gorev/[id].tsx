import { DOMAINS, localDate, type DomainKey } from '@alaris/shared';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Message } from '@/components/form';
import { Screen } from '@/components/screen';
import { MealDay } from '@/components/tasks/meal-day';
import { MeasureEntry } from '@/components/tasks/measure-entry';
import { WorkoutFlow } from '@/components/tasks/workout-flow';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { findInstance, loadProgramTask, type Instance, type ProgramTask } from '@/lib/tasks';

export default function GorevScreen() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const today = localDate();
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const [task, setTask] = useState<ProgramTask | null>(null);
  const [instance, setInstance] = useState<Instance | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([loadProgramTask(id), findInstance(id, day)])
      .then(([t, i]) => {
        setTask(t);
        setInstance(i);
      })
      .catch((e: Error) => setError(e.message));
  }, [id, day]);

  if (!session) return <Redirect href="/giris" />;

  const color = DOMAINS[task?.program?.domain_key as DomainKey]?.color ?? '#18181B';
  const header = (
    <Stack.Screen
      options={{
        title: task?.title ?? '',
        headerShown: true,
        headerTintColor: '#fff',
        headerStyle: { backgroundColor: color },
      }}
    />
  );

  if (error)
    return (
      <Screen>
        {header}
        <Message kind="error" text={error} />
      </Screen>
    );
  if (!task || instance === undefined)
    return (
      <Screen>
        {header}
        <ActivityIndicator />
      </Screen>
    );

  // Bugün dışındaki günler yalnızca görüntülenir.
  const dayLabel = new Intl.DateTimeFormat(intl, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T00:00:00'));
  const readOnly = day === today ? undefined : day > today ? t('m.agenda.future', { date: dayLabel }) : t('m.agenda.past', { date: dayLabel });
  const props = { task, instance, color, readOnly };
  return (
    <>
      {header}
      {task.task_type_key === 'workout' && <WorkoutFlow {...props} />}
      {task.task_type_key === 'meal' && <MealDay {...props} clientId={session.user.id} />}
      {task.task_type_key === 'measure' && <MeasureEntry {...props} clientId={session.user.id} />}
    </>
  );
}
