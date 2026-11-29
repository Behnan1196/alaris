-- Görev şablonları (ör. "Üst vücut A" antrenmanı, "1800 kcal" beslenme planı).
-- Koça özel; program oluşturucuda tek tıkla güne eklenir. Program şablonları ise
-- programs.is_template = true satırlarıdır (coaching_id boş).
create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coach_profiles (user_id) on delete cascade,
  domain_key text not null references public.domains (key),
  task_type_key text not null references public.task_types (key),
  title text not null check (length(trim(title)) > 0),
  payload jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  client_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (domain_key, task_type_key) references public.domain_task_types (domain_key, task_type_key)
);

create index task_templates_coach on public.task_templates (coach_id, domain_key);

alter table public.task_templates enable row level security;
grant select, insert, update, delete on public.task_templates to authenticated;

create policy "koç kendi şablonlarını yönetir" on public.task_templates for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
