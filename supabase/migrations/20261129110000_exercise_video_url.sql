-- Hareket videosu için dış bağlantı (YouTube, Cloudflare Stream, Vimeo, doğrudan MP4/HLS).
-- Yüklenen dosyalar video_paths'te kalır; ikisi de varsa uygulama bağlantıyı önceler.
alter table public.exercises add column video_url text
  check (video_url is null or video_url ~* '^https://');
