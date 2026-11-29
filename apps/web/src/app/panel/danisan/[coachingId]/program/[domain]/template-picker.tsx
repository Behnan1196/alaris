"use client";

import { useState, useTransition } from "react";
import { assignTemplate } from "@/app/panel/program-actions";
import { useI18n } from "@/components/i18n";

/** Boş program ekranında: bir program şablonunun kopyasıyla başla. */
export function TemplatePicker({
  coachingId,
  templates,
}: {
  coachingId: string;
  templates: { id: string; name: string; weeks: number }[];
}) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm font-semibold">{t("tpl.startFromTemplate")}</p>
      <ul className="flex flex-col divide-y divide-line-soft">
        {templates.map((tpl) => (
          <li key={tpl.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex-1">
              {tpl.name} <span className="text-muted">· {t("tpl.weeksN", { n: tpl.weeks })}</span>
            </span>
            <button
              disabled={pending}
              className="rounded-lg border border-line px-3 py-1 font-medium hover:bg-soft disabled:opacity-50"
              onClick={() =>
                start(async () => {
                  const r = await assignTemplate(tpl.id, coachingId);
                  if (r?.error) setError(r.error);
                })
              }
            >
              {t("tpl.use")}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
