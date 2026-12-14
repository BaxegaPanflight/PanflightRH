-- Candidatura pública: link "Trabalhe conosco" sem login. Gravação só pela Edge Function public-apply (service role).
alter table public.candidate_applications add column if not exists source text not null default 'rh' check (source in ('rh', 'site'));
alter table public.candidates add column if not exists privacy_consent_at timestamptz;

-- Controle de abuso (limite por IP); só o servidor lê/grava
create table if not exists public.public_application_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_public_application_attempts_ip on public.public_application_attempts (ip, created_at desc);
alter table public.public_application_attempts enable row level security;
revoke all on public.public_application_attempts from anon, authenticated;

-- Vagas abertas para a página pública: só campos de divulgação
create or replace function public.public_open_jobs()
returns table (id uuid, title text, department text, requirements text, desired_profile text, opened_at date)
language sql stable security definer set search_path = public as $$
  select j.id, j.title, d.name, j.requirements, j.desired_profile, j.opened_at
  from public.job_openings j left join public.departments d on d.id = j.department_id
  where j.status = 'open' order by j.opened_at desc nulls last, j.title;
$$;
revoke execute on function public.public_open_jobs() from public;
grant execute on function public.public_open_jobs() to anon, authenticated;

-- Limpeza diária das tentativas antigas
select cron.unschedule('purge-public-application-attempts') where exists (select 1 from cron.job where jobname = 'purge-public-application-attempts');
select cron.schedule('purge-public-application-attempts', '30 3 * * *', $$delete from public.public_application_attempts where created_at < now() - interval '7 days'$$);
