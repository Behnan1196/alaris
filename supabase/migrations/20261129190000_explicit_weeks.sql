-- Danışan programlarında her hafta açıkça yazılır (koç takvimden gün gün düzenler).
-- Eski "1. hafta şablon, diğer haftalar onu kullanır" ve tekrar seçenekleri yalnız program
-- şablonlarında kalır. Mevcut aktif programlar dönüştürülür: kendi görevi olmayan haftalara
-- 1. haftanın görevleri kopyalanır, uzunluk tekrar seçeneğine göre hafta sayısına çevrilir.
with targets as (
  select p.id,
         case p.repeat when 'once' then 1 when 'four_weeks' then least(4, p.weeks) else p.weeks end as total
  from public.programs p
  where not p.is_template and p.coaching_id is not null and p.status in ('active', 'draft')
)
insert into public.program_tasks (program_id, week_no, day_of_week, task_type_key, title, payload, options, client_note, sort_order)
select t.program_id, g.w, t.day_of_week, t.task_type_key, t.title, t.payload, t.options, t.client_note, t.sort_order
from targets x
join public.program_tasks t on t.program_id = x.id and t.week_no = 1
cross join lateral generate_series(2, x.total) as g(w)
where not exists (
  select 1 from public.program_tasks o where o.program_id = x.id and o.week_no = g.w
);

update public.programs p
set weeks = case p.repeat when 'once' then 1 when 'four_weeks' then least(4, p.weeks) else p.weeks end,
    repeat = 'until_end'
where not p.is_template and p.coaching_id is not null and p.status in ('active', 'draft');

-- Programın kendisi değişince (ad, hafta sayısı) bildirim gitmesin: yalnız ilk gönderimde ya da
-- başlangıç tarihi değişince.
create or replace function private.on_program_sent()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active'
     and (old.status is distinct from 'active' or old.start_date is distinct from new.start_date) then
    perform private.notify('program', new.id::text || ':' || coalesce(new.start_date::text, ''));
  end if;
  return new;
end;
$$;
