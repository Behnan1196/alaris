import { localDate, localizedName, type DomainKey, type Locale } from "@alaris/shared";
import type { createClient } from "@/lib/supabase/server";
import type { CalProgram, CalTask } from "./calendar-editor";
import type { Habit, TaskTemplate } from "./program/[domain]/builder";

type Supa = Awaited<ReturnType<typeof createClient>>;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Danışan takvimi için veriler (programlar, görevler, görünen aralığın durumları, şablonlar). */
export async function loadCalendar(
  supabase: Supa,
  opts: { coachingId: string; clientId: string; domains: DomainKey[]; day?: string; view: "week" | "month"; locale: Locale },
) {
  const anchor = opts.day && /^\d{4}-\d{2}-\d{2}$/.test(opts.day) ? opts.day : localDate();
  const a = new Date(anchor + "T00:00:00");
  // Ay görünümünü de kapsayan aralık (önceki/sonraki ay taşmaları dahil).
  const from = localDate(addDays(new Date(a.getFullYear(), a.getMonth(), 1), -7));
  const to = localDate(addDays(new Date(a.getFullYear(), a.getMonth() + 1, 0), 7));

  const [{ data: programs }, { data: instances }, { data: exercises }, { data: taskTemplates }, { data: programTemplates }, { data: habits }] =
    await Promise.all([
      supabase
        .from("programs")
        .select(
          "id, name, domain_key, start_date, weeks, status, program_tasks(id, program_id, week_no, day_of_week, task_type_key, title, payload, options, client_note, sort_order)",
        )
        .eq("coaching_id", opts.coachingId)
        .eq("status", "active")
        .not("start_date", "is", null),
      supabase
        .from("task_instances")
        .select("program_task_id, date, status")
        .eq("coaching_id", opts.coachingId)
        .gte("date", from)
        .lte("date", to),
      supabase.from("exercises").select("id, name, name_i18n").order("name"),
      supabase.from("task_templates").select("id, domain_key, task_type_key, title, payload, options, client_note").order("title"),
      supabase.from("programs").select("id, name, weeks, domain_key").eq("is_template", true).order("name"),
      supabase
        .from("habits")
        .select("id, title, domain_key, frequency, target, unit, reminder_time, client_can_edit_target, show_streak")
        .eq("coaching_id", opts.coachingId)
        .eq("active", true)
        .order("created_at"),
    ]);

  const statuses: Record<string, string> = {};
  for (const i of instances ?? []) if (i.program_task_id) statuses[`${i.program_task_id}|${i.date}`] = i.status;

  return {
    path: `/panel/danisan/${opts.coachingId}`,
    coachingId: opts.coachingId,
    clientId: opts.clientId,
    domains: opts.domains,
    anchor,
    view: opts.view,
    programs: (programs ?? []).map((p) => ({ id: p.id, name: p.name, domain_key: p.domain_key, start_date: p.start_date, weeks: p.weeks, status: p.status })) as CalProgram[],
    tasks: (programs ?? []).flatMap((p) => p.program_tasks) as CalTask[],
    statuses,
    exercises: (exercises ?? []).map((e) => ({ id: e.id, name: localizedName(e, opts.locale) })),
    taskTemplates: (taskTemplates ?? []) as (TaskTemplate & { domain_key: string })[],
    programTemplates: programTemplates ?? [],
    habits: (habits ?? []) as unknown as (Habit & { domain_key: string })[],
  };
}
