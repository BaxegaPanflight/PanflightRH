-- Fase 7 — Turnover por IA (RF-38, RF-39, RS-32, RS-33)
-- Gravação só pela Edge Function (service role); leitura conforme RLS já existente.
revoke insert, update, delete on public.turnover_analysis_runs, public.turnover_risk_scores, public.team_turnover_snapshots from authenticated, anon;
create unique index if not exists uq_team_turnover_snapshots_team_period on public.team_turnover_snapshots (team_id, period_month);

-- Métricas determinísticas por equipe no mês (headcount no fim do mês, admissões, desligamentos, taxa %)
create or replace function public.refresh_turnover_snapshots(_period_month date default date_trunc('month', current_date - 1)::date, _run_id uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare m0 date := date_trunc('month', _period_month)::date; m1 date := (date_trunc('month', _period_month) + interval '1 month - 1 day')::date; n int;
begin
  if auth.uid() is not null and not (public.is_full_access() or public.is_hr()) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  insert into public.team_turnover_snapshots (run_id, team_id, period_month, headcount, hires, terminations, turnover_rate, avg_risk_score)
  select _run_id, t.id, m0,
    count(*) filter (where e.hire_date <= m1 and (e.termination_date is null or e.termination_date > m1)),
    count(*) filter (where e.hire_date between m0 and m1),
    count(*) filter (where e.termination_date between m0 and m1),
    round(100.0 * count(*) filter (where e.termination_date between m0 and m1)
      / nullif((count(*) filter (where e.hire_date <= m0 and (e.termination_date is null or e.termination_date >= m0))
              + count(*) filter (where e.hire_date <= m1 and (e.termination_date is null or e.termination_date > m1))) / 2.0, 0), 2),
    (select round(avg(s.risk_score), 1) from public.turnover_risk_scores s where s.team_id = t.id
       and s.run_id = coalesce(_run_id, (select id from public.turnover_analysis_runs where status = 'done' order by run_at desc limit 1)))
  from public.teams t left join public.employees e on e.team_id = t.id
  group by t.id
  on conflict (team_id, period_month) do update set run_id = coalesce(excluded.run_id, team_turnover_snapshots.run_id),
    headcount = excluded.headcount, hires = excluded.hires, terminations = excluded.terminations,
    turnover_rate = excluded.turnover_rate, avg_risk_score = coalesce(excluded.avg_risk_score, team_turnover_snapshots.avg_risk_score);
  get diagnostics n = row_count;
  return n;
end; $$;

-- Dados pseudonimizados por colaborador ativo (sem nome, CPF, e-mail, endereço ou salário nominal). Só service role.
create or replace function public.turnover_features()
returns jsonb language sql stable security definer set search_path = public as $$
  with act as (
    select e.*, percent_rank() over (partition by e.job_position_id order by e.salary) as sal_pct
    from public.employees e where e.status in ('active', 'on_leave', 'pending_setup')
  ),
  team_stats as (
    select team_id,
      count(*) filter (where status in ('active', 'on_leave', 'pending_setup')) as headcount,
      count(*) filter (where termination_date >= current_date - 365) as exits_12m
    from public.employees where team_id is not null group by team_id
  ),
  h as (
    select employee_id,
      max(effective_date) filter (where event_type = 'promotion') as last_promo,
      count(*) filter (where event_type = 'promotion' and effective_date >= current_date - 365) as promos_12m,
      count(*) filter (where event_type = 'salary_change' and effective_date >= current_date - 365) as raises_12m,
      count(*) filter (where event_type = 'transfer' and effective_date >= current_date - 365) as transfers_12m,
      count(*) filter (where event_type = 'leave' and effective_date >= current_date - 365) as leaves_12m
    from public.employee_history group by employee_id
  ),
  tr as (
    select employee_id,
      count(*) filter (where status = 'overdue') as overdue,
      count(*) filter (where status = 'completed' and completed_at >= now() - interval '365 days') as done_12m,
      count(*) filter (where status in ('pending', 'in_progress')) as open
    from public.training_assignments group by employee_id
  )
  select jsonb_build_object(
    'employees', coalesce(jsonb_agg(jsonb_build_object(
      'employee_id', a.id, 'team_id', a.team_id,
      'tenure_months', (extract(year from age(current_date, a.hire_date)) * 12 + extract(month from age(current_date, a.hire_date)))::int,
      'age_band', case when a.birth_date is null then null when age(a.birth_date) < interval '25 years' then '<25'
        when age(a.birth_date) < interval '35 years' then '25-34' when age(a.birth_date) < interval '45 years' then '35-44' else '45+' end,
      'on_leave', a.status = 'on_leave',
      'months_since_last_promotion', case when h.last_promo is null then null else (extract(year from age(current_date, h.last_promo)) * 12 + extract(month from age(current_date, h.last_promo)))::int end,
      'promotions_12m', coalesce(h.promos_12m, 0), 'salary_changes_12m', coalesce(h.raises_12m, 0),
      'transfers_12m', coalesce(h.transfers_12m, 0), 'leaves_12m', coalesce(h.leaves_12m, 0),
      'salary_position_in_role', case when a.salary is null then null when a.sal_pct < 0.25 then 'bottom_quartile' when a.sal_pct < 0.75 then 'middle' else 'top_quartile' end,
      'trainings_overdue', coalesce(tr.overdue, 0), 'trainings_completed_12m', coalesce(tr.done_12m, 0), 'trainings_open', coalesce(tr.open, 0),
      'team_headcount', ts.headcount, 'team_exits_12m', ts.exits_12m
    )), '[]'::jsonb),
    'company_exit_reasons_24m', (select coalesce(jsonb_object_agg(r.name, r.n), '{}'::jsonb) from (
      select tr2.name, count(*) n from public.terminations t2 join public.termination_reasons tr2 on tr2.id = t2.termination_reason_id
      where t2.termination_date >= current_date - 730 group by tr2.name) r),
    'company_exits_by_tenure_24m', (select coalesce(jsonb_object_agg(b, n), '{}'::jsonb) from (
      select case when age(termination_date, hire_date) < interval '3 months' then '<3m' when age(termination_date, hire_date) < interval '1 year' then '3-12m'
        when age(termination_date, hire_date) < interval '3 years' then '1-3a' else '3a+' end b, count(*) n
      from public.employees where termination_date >= current_date - 730 group by 1) x)
  )
  from act a left join h on h.employee_id = a.id left join tr on tr.employee_id = a.id left join team_stats ts on ts.team_id = a.team_id;
$$;

revoke execute on function public.turnover_features() from anon, authenticated, public;
grant execute on function public.turnover_features() to service_role;
revoke execute on function public.refresh_turnover_snapshots(date, uuid) from anon, public;
grant execute on function public.refresh_turnover_snapshots(date, uuid) to authenticated, service_role;

-- Mensal: dia 1, 08:00 BRT (11:00 UTC) — mesmo segredo de cron do Vault
select cron.unschedule('analyze-turnover') where exists (select 1 from cron.job where jobname = 'analyze-turnover');
select cron.schedule('analyze-turnover', '0 11 1 * *', $job$
  select net.http_post(
    url := 'https://iipbgytvpffwnlapjmhv.supabase.co/functions/v1/analyze-turnover',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'epi_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 300000);
$job$);
