// Dış video bağlantılarını çözer: hangi oynatıcıyla, hangi adresle oynatılacağı.

export type VideoSource =
  | { kind: "youtube"; id: string; embedUrl: string; thumbnail: string }
  | { kind: "vimeo"; id: string; embedUrl: string }
  | { kind: "stream"; src: string } // HLS (.m3u8): Cloudflare Stream vb.
  | { kind: "file"; src: string }; // doğrudan MP4/MOV

/** Bağlantıyı çözer; desteklenmiyorsa null. */
export function parseVideoUrl(raw: string | null | undefined): VideoSource | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");

  // YouTube: watch?v=, youtu.be/, shorts/, embed/
  let yt: string | null = null;
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    yt = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] ?? null;
  } else if (host === "youtu.be") {
    yt = u.pathname.slice(1, 12) || null;
  }
  if (yt && /^[\w-]{11}$/.test(yt)) {
    // Sessiz, döngülü, satır içi oynatma; kontrol düğmeleri ve ilgili videolar en aza indirilir.
    const params = `autoplay=1&mute=1&loop=1&playlist=${yt}&playsinline=1&controls=0&rel=0&modestbranding=1`;
    return {
      kind: "youtube",
      id: yt,
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}?${params}`,
      thumbnail: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
    };
  }

  // Vimeo
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.match(/(\d{6,})/)?.[1];
    if (id) return { kind: "vimeo", id, embedUrl: `https://player.vimeo.com/video/${id}?background=1&autoplay=1&loop=1&muted=1` };
  }

  // Cloudflare Stream: .../<uid>/iframe, .../<uid>/watch, videodelivery.net/<uid> -> HLS bildirimi
  if (host.endsWith("cloudflarestream.com") || host === "videodelivery.net" || host === "iframe.videodelivery.net") {
    const uid = u.pathname.match(/([a-f0-9]{32})/)?.[1];
    if (uid) {
      const base = host === "iframe.videodelivery.net" ? "videodelivery.net" : host;
      return { kind: "stream", src: `https://${base}/${uid}/manifest/video.m3u8` };
    }
  }

  const path = u.pathname.toLowerCase();
  if (path.endsWith(".m3u8")) return { kind: "stream", src: u.toString() };
  if (/\.(mp4|mov|m4v|webm)$/.test(path)) return { kind: "file", src: u.toString() };
  return null;
}
