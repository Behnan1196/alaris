"use client";

import {
  DEFAULT_TASK,
  DOMAINS,
  localDate,
  programDay,
  programOn,
  type BuilderTaskType,
  type DomainKey,
  type Json,
  type TaskTypeKey,
} from "@alaris/shared";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  copyTask,
  deleteHabit,
  deleteTask,
  endProgram,
  moveTaskTo,
  saveHabit,
  saveProgramAsTemplate,
  saveTask,
  saveTaskTemplate,
  startProgram,
  updateProgramMeta,
} from "@/app/panel/program-actions";
import { useI18n } from "@/components/i18n";
import {
  AddMenu,
  HabitPanel,
  TaskPanel,
  localizeDefaults,
  taskMeta,
  type Draft,
  type Habit,
  type TaskTemplate,
} from "./program/[domain]/builder";
import { Label, inputCls } from "./program/[domain]/editors";

export type CalProgram = {
  id: string;
  name: string;
  domain_key: string;
  start_date: string | null;
  weeks: number;
  status: string;
};
export type CalTask = {
  id: string;
  program_id: string;
  week_no: number;
  day_of_week: number;
  task_type_key: string;
  title: string;
  payload: Json;
  options: Json;
  client_note: string | null;
  sort_order: number;
};
type Status = "done" | "in_progress" | "missed" | "pending";

const STATUS_STYLE: Record<Status, string> = {
  done: "text-green-700",
  in_progress: "text-amber-700",
  missed: "text-red-700",
  pending: "text-ink-2",
};
const STATUS_MARK: Record<Status, string> = { done: "✓", in_progress: "◐", missed: "✕", pending: "" };

const parse = (s: string) => new Date(s + "T00:00:00");
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/** Programın son günü (başlangıç haftasının pazartesisinden weeks hafta). */
function programEnd(p: CalProgram) {
  return addDays(mondayOf(parse(p.start_date!)), p.weeks * 7 - 1);
}

type Panel =
  | { kind: "task"; draft: Draft; programId: string; domain: DomainKey; date: string }
  | { kind: "start"; date: string; domain: DomainKey }
  | { kind: "program"; programId: string }
  | { kind: "habit"; habit: Partial<Habit> & { title: string }; domain: DomainKey }
  | null;

/**
 * Danışanın tek takvimi: tarihli hafta/ay görünümü; görev ekleme, düzenleme, taşıma; program
 * başlatma, uzatma, bitirme. Değişiklikler doğrudan danışana yansır (taslak yok).
 */
export function CalendarEditor({
  path,
  coachingId,
  clientId,
  domains,
  anchor,
  view,
  programs,
  tasks,
  statuses,
  exercises,
  taskTemplates,
  programTemplates,
  habits,
}: {
  path: string;
  coachingId: string;
  clientId: string;
  domains: DomainKey[];
  anchor: string;
  view: "week" | "month";
  programs: CalProgram[];
  tasks: CalTask[];
  statuses: Record<string, string>;
  exercises: { id: string; name: string }[];
  taskTemplates: (TaskTemplate & { domain_key: string })[];
  programTemplates: { id: string; name: string; weeks: number; domain_key: string }[];
  habits: (Habit & { domain_key: string })[];
}) {
  const router = useRouter();
  const { t, intl } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [local, setLocal] = useState(tasks);
  const [prevTasks, setPrevTasks] = useState(tasks);
  if (tasks !== prevTasks) {
    setPrevTasks(tasks);
    setLocal(tasks);
  }
  const dragId = useRef<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);

  const today = localDate();
  const anchorDate = parse(anchor);
  const weekStart = mondayOf(anchorDate);
  const days =
    view === "week"
      ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
      : (() => {
          const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
          const last = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0);
          const out: Date[] = [];
          for (let d = mondayOf(first); d <= addDays(mondayOf(last), 6); d = addDays(d, 1)) out.push(d);
          return out;
        })();

  function go(date: Date, v: "week" | "month" = view) {
    setPanel(null);
    router.push(`${path}?gun=${localDate(date)}${v === "month" ? "&gorunum=ay" : ""}`, { scroll: false });
  }

  function run(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        after?.();
        router.refresh();
      }
    });
  }

  /** Bir günde, bir alanda geçerli program ve o günün hafta/gün konumu. */
  function slot(d: Date, domain: string) {
    const p = programOn(programs, domain, d);
    if (!p?.start_date) return null;
    const pos = programDay(p.start_date, p.weeks, d);
    return pos ? { program: p, ...pos } : null;
  }

  function tasksOn(d: Date) {
    const key = localDate(d);
    const out: { task: CalTask; domain: DomainKey; status: Status }[] = [];
    for (const domain of domains) {
      const s = slot(d, domain);
      if (!s) continue;
      local
        .filter((x) => x.program_id === s.program.id && x.week_no === s.week && x.day_of_week === s.dayOfWeek)
        .sort((a, b) => a.sort_order - b.sort_order)
        .forEach((task) => {
          const st = statuses[`${task.id}|${key}`];
          const status: Status = st === "done" ? "done" : st === "in_progress" ? "in_progress" : key < today ? "missed" : "pending";
          out.push({ task, domain, status });
        });
    }
    return out;
  }

  function dropOn(d: Date) {
    const id = dragId.current;
    dragId.current = null;
    setOverDay(null);
    const tk = local.find((x) => x.id === id);
    if (!tk) return;
    const p = programs.find((x) => x.id === tk.program_id);
    const s = p ? slot(d, p.domain_key) : null;
    if (!s || s.program.id !== tk.program_id) return setError(t("cal.err.moveOutside"));
    if (s.week === tk.week_no && s.dayOfWeek === tk.day_of_week) return;
    const before = local;
    setLocal(local.map((x) => (x.id === tk.id ? { ...x, week_no: s.week, day_of_week: s.dayOfWeek } : x)));
    moveTaskTo(tk.id, s.week, s.dayOfWeek).then((r) => {
      if (r.error) {
        setError(r.error);
        setLocal(before);
      }
    });
  }

  function newTask(d: Date, domain: DomainKey, type: BuilderTaskType, tpl?: TaskTemplate) {
    const s = slot(d, domain)!;
    const def = DEFAULT_TASK[type];
    setPanel({
      kind: "task",
      programId: s.program.id,
      domain,
      date: localDate(d),
      draft: tpl
        ? {
            week_no: s.week,
            day_of_week: s.dayOfWeek,
            task_type_key: tpl.task_type_key,
            title: tpl.title,
            payload: structuredClone(tpl.payload),
            options: structuredClone(tpl.options),
            client_note: tpl.client_note ?? "",
          }
        : {
            week_no: s.week,
            day_of_week: s.dayOfWeek,
            task_type_key: type,
            title: t(`default.${type}`),
            payload: localizeDefaults(type, structuredClone(def.payload), t) as unknown as Json,
            options: structuredClone(def.options) as unknown as Json,
            client_note: "",
          },
    });
  }

  // Görünen aralıktaki programlar (şerit)
  const visibleFrom = days[0];
  const visibleTo = days[days.length - 1];
  const bands = programs
    .filter((p) => p.start_date && parse(p.start_date) <= visibleTo && programEnd(p) >= visibleFrom)
    .sort((a, b) => (a.start_date! < b.start_date! ? -1 : 1));

  const range = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short" });
  const monthFmt = new Intl.DateTimeFormat(intl, { month: "long", year: "numeric" });
  const weekdayFmt = new Intl.DateTimeFormat(intl, { weekday: "short" });
  const dayFmt = new Intl.DateTimeFormat(intl, { weekday: "long", day: "numeric", month: "long" });
  const color = (k: string) => DOMAINS[k as DomainKey]?.color ?? "#333";
  const typesOf = (k: DomainKey) => DOMAINS[k].taskTypes.filter((x): x is BuilderTaskType => x in DEFAULT_TASK);

  const panelProgram = panel?.kind === "program" ? programs.find((p) => p.id === panel.programId) : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Araç çubuğu */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => go(view === "week" ? addDays(weekStart, -7) : new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1))}
          className="h-9 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-soft" aria-label={t("cal.prev")}>
          ‹
        </button>
        <button onClick={() => go(view === "week" ? addDays(weekStart, 7) : new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1))}
          className="h-9 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-soft" aria-label={t("cal.next")}>
          ›
        </button>
        <h3 className="min-w-44 px-2 font-display text-lg font-semibold capitalize">
          {view === "week" ? `${range.format(days[0])} – ${range.format(days[6])}` : monthFmt.format(anchorDate)}
        </h3>
        <button onClick={() => go(new Date())} className="text-sm underline">
          {t("cal.today")}
        </button>
        <div className="ml-auto flex rounded-lg border border-line bg-surface p-0.5 text-sm">
          {(["week", "month"] as const).map((v) => (
            <button key={v} onClick={() => go(anchorDate, v)}
              className={`rounded-md px-3 py-1 ${view === v ? "bg-ink text-white" : "hover:bg-soft"}`}>
              {t(`cal.view.${v}`)}
            </button>
          ))}
        </div>
        <button
          onClick={() => setPanel({ kind: "start", date: localDate(anchorDate) < today ? today : localDate(anchorDate), domain: domains[0] })}
          className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-ink-2"
        >
          {t("cal.startProgram")}
        </button>
      </div>

      {/* Program şeritleri */}
      {bands.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {bands.map((p) => (
            <button
              key={p.id}
              onClick={() => setPanel({ kind: "program", programId: p.id })}
              className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-soft ${panelProgram?.id === p.id ? "border-ink" : "border-line"} bg-surface`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color(p.domain_key) }} />
              <span className="font-medium">{p.name}</span>
              <span className="text-muted">
                {range.format(parse(p.start_date!))} – {range.format(programEnd(p))} · {t("tpl.weeksN", { n: p.weeks })}
              </span>
            </button>
          ))}
        </div>
      )}

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {notice && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}

      <div className={`grid gap-6 ${panel ? "xl:grid-cols-[1fr_420px]" : ""}`}>
        <div className="flex min-w-0 flex-col gap-6">
          {/* Takvim */}
          <div className="grid grid-cols-7 gap-1.5">
            {view === "month" &&
              days.slice(0, 7).map((d) => (
                <p key={d.getDay()} className="px-1 text-xs font-semibold text-muted">
                  {weekdayFmt.format(d)}
                </p>
              ))}
            {days.map((d) => {
              const key = localDate(d);
              const list = tasksOn(d);
              const future = key >= today;
              const covering = domains.filter((k) => slot(d, k));
              const inMonth = view === "week" || d.getMonth() === anchorDate.getMonth();
              return (
                <div
                  key={key}
                  onDragOver={(e) => {
                    if (!dragId.current || !future) return;
                    e.preventDefault();
                    if (overDay !== key) setOverDay(key);
                  }}
                  onDragLeave={() => setOverDay((x) => (x === key ? null : x))}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(d);
                  }}
                  className={`flex flex-col gap-1.5 rounded-xl border p-1.5 ${view === "week" ? "min-h-64" : "min-h-24"} ${
                    overDay === key ? "border-ink bg-soft" : key === today ? "border-ink bg-surface" : "border-line bg-surface"
                  } ${inMonth ? "" : "opacity-50"}`}
                >
                  <button
                    onClick={() => view === "month" && go(d, "week")}
                    className={`flex items-baseline gap-1 px-1 text-left text-xs ${key === today ? "font-bold text-ink" : "font-semibold text-muted"}`}
                    title={dayFmt.format(d)}
                  >
                    {view === "week" && <span>{weekdayFmt.format(d)}</span>}
                    <span>{d.getDate()}</span>
                  </button>
                  {list.map(({ task, domain, status }) => (
                    <button
                      key={task.id}
                      draggable={future}
                      onDragStart={() => (dragId.current = task.id)}
                      onDragEnd={() => {
                        dragId.current = null;
                        setOverDay(null);
                      }}
                      onClick={() =>
                        setPanel({
                          kind: "task",
                          programId: task.program_id,
                          domain,
                          date: key,
                          draft: { ...task, client_note: task.client_note ?? "" },
                        })
                      }
                      className={`rounded-md border border-l-4 border-line bg-page text-left hover:bg-soft ${view === "week" ? "p-2 text-xs" : "truncate px-1 py-0.5 text-[11px]"} ${
                        panel?.kind === "task" && panel.draft.id === task.id && panel.date === key ? "ring-2 ring-ink" : ""
                      }`}
                      style={{ borderLeftColor: color(domain) }}
                    >
                      {view === "week" ? (
                        <>
                          <span className="block text-[10px] uppercase tracking-wide text-muted">
                            {t(`taskType.${task.task_type_key as TaskTypeKey}`)}
                          </span>
                          <span className="block font-medium">{task.title}</span>
                          <span className="block text-muted">{taskMeta(task, t)}</span>
                          {status !== "pending" && (
                            <span className={`mt-1 block font-medium ${STATUS_STYLE[status]}`}>
                              {STATUS_MARK[status]} {t(`cal.status.${status}`)}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className={STATUS_STYLE[status]}>
                          {STATUS_MARK[status]} {task.title}
                        </span>
                      )}
                    </button>
                  ))}
                  {view === "week" && future && (
                    <div className="mt-auto flex flex-col gap-1">
                      {covering.map((k) => (
                        <AddMenu
                          key={k}
                          label={covering.length > 1 ? `+ ${t(`domain.${k}`)}` : undefined}
                          types={typesOf(k)}
                          templates={taskTemplates.filter((x) => x.domain_key === k)}
                          onPick={(type) => newTask(d, k, type)}
                          onTemplate={(tpl) => newTask(d, k, tpl.task_type_key as BuilderTaskType, tpl)}
                        />
                      ))}
                      {covering.length === 0 && (
                        <button
                          onClick={() => setPanel({ kind: "start", date: key, domain: domains[0] })}
                          className="w-full rounded-md py-1 text-xs text-muted hover:bg-soft"
                        >
                          {t("cal.startHere")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Alışkanlıklar */}
          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h3 className="flex-1 text-sm font-semibold">{t("web.tab.habits")}</h3>
              {domains.map((k) => (
                <button
                  key={k}
                  className="text-sm font-medium underline"
                  onClick={() => setPanel({ kind: "habit", domain: k, habit: { title: "", frequency: "daily", show_streak: true, client_can_edit_target: false } })}
                >
                  {domains.length > 1 ? `${t("b.addHabit")} · ${t(`domain.${k}`)}` : t("b.addHabit")}
                </button>
              ))}
            </div>
            {habits.length === 0 ? (
              <p className="text-sm text-muted">{t("b.noHabits")}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {habits.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => setPanel({ kind: "habit", domain: h.domain_key as DomainKey, habit: h })}
                    className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-sm hover:bg-soft"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color(h.domain_key) }} />
                    {h.title}
                    <span className="text-muted">
                      · {t(`freq.${h.frequency}`)}
                      {h.target ? ` · ${h.target}${h.unit ? " " + h.unit : ""}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sağ panel */}
        {panel && (
          <div className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto">
            {panel.kind === "task" && (
              <div className="flex flex-col gap-2">
                <p className="px-1 text-xs text-muted">{dayFmt.format(parse(panel.date))}</p>
                <TaskPanel
                  key={`${panel.draft.id ?? "new"}-${panel.date}-${panel.draft.task_type_key}`}
                  draft={panel.draft}
                  exercises={exercises}
                  pending={pending}
                  color={color(panel.domain)}
                  onClose={() => setPanel(null)}
                  onSave={(d) => run(() => saveTask({ ...d, program_id: panel.programId }, path), () => setPanel(null))}
                  onDelete={panel.draft.id ? () => run(() => deleteTask(panel.draft.id!, path), () => setPanel(null)) : undefined}
                  onCopy={panel.draft.id ? (day) => run(() => copyTask(panel.draft.id!, day, path)) : undefined}
                  onSaveTemplate={(d) =>
                    start(async () => {
                      setError(null);
                      const r = await saveTaskTemplate({
                        domain_key: panel.domain,
                        task_type_key: d.task_type_key,
                        title: d.title,
                        payload: d.payload,
                        options: d.options,
                        client_note: d.client_note || null,
                      });
                      if (r.error) setError(r.error);
                      else setNotice(t("tpl.savedTask"));
                    })
                  }
                />
              </div>
            )}
            {panel.kind === "start" && (
              <StartPanel
                key={`${panel.date}-${panel.domain}`}
                date={panel.date}
                domain={panel.domain}
                domains={domains}
                templates={programTemplates}
                pending={pending}
                onClose={() => setPanel(null)}
                onStart={(v) =>
                  run(
                    () => startProgram({ coachingId, path, ...v }),
                    () => {
                      setPanel(null);
                      go(parse(v.startDate));
                    },
                  )
                }
              />
            )}
            {panel.kind === "program" && panelProgram && (
              <ProgramPanel
                key={panelProgram.id}
                program={panelProgram}
                pending={pending}
                onClose={() => setPanel(null)}
                onSave={(meta) => run(() => updateProgramMeta(panelProgram.id, meta, path))}
                onTemplate={() =>
                  start(async () => {
                    setError(null);
                    const r = await saveProgramAsTemplate(panelProgram.id);
                    if (r.error) setError(r.error);
                    else setNotice(t("tpl.savedProgram"));
                  })
                }
                onEnd={() => {
                  const pos = programDay(panelProgram.start_date!, panelProgram.weeks, new Date());
                  const started = parse(panelProgram.start_date!) <= parse(today);
                  if (!confirm(started ? t("cal.endConfirm", { name: panelProgram.name }) : t("cal.deleteConfirm", { name: panelProgram.name }))) return;
                  run(() => endProgram(panelProgram.id, started ? (pos?.week ?? panelProgram.weeks) : null, path), () => setPanel(null));
                }}
              />
            )}
            {panel.kind === "habit" && (
              <HabitPanel
                key={panel.habit.id ?? `new-${panel.domain}`}
                habit={panel.habit}
                pending={pending}
                onClose={() => setPanel(null)}
                onSave={(h) =>
                  run(
                    () =>
                      saveHabit(
                        {
                          ...h,
                          coaching_id: coachingId,
                          client_id: clientId,
                          program_id: programOn(programs, panel.domain)?.id ?? null,
                          domain_key: panel.domain,
                        },
                        path,
                      ),
                    () => setPanel(null),
                  )
                }
                onDelete={panel.habit.id ? () => run(() => deleteHabit(panel.habit.id!, path), () => setPanel(null)) : undefined}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StartPanel({
  date,
  domain: initialDomain,
  domains,
  templates,
  pending,
  onClose,
  onStart,
}: {
  date: string;
  domain: DomainKey;
  domains: DomainKey[];
  templates: { id: string; name: string; weeks: number; domain_key: string }[];
  pending: boolean;
  onClose: () => void;
  onStart: (v: { domain: string; name: string; weeks: number; startDate: string; templateId: string | null }) => void;
}) {
  const { t } = useI18n();
  const [domain, setDomain] = useState<DomainKey>(initialDomain);
  const [templateId, setTemplateId] = useState("");
  const [name, setName] = useState("");
  const [weeks, setWeeks] = useState(4);
  const [startDate, setStartDate] = useState(date);
  const options = templates.filter((x) => x.domain_key === domain);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("cal.startProgram")}</p>
        <button onClick={onClose} className="text-muted hover:text-ink" aria-label={t("common.close")}>
          ✕
        </button>
      </div>
      {domains.length > 1 && (
        <Label text={t("tpl.domain")}>
          <select className={inputCls} value={domain} onChange={(e) => { setDomain(e.target.value as DomainKey); setTemplateId(""); }}>
            {domains.map((k) => (
              <option key={k} value={k}>
                {t(`domain.${k}`)}
              </option>
            ))}
          </select>
        </Label>
      )}
      <Label text={t("cal.source")}>
        <select
          className={inputCls}
          value={templateId}
          onChange={(e) => {
            const tpl = options.find((x) => x.id === e.target.value);
            setTemplateId(e.target.value);
            if (tpl) {
              setName(tpl.name);
              setWeeks(tpl.weeks);
            }
          }}
        >
          <option value="">{t("cal.sourceEmpty")}</option>
          {options.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {t("tpl.weeksN", { n: x.weeks })}
            </option>
          ))}
        </select>
      </Label>
      <Label text={t("b.programName")}>
        <input className={inputCls} value={name} placeholder={domain === "fitness" ? t("b.namePhFitness") : t("b.namePhNutrition")} onChange={(e) => setName(e.target.value)} />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text={t("b.startDate")}>
          <input className={inputCls} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Label>
        <Label text={t("b.weeks")}>
          <input className={inputCls} type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(Number(e.target.value) || 1)} />
        </Label>
      </div>
      <p className="text-xs text-muted">{t("cal.startHint")}</p>
      <button
        disabled={pending || !startDate}
        onClick={() => onStart({ domain, name, weeks, startDate, templateId: templateId || null })}
        className="self-start rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? t("common.saving") : t("cal.startShort")}
      </button>
    </div>
  );
}

function ProgramPanel({
  program,
  pending,
  onClose,
  onSave,
  onTemplate,
  onEnd,
}: {
  program: CalProgram;
  pending: boolean;
  onClose: () => void;
  onSave: (meta: { name: string; weeks: number }) => void;
  onTemplate: () => void;
  onEnd: () => void;
}) {
  const { t, intl } = useI18n();
  const [name, setName] = useState(program.name);
  const [weeks, setWeeks] = useState(program.weeks);
  const fmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "long", year: "numeric" });
  const started = program.start_date! <= localDate();
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: DOMAINS[program.domain_key as DomainKey]?.color }} />
          {t(`domain.${program.domain_key as DomainKey}`)} · {t("cal.program")}
        </p>
        <button onClick={onClose} className="text-muted hover:text-ink" aria-label={t("common.close")}>
          ✕
        </button>
      </div>
      <Label text={t("b.programName")}>
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
      </Label>
      <Label text={t("b.weeks")}>
        <input className={`${inputCls} w-24`} type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(Number(e.target.value) || 1)} />
      </Label>
      <p className="text-sm text-muted">
        {fmt.format(parse(program.start_date!))} – {fmt.format(programEnd({ ...program, weeks }))}
      </p>
      <p className="text-xs text-muted">{t("cal.weeksHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={pending || (name === program.name && weeks === program.weeks)}
          onClick={() => onSave({ name, weeks })}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? t("common.saving") : t("common.save")}
        </button>
        <button disabled={pending} onClick={onTemplate} className="text-sm underline disabled:opacity-50">
          {t("tpl.saveProgram")}
        </button>
        <button disabled={pending} onClick={onEnd} className="ml-auto text-sm text-red-600 underline disabled:opacity-50">
          {started ? t("cal.end") : t("cal.delete")}
        </button>
      </div>
    </div>
  );
}
