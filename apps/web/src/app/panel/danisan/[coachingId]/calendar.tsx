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
  type TFunction,
} from "@alaris/shared";
import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** "YYYY-MM" ya da bu ay. */
function monthOf(v: string | undefined) {
  const m = v && /^\d{4}-\d{2}$/.test(v) ? v : localDate().slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1);
}

const STATUS_STYLE: Record<string, string> = {
  done: "text-green-700",
  in_progress: "text-amber-700",
  missed: "text-red-700",
  pending: "text-ink-2",
};
const STATUS_MARK: Record<string, string> = { done: "✓", in_progress: "◐", missed: "✕", pending: "○" };

/** Danışanın tarihli takvimi: her günde o günün görevleri ve durumu (koç görünümü). */
export async function ClientCalendar({
  supabase,
  coachingId,
  baseHref,
  month: monthParam,
  t,
  intl,
}: {
  supabase: Supa;
  coachingId: string;
  baseHref: string;
  month?: string;
  t: TFunction;
  intl: string;
}) {
  const month = monthOf(monthParam);
  const gridStart = addDays(month, -((month.getDay() + 6) % 7));
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const gridEnd = addDays(last, 6 - ((last.getDay() + 6) % 7));
  const days: Date[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const from = localDate(gridStart);
  const to = localDate(gridEnd);
  const today = localDate();

  const [{ data: programs }, { data: instances }] = await Promise.all([
    supabase
      .from("programs")
      .select("id, name, status, domain_key, start_date, weeks, repeat, program_tasks(id, week_no, day_of_week, title, task_type_key, sort_order)")
      .eq("coaching_id", coachingId)
      .eq("status", "active"),
    supabase.from("task_instances").select("program_task_id, date, status").eq("coaching_id", coachingId).gte("date", from).lte("date", to),
  ]);
  const statusOf = new Map((instances ?? []).map((i) => [`${i.program_task_id}|${i.date}`, i.status as string]));
  const all = programs ?? [];
  const domains = [...new Set(all.map((p) => p.domain_key))];

  function tasksOn(d: Date) {
    const key = localDate(d);
    type St = "done" | "in_progress" | "missed" | "pending";
    const out: { id: string; title: string; type: string; domain: string; status: St; program: string }[] = [];
    for (const dom of domains) {
      const p = programOn(all, dom, d);
      if (!p?.start_date) continue;
      const pos = programDay(p.start_date, activeWeeks(p.repeat as ProgramRepeat, p.weeks), d);
      if (!pos) continue;
      for (const x of tasksForDay(p.program_tasks, pos.week, pos.dayOfWeek).sort((a, b) => a.sort_order - b.sort_order)) {
        const s = statusOf.get(`${x.id}|${key}`);
        const status: St = s === "done" ? "done" : s === "in_progress" ? "in_progress" : key < today ? "missed" : "pending";
        out.push({ id: x.id, title: x.title, type: x.task_type_key, domain: dom, status, program: p.name });
      }
    }
    return out;
  }

  const prev = new Date(month.getFullYear(), month.getMonth() - 1, 1);
  const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const monthFmt = new Intl.DateTimeFormat(intl, { month: "long", year: "numeric" });
  const weekdayFmt = new Intl.DateTimeFormat(intl, { weekday: "short" });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Link href={`${baseHref}&ay=${ym(prev)}`} className="rounded-lg border border-line bg-surface px-3 py-1 text-sm hover:bg-soft">
          ‹
        </Link>
        <h3 className="min-w-40 text-center font-display text-lg font-semibold capitalize">{monthFmt.format(month)}</h3>
        <Link href={`${baseHref}&ay=${ym(next)}`} className="rounded-lg border border-line bg-surface px-3 py-1 text-sm hover:bg-soft">
          ›
        </Link>
        <Link href={baseHref} className="text-sm underline">
          {t("cal.thisMonth")}
        </Link>
        <span className="ml-auto flex gap-3 text-xs text-muted">
          {(["done", "in_progress", "missed", "pending"] as const).map((s) => (
            <span key={s} className={STATUS_STYLE[s]}>
              {STATUS_MARK[s]} {t(`cal.status.${s}`)}
            </span>
          ))}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-xs">
        {days.slice(0, 7).map((d) => (
          <p key={d.getDay()} className="px-1 font-semibold text-muted">
            {weekdayFmt.format(d)}
          </p>
        ))}
        {days.map((d) => {
          const key = localDate(d);
          const inMonth = d.getMonth() === month.getMonth();
          const list = tasksOn(d);
          return (
            <div
              key={key}
              className={`flex min-h-24 flex-col gap-1 rounded-lg border p-1.5 ${key === today ? "border-ink" : "border-line"} ${inMonth ? "bg-surface" : "bg-page opacity-60"}`}
            >
              <span className={`text-[11px] font-semibold ${key === today ? "text-ink" : "text-muted"}`}>{d.getDate()}</span>
              {list.map((x) => (
                <span
                  key={x.id}
                  title={`${x.program} · ${t(`taskType.${x.type as TaskTypeKey}`)} · ${t(`cal.status.${x.status}`)}`}
                  className={`flex items-center gap-1 truncate rounded border-l-2 bg-page px-1 py-0.5 ${STATUS_STYLE[x.status]}`}
                  style={{ borderLeftColor: DOMAINS[x.domain as DomainKey]?.color }}
                >
                  <span>{STATUS_MARK[x.status]}</span>
                  <span className="truncate">{x.title}</span>
                </span>
              ))}
            </div>
          );
        })}
      </div>
      {all.length === 0 && <p className="text-sm text-muted">{t("cal.noProgram")}</p>}
    </div>
  );
}
