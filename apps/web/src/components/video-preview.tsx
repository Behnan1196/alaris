"use client";

import { parseVideoUrl } from "@alaris/shared";
import { useI18n } from "./i18n";

/** Hareket videosu bağlantısının küçük önizlemesi (YouTube/Vimeo gömülü, MP4 yerel oynatıcı). */
export function VideoPreview({ url }: { url: string | null | undefined }) {
  const { t } = useI18n();
  if (!url?.trim()) return null;
  const v = parseVideoUrl(url);
  if (!v) return <p className="text-xs text-red-700">{t("video.unsupported")}</p>;
  const box = "aspect-video w-full overflow-hidden rounded-lg bg-black";
  if (v.kind === "youtube" || v.kind === "vimeo") {
    return (
      <iframe
        className={box}
        src={v.embedUrl}
        title={t("video.preview")}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    );
  }
  if (v.kind === "file") return <video className={box} src={v.src} autoPlay muted loop playsInline />;
  // HLS: Safari dışındaki tarayıcılar doğrudan oynatamaz; uygulamada oynar.
  return <p className="text-xs text-muted">{t("video.streamOk")}</p>;
}
