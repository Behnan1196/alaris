import { DOMAINS, type DomainKey, type TaskTypeKey } from "@alaris/shared";
import Link from "next/link";
import { Suspense } from "react";
import { Button, Card, Field, Loading, PageBody, PageHeader } from "@/components/ui";
import { requireCoach } from "@/lib/coach";
import { getT } from "@/lib/i18n";
import { createTemplateProgram } from "@/app/panel/program-actions";
import { DeleteTemplate } from "./delete-template";

async function Content() {
  const { supabase, userId, domainKeys } = await requireCoach();
  const { t } = await getT();
  const [{ data: programs }, { data: tasks }] = await Promise.all([
    supabase
      .from("programs")
      .select("id, name, weeks, domain_key, program_tasks(count)")
      .eq("coach_id", userId)
      .eq("is_template", true)
      .order("name"),
    supabase.from("task_templates").select("id, title, domain_key, task_type_key").order("title"),
  ]);
  const dot = (k: string) => (
    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: DOMAINS[k as DomainKey]?.color }} />
  );

  return (
    <PageBody>
      <PageHeader crumb={t("nav.templates")} title={t("tpl.title")} />
      <p className="-mt-3 text-sm text-muted">{t("tpl.hint")}</p>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card title={t("tpl.programs")}>
          {!programs?.length ? (
            <p className="text-sm text-muted">{t("tpl.noPrograms")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line-soft">
              {programs.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
                  {dot(p.domain_key)}
                  <Link href={`/panel/sablonlar/${p.id}`} className="flex-1 font-medium hover:underline">
                    {p.name}
                  </Link>
                  <span className="text-muted">
                    {t(`domain.${p.domain_key as DomainKey}`)} · {t("tpl.weeksN", { n: p.weeks })} ·{" "}
                    {t("tpl.tasksN", { n: (p.program_tasks as unknown as { count: number }[])[0]?.count ?? 0 })}
                  </span>
                  <DeleteTemplate kind="program" id={p.id} name={p.name} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t("tpl.new")}>
          <form action={createTemplateProgram} className="flex flex-col gap-3">
            <Field label={t("b.programName")} name="name" placeholder={t("b.namePhFitness")} required />
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("tpl.domain")}
              <select name="domain_key" className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal">
                {domainKeys.map((k) => (
                  <option key={k} value={k}>
                    {t(`domain.${k as DomainKey}`)}
                  </option>
                ))}
              </select>
            </label>
            <Field label={t("b.weeks")} name="weeks" type="number" min={1} max={52} defaultValue={4} required />
            <Button type="submit">{t("tpl.create")}</Button>
          </form>
        </Card>
      </div>

      <Card title={t("tpl.tasks")}>
        <p className="mb-3 text-sm text-muted">{t("tpl.tasksHint")}</p>
        {!tasks?.length ? (
          <p className="text-sm text-muted">{t("tpl.noTasks")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line-soft">
            {tasks.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
                {dot(x.domain_key)}
                <span className="flex-1 font-medium">{x.title}</span>
                <span className="text-muted">
                  {t(`domain.${x.domain_key as DomainKey}`)} · {t(`taskType.${x.task_type_key as TaskTypeKey}`)}
                </span>
                <DeleteTemplate kind="task" id={x.id} name={x.title} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PageBody>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Content />
    </Suspense>
  );
}
