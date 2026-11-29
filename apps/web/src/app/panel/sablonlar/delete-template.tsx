"use client";

import { useTransition } from "react";
import { deleteProgramTemplate, deleteTaskTemplate } from "@/app/panel/program-actions";
import { useI18n } from "@/components/i18n";

export function DeleteTemplate({ kind, id, name }: { kind: "program" | "task"; id: string; name: string }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      className="text-sm text-red-600 underline disabled:opacity-50"
      onClick={() => {
        if (!confirm(t("tpl.deleteConfirm", { name }))) return;
        start(async () => {
          const r = kind === "program" ? await deleteProgramTemplate(id) : await deleteTaskTemplate(id);
          if (r.error) alert(r.error);
        });
      }}
    >
      {t("common.remove")}
    </button>
  );
}
