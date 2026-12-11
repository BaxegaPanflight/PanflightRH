-- Fase 8 — Painéis gerenciais (RF-40 a RF-42, RS-34)
-- Tudo com security_invoker / SECURITY INVOKER: cada perfil só agrega o que o RLS já deixa ver.

create or replace view public.v_employee_epi_status with (security_invoker = true) as
select e.id as employee_id, e.team_id,
  count(d.id) filter (where d.status = 'active') as active,
  count(d.id) filter (where d.status = 'active' and d.expires_at < current_date) as expired,
  count(d.id) filter (where d.status = 'active' and d.expires_at between current_date and current_date + 30) as expiring_30d
from public.employees e left join public.epi_deliveries d on d.employee_id = e.id
where e.status <> 'terminated'
group by e.id, e.team_id;

create or replace view public.v_training_compliance with (security_invoker = true) as
select e.id as employee_id, e.team_id,
  count(a.id) as assigned,
  count(a.id) filter (where a.status = 'completed') as completed,
  count(a.id) filter (where a.status = 'overdue') as overdue,
  count(a.id) filter (where a.status in ('pending', 'in_progress')) as open
from public.employees e left join public.training_assignments a on a.employee_id = e.id
where e.status <> 'terminated'
group by e.id, e.team_id;

create or replace view public.v_hr_kpis with (security_invoker = true) as
select
  count(*) filter (where status in ('active', 'on_leave', 'pending_setup')) as headcount,
  count(*) filter (where status = 'on_leave') as on_leave,
  count(*) filter (where status = 'pending_setup') as pending_setup,
  count(*) filter (where hire_date >= date_trunc('month', current_date)) as hires_this_month,
  count(*) filter (where termination_date >= date_trunc('month', current_date)) as terminations_this_month
from public.employees;

-- Indicadores com filtros de período, setor e equipe
create or replace function public.get_dashboard_kpis(
  _from date default (date_trunc('month', current_date) - interval '11 months')::date,
  _to date default current_date,
  _department_id uuid default null,
  _team_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare r jsonb; v_dept uuid := coalesce(_department_id, (select department_id from public.teams where id = _team_id)); f date := date_trunc('month', coalesce(_from, current_date))::date; t date := coalesce(_to, current_date);
begin
  if t < f then raise exception 'Período inválido'; end if;
  if f < (t - interval '36 months') then f := date_trunc('month', t - interval '36 months')::date; end if;

  with emp as (
    select e.* from public.employees e left join public.teams tm on tm.id = e.team_id
    where (_team_id is null or e.team_id = _team_id) and (_department_id is null or tm.department_id = _department_id)
  ),
  months as (select generate_series(f, date_trunc('month', t)::date, interval '1 month')::date as m0),
  series as (
    select m.m0,
      count(e.id) filter (where e.hire_date <= (m.m0 + interval '1 month - 1 day')::date and (e.termination_date is null or e.termination_date > (m.m0 + interval '1 month - 1 day')::date)) as headcount,
      count(e.id) filter (where e.hire_date between m.m0 and (m.m0 + interval '1 month - 1 day')::date) as hires,
      count(e.id) filter (where e.termination_date between m.m0 and (m.m0 + interval '1 month - 1 day')::date) as terminations
    from months m cross join emp e group by m.m0
  ),
  reasons as (
    select coalesce(tr.name, 'Não informado') as reason, count(*) as n
    from emp e join public.terminations x on x.employee_id = e.id left join public.termination_reasons tr on tr.id = x.termination_reason_id
    where x.termination_date between f and t group by 1
  ),
  by_team as (
    select e.team_id, count(*) filter (where e.status <> 'terminated') as headcount,
      count(*) filter (where e.termination_date between f and t) as terminations,
      count(*) filter (where e.hire_date between f and t) as hires
    from emp e group by e.team_id
  ),
  tr as (
    select count(*) as assigned, count(*) filter (where a.status = 'completed') as completed,
      count(*) filter (where a.status = 'overdue') as overdue, count(*) filter (where a.status in ('pending', 'in_progress')) as open
    from public.training_assignments a join emp e on e.id = a.employee_id where e.status <> 'terminated'
  ),
  epi as (
    select count(*) filter (where d.status = 'active') as active,
      count(*) filter (where d.status = 'active' and d.expires_at < current_date) as expired,
      count(*) filter (where d.status = 'active' and d.expires_at between current_date and current_date + 30) as expiring_30d,
      count(*) filter (where d.delivered_at between f and t) as delivered_period
    from public.epi_deliveries d join emp e on e.id = d.employee_id
  ),
  risk as (
    select s.risk_level, count(*) as n from public.turnover_risk_scores s join emp e on e.id = s.employee_id
    where s.run_id = (select id from public.turnover_analysis_runs where status = 'done' order by run_at desc limit 1)
    group by s.risk_level
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', f, 'to', t),
    'headcount', (select count(*) from emp where status in ('active', 'on_leave', 'pending_setup')),
    'on_leave', (select count(*) from emp where status = 'on_leave'),
    'hires', (select count(*) from emp where hire_date between f and t),
    'terminations', (select count(*) from emp where termination_date between f and t),
    'avg_headcount', (select round(avg(headcount), 1) from series),
    'series', (select coalesce(jsonb_agg(jsonb_build_object('month', m0, 'headcount', headcount, 'hires', hires, 'terminations', terminations,
        'turnover_rate', round(100.0 * terminations / nullif(headcount + terminations, 0), 2)) order by m0), '[]') from series),
    'termination_reasons', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'n', n) order by n desc), '[]') from reasons),
    'by_team', (select coalesce(jsonb_agg(jsonb_build_object('team_id', team_id, 'headcount', headcount, 'hires', hires, 'terminations', terminations)), '[]') from by_team),
    'trainings', (select to_jsonb(tr) from tr),
    'epi', (select to_jsonb(epi) from epi),
    'turnover_risk', (select coalesce(jsonb_object_agg(risk_level, n), '{}') from risk),
    'recruitment', jsonb_build_object(
      'open_jobs', (select count(*) from public.job_openings j where j.status = 'open' and (v_dept is null or j.department_id = v_dept)),
      'in_progress', (select count(*) from public.candidate_applications ca join public.job_openings j on j.id = ca.job_opening_id
                     where ca.stage in ('received', 'screened', 'interview', 'approved') and (v_dept is null or j.department_id = v_dept)))
  ) into r;
  -- turnover do período = desligamentos / headcount médio
  r := r || jsonb_build_object('turnover_rate', round(100.0 * (r->>'terminations')::numeric / nullif((r->>'avg_headcount')::numeric, 0), 2));
  return r;
end; $$;

revoke execute on function public.get_dashboard_kpis(date, date, uuid, uuid) from anon, public;
grant execute on function public.get_dashboard_kpis(date, date, uuid, uuid) to authenticated;
grant select on public.v_employee_epi_status, public.v_training_compliance, public.v_hr_kpis to authenticated;
revoke all on public.v_employee_epi_status, public.v_training_compliance, public.v_hr_kpis from anon;
