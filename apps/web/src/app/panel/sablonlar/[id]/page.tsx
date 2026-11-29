import { DOMAINS, localizedName, type DomainKey, type ProgramRepeat } from "@alaris/shared";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/ui";
import { requireCoach } from "@/lib/coach";
import { getT } from "@/lib/i18n";
import { Builder } from "@/app/panel/danisan/[coachingId]/program/[domain]/builder";

async function Content({ params }: { params: PageProps<"/panel/sablonlar/[id]">["params"] }) {
  const { id } = await params;
  const { t, locale } = await getT();
  const { supabase, userId } = await requireCoach();
  const { data: program } = await supabase
    .from("programs")
    .select("id, name, weeks, start_date, repeat, status, domain_key")
    .eq("id", id)
    .eq("coach_id", userId)
    .eq("is_template", true)
    .maybeSingle();
  if (!program) notFound();
  const d = DOMAINS[program.domain_key as DomainKey];

  const [{ data: tasks }, { data: exercises }, { data: taskTemplates }, { data: coachings }] = await Promise.all([
    supabase
      .from("program_tasks")
      .select("id, week_no, day_of_week, task_type_key, title, payload, options, client_note, sort_order")
      .eq("program_id", program.id)
      .order("week_no")
      .order("sort_order")
      .order("created_at"),
    supabase.from("exercises").select("id, name, name_i18n").order("name"),
    supabase
      .from("task_templates")
      .select("id, task_type_key, title, payload, options, client_note")
      .eq("domain_key", program.domain_key)
      .order("title"),
    supabase
      .from("coachings")
      .select("id, client:profiles!coachings_client_id_fkey(full_name), coaching_domains!inner(domain_key)")
      .eq("coach_id", userId)
      .neq("status", "ended")
      .eq("coaching_domains.domain_key", program.domain_key),
  ]);

  return (
    <div className="flex w-full flex-col gap-6 px-8 py-8">
      <PageHeader
        crumb={
          <Link href="/panel/sablonlar" className="hover:underline">
            {t("nav.templates")}
          </Link>
        }
        title={
          <span className="flex items-center gap-3">
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: d?.color }} />
            {program.name}
            <span className="rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted">{t("tpl.badge")}</span>
          </span>
        }
      />
      <Builder
        key={program.id}
        mode="template"
        path={`/panel/sablonlar/${program.id}`}
        coachingId=""
        clientId=""
        clientName=""
        domain={program.domain_key as DomainKey}
        program={{ ...program, repeat: program.repeat as ProgramRepeat }}
        tasks={tasks ?? []}
        habits={[]}
        exercises={(exercises ?? []).map((e) => ({ id: e.id, name: localizedName(e, locale) }))}
        templates={taskTemplates ?? []}
        assignTo={(coachings ?? []).map((c) => ({ id: c.id, name: c.client?.full_name || t("common.unnamed") }))}
      />
    </div>
  );
}

export default function Page({ params }: PageProps<"/panel/sablonlar/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}
