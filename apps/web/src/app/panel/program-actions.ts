"use server";

import { materializeWeeks, type Json, type ProgramRepeat } from "@alaris/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/coach";
import { getT } from "@/lib/i18n";

export type Result = { error?: string; ok?: boolean };

function builderPath(coachingId: string, domain: string) {
  return `/panel/danisan/${coachingId}/program/${domain}`;
}

export async function createProgram(formData: FormData) {
  const { supabase, userId } = await requireUser();
  const coachingId = String(formData.get("coaching_id"));
  const domain = String(formData.get("domain_key"));
  const name = String(formData.get("name") ?? "").trim() || "Yeni program";
  const weeks = Math.max(1, Math.min(52, Number(formData.get("weeks")) || 4));
  const { error } = await supabase.from("programs").insert({
    coach_id: userId,
    coaching_id: coachingId,
    domain_key: domain,
    name,
    weeks,
    status: "draft",
  });
  if (error) throw new Error(error.message);
  redirect(builderPath(coachingId, domain));
}

export type TaskInput = {
  id?: string;
  program_id: string;
  week_no?: number;
  day_of_week: number;
  task_type_key: string;
  title: string;
  payload: Json;
  options: Json;
  client_note: string | null;
};

export async function saveTask(input: TaskInput, path: string): Promise<Result & { id?: string }> {
  const { supabase } = await requireUser();
  const row = {
    program_id: input.program_id,
    week_no: input.week_no ?? 1,
    day_of_week: input.day_of_week,
    task_type_key: input.task_type_key,
    title: input.title.trim() || (await getT()).t("b.task"),
    payload: input.payload,
    options: input.options,
    client_note: input.client_note?.trim() || null,
  };
  const res = input.id
    ? await supabase.from("program_tasks").update(row).eq("id", input.id).select("id").single()
    : await supabase.from("program_tasks").insert(row).select("id").single();
  if (res.error) return { error: res.error.message };
  revalidatePath(path);
  return { ok: true, id: res.data.id };
}

export async function deleteTask(id: string, path: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("program_tasks").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(path);
  return { ok: true };
}

export async function copyTask(id: string, dayOfWeek: number, path: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("program_tasks")
    .select("program_id, week_no, task_type_key, title, payload, options, client_note")
    .eq("id", id)
    .single();
  if (error) return { error: error.message };
  const ins = await supabase.from("program_tasks").insert({ ...data, day_of_week: dayOfWeek });
  if (ins.error) return { error: ins.error.message };
  revalidatePath(path);
  return { ok: true };
}

export type HabitInput = {
  id?: string;
  coaching_id: string;
  client_id: string;
  program_id: string | null;
  domain_key: string;
  title: string;
  frequency: "daily" | "weekdays" | "three_per_week";
  target: number | null;
  unit: string | null;
  reminder_time: string | null;
  client_can_edit_target: boolean;
  show_streak: boolean;
};

export async function saveHabit(input: HabitInput, path: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { id, ...rest } = input;
  const row = {
    ...rest,
    title: rest.title.trim() || (await getT()).t("taskType.habit"),
    unit: rest.unit?.trim() || null,
    reminder_time: rest.reminder_time || null,
  };
  const res = id
    ? await supabase.from("habits").update(row).eq("id", id)
    : await supabase.from("habits").insert(row);
  if (res.error) return { error: res.error.message };
  revalidatePath(path);
  return { ok: true };
}

export async function deleteHabit(id: string, path: string): Promise<Result> {
  const { supabase } = await requireUser();
  // Geçmiş kayıtlar kalsın diye silmek yerine pasifleştirilir.
  const { error } = await supabase.from("habits").update({ active: false }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(path);
  return { ok: true };
}

export async function updateProgramMeta(
  programId: string,
  meta: { name: string; weeks: number },
  path: string,
): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("programs")
    .update({ name: meta.name.trim() || "Program", weeks: Math.max(1, Math.min(52, meta.weeks)) })
    .eq("id", programId);
  if (error) return { error: error.message };
  revalidatePath(path);
  return { ok: true };
}

/** Programı danışana gönderir: aynı alandaki önceki aktif program tamamlanmış sayılır. */
export async function sendProgram(
  input: { programId: string; coachingId: string; domain: string; startDate: string; repeat: ProgramRepeat },
  path: string,
): Promise<Result> {
  const { supabase } = await requireUser();
  const { t } = await getT();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return { error: t("b.err.startDate") };

  const { count } = await supabase
    .from("program_tasks")
    .select("id", { count: "exact", head: true })
    .eq("program_id", input.programId);
  if (!count) return { error: t("b.err.noTasks") };

  // Programlar arka arkaya dizilebilir: başlangıcı ileride olan program "planlandı" olarak bekler,
  // önceki program o güne kadar sürer. Aynı gün başlayan eski program ve (başlangıç bugün ya da
  // geçmişteyse) yerini aldığı önceki programlar tamamlanmış sayılır.
  const today = new Date().toISOString().slice(0, 10);
  let prevQ = supabase
    .from("programs")
    .update({ status: "completed" })
    .eq("coaching_id", input.coachingId)
    .eq("domain_key", input.domain)
    .eq("status", "active")
    .neq("id", input.programId);
  prevQ = input.startDate <= today ? prevQ.lte("start_date", input.startDate) : prevQ.eq("start_date", input.startDate);
  const prev = await prevQ;
  if (prev.error) return { error: prev.error.message };

  const { error } = await supabase
    .from("programs")
    .update({ status: "active", start_date: input.startDate, repeat: input.repeat })
    .eq("id", input.programId);
  if (error) return { error: error.message };
  revalidatePath(path);
  revalidatePath("/panel");
  return { ok: true };
}

export async function saveNote(coachingId: string, body: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("coaching_notes")
    .upsert({ coaching_id: coachingId, body, updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function saveProgressComment(coachingId: string, domain: string, body: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("progress_comments")
    .upsert({ coaching_id: coachingId, domain_key: domain, body, updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Görevi başka güne taşır. İstemci zaten yerelde güncellediği için sayfa yeniden yüklenmez. */
export async function moveTask(id: string, dayOfWeek: number): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("program_tasks").update({ day_of_week: dayOfWeek }).eq("id", id);
  if (error) return { error: error.message };
  return { ok: true };
}

/** Bir haftanın görevlerini başka haftaya kopyalar; hedef haftanın kendi görevleri silinir. */
export async function copyWeek(programId: string, fromWeek: number, toWeek: number, path: string): Promise<Result> {
  if (fromWeek === toWeek) return { ok: true };
  const { supabase } = await requireUser();
  const { data: source, error } = await supabase
    .from("program_tasks")
    .select("task_type_key, title, payload, options, client_note, day_of_week, sort_order")
    .eq("program_id", programId)
    .eq("week_no", fromWeek);
  if (error) return { error: error.message };
  const del = await supabase.from("program_tasks").delete().eq("program_id", programId).eq("week_no", toWeek);
  if (del.error) return { error: del.error.message };
  if (source.length) {
    const ins = await supabase
      .from("program_tasks")
      .insert(source.map((t) => ({ ...t, program_id: programId, week_no: toWeek })));
    if (ins.error) return { error: ins.error.message };
  }
  revalidatePath(path);
  return { ok: true };
}

/** Haftanın kendi görevlerini siler; hafta yeniden 1. hafta şablonunu kullanır. */
export async function resetWeek(programId: string, week: number, path: string): Promise<Result> {
  if (week <= 1) return { error: (await getT()).t("b.err.resetTemplate") };
  const { supabase } = await requireUser();
  const { error } = await supabase.from("program_tasks").delete().eq("program_id", programId).eq("week_no", week);
  if (error) return { error: error.message };
  revalidatePath(path);
  return { ok: true };
}

// --- Şablonlar -----------------------------------------------------------------

type Supa = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** Programı görevleriyle birlikte kopyalar (şablon <-> danışan programı). */
async function cloneProgram(
  supabase: Supa,
  sourceId: string,
  target: { coach_id: string; coaching_id: string | null; is_template: boolean; name?: string },
): Promise<{ id?: string; domain?: string; error?: string }> {
  const { data: src, error } = await supabase
    .from("programs")
    .select("name, weeks, domain_key, repeat, program_tasks(week_no, day_of_week, task_type_key, title, payload, options, client_note, sort_order)")
    .eq("id", sourceId)
    .single();
  if (error) return { error: error.message };
  const { data: created, error: insErr } = await supabase
    .from("programs")
    .insert({
      coach_id: target.coach_id,
      coaching_id: target.coaching_id,
      is_template: target.is_template,
      domain_key: src.domain_key,
      name: target.name ?? src.name,
      weeks: src.weeks,
      repeat: src.repeat,
      status: "draft",
    })
    .select("id")
    .single();
  if (insErr) return { error: insErr.message };
  if (src.program_tasks.length) {
    const ins = await supabase.from("program_tasks").insert(src.program_tasks.map((x) => ({ ...x, program_id: created.id })));
    if (ins.error) return { error: ins.error.message };
  }
  return { id: created.id, domain: src.domain_key };
}

/** Danışanın programını şablon olarak kaydeder. */
export async function saveProgramAsTemplate(programId: string): Promise<Result & { id?: string }> {
  const { supabase, userId } = await requireUser();
  const res = await cloneProgram(supabase, programId, { coach_id: userId, coaching_id: null, is_template: true });
  if (res.error) return { error: res.error };
  revalidatePath("/panel/sablonlar");
  return { ok: true, id: res.id };
}

/**
 * Şablonu danışana atar: şablonun kopyası danışanın o alandaki taslağı olur (önceki taslak arşivlenir).
 * Koç taslağı isterse düzenler, sonra başlangıç tarihiyle gönderir.
 */
export async function assignTemplate(templateId: string, coachingId: string, startDate: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { data: tpl, error } = await supabase
    .from("programs")
    .select("domain_key, name, weeks")
    .eq("id", templateId)
    .eq("is_template", true)
    .single();
  if (error) return { error: error.message };
  const path = `/panel/danisan/${coachingId}`;
  const res = await startProgram({ coachingId, domain: tpl.domain_key, name: tpl.name, weeks: tpl.weeks, startDate, templateId, path });
  if (res.error) return res;
  redirect(`${path}?gun=${startDate}`);
}

export async function createTemplateProgram(formData: FormData) {
  const { supabase, userId } = await requireUser();
  const { t } = await getT();
  const domain = String(formData.get("domain_key"));
  const name = String(formData.get("name") ?? "").trim() || t("tpl.untitled");
  const weeks = Math.max(1, Math.min(52, Number(formData.get("weeks")) || 4));
  const { data, error } = await supabase
    .from("programs")
    .insert({ coach_id: userId, coaching_id: null, is_template: true, domain_key: domain, name, weeks, status: "draft" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/panel/sablonlar/${data.id}`);
}

export async function deleteProgramTemplate(id: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("programs").delete().eq("id", id).eq("is_template", true);
  if (error) return { error: error.message };
  revalidatePath("/panel/sablonlar");
  return { ok: true };
}

export type TaskTemplateInput = {
  domain_key: string;
  task_type_key: string;
  title: string;
  payload: Json;
  options: Json;
  client_note: string | null;
};

export async function saveTaskTemplate(input: TaskTemplateInput): Promise<Result> {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("task_templates").insert({ ...input, coach_id: userId });
  if (error) return { error: error.message };
  revalidatePath("/panel/sablonlar");
  return { ok: true };
}

export async function deleteTaskTemplate(id: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("task_templates").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/panel/sablonlar");
  return { ok: true };
}

// --- Takvimden program yönetimi (29 Kasım 2026) -------------------------------------
// Danışan programında taslak yok: değişiklik doğrudan danışana yansır. Her hafta açıkça yazılır.

/** Danışan için yeni program başlatır (boş ya da şablondan). Aynı gün başlayan eski program biter. */
export async function startProgram(input: {
  coachingId: string;
  domain: string;
  name: string;
  weeks: number;
  startDate: string;
  templateId?: string | null;
  path: string;
}): Promise<Result> {
  const { supabase, userId } = await requireUser();
  const { t } = await getT();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return { error: t("b.err.startDate") };
  const weeks = Math.max(1, Math.min(52, Math.round(input.weeks) || 1));

  let tasks: {
    week_no: number;
    day_of_week: number;
    task_type_key: string;
    title: string;
    payload: Json;
    options: Json;
    client_note: string | null;
    sort_order: number;
  }[] = [];
  if (input.templateId) {
    const { data: tpl, error } = await supabase
      .from("programs")
      .select("domain_key, program_tasks(week_no, day_of_week, task_type_key, title, payload, options, client_note, sort_order)")
      .eq("id", input.templateId)
      .eq("is_template", true)
      .single();
    if (error) return { error: error.message };
    if (tpl.domain_key !== input.domain) return { error: t("cal.err.domain") };
    tasks = materializeWeeks(tpl.program_tasks, weeks);
  }

  const { data: created, error: insErr } = await supabase
    .from("programs")
    .insert({
      coach_id: userId,
      coaching_id: input.coachingId,
      domain_key: input.domain,
      name: input.name.trim() || t("tpl.untitled"),
      weeks,
      start_date: input.startDate,
      repeat: "until_end",
      status: "draft",
    })
    .select("id")
    .single();
  if (insErr) return { error: insErr.message };
  if (tasks.length) {
    const ins = await supabase.from("program_tasks").insert(tasks.map((x) => ({ ...x, program_id: created.id })));
    if (ins.error) return { error: ins.error.message };
  }
  const same = await supabase
    .from("programs")
    .update({ status: "completed" })
    .eq("coaching_id", input.coachingId)
    .eq("domain_key", input.domain)
    .eq("status", "active")
    .eq("start_date", input.startDate);
  if (same.error) return { error: same.error.message };
  // Görevler yazıldıktan sonra aktif olur; danışana "yeni program" bildirimi bu güncellemeyle gider.
  const act = await supabase.from("programs").update({ status: "active" }).eq("id", created.id);
  if (act.error) return { error: act.error.message };
  revalidatePath(input.path);
  return { ok: true };
}

/** Görevi başka bir haftaya/güne taşır (takvimde sürükle-bırak). */
export async function moveTaskTo(id: string, week: number, dayOfWeek: number): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("program_tasks").update({ week_no: week, day_of_week: dayOfWeek }).eq("id", id);
  if (error) return { error: error.message };
  return { ok: true };
}

/**
 * Programı bitirir. Başlamadıysa silinir; başladıysa bu haftanın sonunda biter (sonraki haftaların
 * görevleri silinir, geçmiş kayıtlar kalır).
 */
export async function endProgram(programId: string, currentWeek: number | null, path: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!currentWeek) {
    const { error } = await supabase.from("programs").delete().eq("id", programId);
    if (error) return { error: error.message };
  } else {
    const del = await supabase.from("program_tasks").delete().eq("program_id", programId).gt("week_no", currentWeek);
    if (del.error) return { error: del.error.message };
    const { error } = await supabase.from("programs").update({ weeks: currentWeek }).eq("id", programId);
    if (error) return { error: error.message };
  }
  revalidatePath(path);
  return { ok: true };
}
