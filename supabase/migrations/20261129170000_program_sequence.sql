-- Programlar arka arkaya planlanabilir: bir alanda birden çok aktif (gönderilmiş) program olabilir;
-- bir günde geçerli olan, o güne kadar başlamış en son programdır (uygulama tarafı: programOn).
-- Aynı gün başlayan iki aktif program olamaz.
drop index if exists public.programs_one_active_per_domain;
create unique index programs_one_active_per_start
  on public.programs (coaching_id, domain_key, start_date)
  where status = 'active';
