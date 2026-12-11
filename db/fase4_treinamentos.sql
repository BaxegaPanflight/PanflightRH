-- Fase 4 — Treinamentos (RS-18 a RS-22)

-- Curso de integração: atribuído automaticamente aos recém-admitidos
alter table public.courses add column if not exists is_onboarding boolean not null default false;
alter table public.courses add column if not exists onboarding_due_days int check (onboarding_due_days > 0);

-- Conteúdos enviados (vídeo/PDF): leitura para autenticados, escrita RH/TI
insert into storage.buckets (id, name, public, file_size_limit)
values ('training-content', 'training-content', false, 524288000)
on conflict (id) do nothing;
drop policy if exists "training_content_select" on storage.objects;
drop policy if exists "training_content_insert" on storage.objects;
drop policy if exists "training_content_delete" on storage.objects;
create policy "training_content_select" on storage.objects for select to authenticated using (bucket_id = 'training-content');
create policy "training_content_insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'training-content' and (public.has_role(auth.uid(), 'ti') or public.is_hr()));
create policy "training_content_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'training-content' and (public.has_role(auth.uid(), 'ti') or public.is_hr()));

-- Uma atribuição aberta por colaborador e curso (RS-19)
create unique index if not exists uq_training_assignments_open
  on public.training_assignments (employee_id, course_id) where status <> 'completed' and course_id is not null;

-- Funcionário não lê gabarito; tentativas só via RPC
revoke insert, update, delete on public.assessment_attempts from authenticated, anon;

-- ------------------------------------------------------------------ atribuição
-- Trilha vira uma atribuição por curso (com learning_path_id preenchido), para o player ser sempre por curso.
create or replace function public._assign_one(_employee_id uuid, _course_id uuid, _path_id uuid, _due date, _source text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; c record;
begin
  for c in
    select x.course_id from (
      select _course_id as course_id, 0 as position where _course_id is not null
      union all
      select lpc.course_id, lpc.position from public.learning_path_courses lpc where lpc.learning_path_id = _path_id
    ) x order by x.position
  loop
    insert into public.training_assignments (employee_id, course_id, learning_path_id, assigned_by, assignment_source, due_date)
    select _employee_id, c.course_id, _path_id, auth.uid(), _source, _due
    where exists (select 1 from public.courses where id = c.course_id and is_published)
    on conflict (employee_id, course_id) where status <> 'completed' and course_id is not null do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end; $$;
revoke execute on function public._assign_one(uuid, uuid, uuid, date, text) from anon, authenticated, public;

create or replace function public.assign_training(
  _target_type text, _target_id uuid, _course_id uuid default null, _learning_path_id uuid default null, _due_date date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; e record; v_source text;
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI podem atribuir treinamentos' using errcode = '42501';
  end if;
  if (_course_id is null) = (_learning_path_id is null) then raise exception 'Informe um curso ou uma trilha'; end if;
  v_source := case _target_type when 'employee' then 'individual' when 'job_position' then 'job_position'
                                when 'department' then 'department' else null end;
  if v_source is null then raise exception 'Alvo inválido: use employee, job_position ou department'; end if;
  for e in
    select emp.id from public.employees emp
    left join public.teams t on t.id = emp.team_id
    where emp.status in ('active', 'pending_setup', 'on_leave')
      and case _target_type when 'employee' then emp.id = _target_id
                            when 'job_position' then emp.job_position_id = _target_id
                            else t.department_id = _target_id end
  loop
    n := n + public._assign_one(e.id, _course_id, _learning_path_id, _due_date, v_source);
  end loop;
  return n;
end; $$;

create or replace function public.assign_onboarding_trainings(_employee_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; c record; v_hire date;
begin
  if auth.uid() is not null and not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI' using errcode = '42501';
  end if;
  select hire_date into v_hire from public.employees where id = _employee_id;
  for c in select id, onboarding_due_days from public.courses where is_onboarding and is_published loop
    n := n + public._assign_one(_employee_id, c.id, null,
      greatest(coalesce(v_hire, current_date), current_date) + coalesce(c.onboarding_due_days, 30), 'onboarding');
  end loop;
  return n;
end; $$;
grant execute on function public.assign_onboarding_trainings(uuid) to authenticated;

-- ------------------------------------------------------------------ execução
create or replace function public._can_act_on_assignment(_a public.training_assignments)
returns boolean language sql stable security definer set search_path = public as $$
  select _a.employee_id = public.current_employee_id() or public.has_role(auth.uid(), 'ti') or public.is_hr()
$$;

create or replace function public._issue_certificate(_assignment_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.training_assignments; v_validity int; v_id uuid;
begin
  select * into a from public.training_assignments where id = _assignment_id;
  select validity_months into v_validity from public.courses where id = a.course_id;
  update public.training_assignments set status = 'completed', progress_pct = 100, completed_at = now(),
    started_at = coalesce(started_at, now()) where id = _assignment_id;
  insert into public.certificates (assignment_id, employee_id, course_id, certificate_code, expires_at)
  values (a.id, a.employee_id, a.course_id, 'PF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
          case when v_validity is not null then (current_date + make_interval(months => v_validity))::date end)
  on conflict (assignment_id) do nothing
  returning id into v_id;
  return v_id;
end; $$;
revoke execute on function public._issue_certificate(uuid) from anon, authenticated, public;

create or replace function public.complete_module(_assignment_id uuid, _module_id uuid)
returns numeric language plpgsql security definer set search_path = public as $$
declare a public.training_assignments; v_total int; v_done int; v_pct numeric; v_has_assessment boolean;
begin
  select * into a from public.training_assignments where id = _assignment_id for update;
  if not found or not public._can_act_on_assignment(a) then raise exception 'Treinamento não encontrado'; end if;
  if a.status = 'completed' then return 100; end if;
  if not exists (select 1 from public.course_modules where id = _module_id and course_id = a.course_id) then
    raise exception 'Módulo não pertence a este curso';
  end if;
  insert into public.module_progress (assignment_id, module_id, completed_at) values (_assignment_id, _module_id, now())
  on conflict (assignment_id, module_id) do update set completed_at = coalesce(public.module_progress.completed_at, now());

  select count(*) into v_total from public.course_modules where course_id = a.course_id;
  select count(*) into v_done from public.module_progress mp join public.course_modules m on m.id = mp.module_id
    where mp.assignment_id = _assignment_id and m.course_id = a.course_id and mp.completed_at is not null;
  select exists (select 1 from public.assessments s where s.course_id = a.course_id and exists (select 1 from public.assessment_questions q where q.assessment_id = s.id))
    into v_has_assessment;
  -- com avaliação, os módulos valem até 90%; a avaliação aprovada conclui
  v_pct := round(100.0 * v_done / greatest(v_total, 1) * case when v_has_assessment then 0.9 else 1 end, 2);
  update public.training_assignments set progress_pct = v_pct, started_at = coalesce(started_at, now()),
    status = case when status = 'pending' then 'in_progress' else status end
  where id = _assignment_id;
  if v_done >= v_total and not v_has_assessment then perform public._issue_certificate(_assignment_id); v_pct := 100; end if;
  return v_pct;
end; $$;

-- Perguntas sem gabarito (RS-21)
create or replace function public.get_assessment_for_attempt(_assignment_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a public.training_assignments; s public.assessments; v_used int;
begin
  select * into a from public.training_assignments where id = _assignment_id;
  if not found or not public._can_act_on_assignment(a) then raise exception 'Treinamento não encontrado'; end if;
  select * into s from public.assessments where course_id = a.course_id;
  if not found then return null; end if;
  select count(*) into v_used from public.assessment_attempts where assignment_id = _assignment_id;
  return jsonb_build_object(
    'assessment_id', s.id, 'title', s.title, 'max_attempts', s.max_attempts, 'attempts_used', v_used,
    'passing_score', (select passing_score from public.courses where id = a.course_id),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'options', q.options) order by q.position, q.created_at)
                           from public.assessment_questions q where q.assessment_id = s.id), '[]'::jsonb));
end; $$;

-- Correção no servidor (RS-21). _answers: {"<question_id>": <índice da opção>}
create or replace function public.submit_assessment_attempt(_assignment_id uuid, _answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.training_assignments; s public.assessments; v_used int; v_total int; v_right int; v_score numeric;
        v_pass numeric; v_passed boolean; v_cert uuid; v_missing int;
begin
  select * into a from public.training_assignments where id = _assignment_id for update;
  if not found or not public._can_act_on_assignment(a) then raise exception 'Treinamento não encontrado'; end if;
  if a.status = 'completed' then raise exception 'Treinamento já concluído'; end if;
  select * into s from public.assessments where course_id = a.course_id;
  if not found then raise exception 'Este curso não tem avaliação'; end if;
  select count(*) into v_missing from public.course_modules m where m.course_id = a.course_id
    and not exists (select 1 from public.module_progress mp where mp.assignment_id = _assignment_id and mp.module_id = m.id and mp.completed_at is not null);
  if v_missing > 0 then raise exception 'Conclua todos os módulos antes da avaliação'; end if;
  select count(*) into v_used from public.assessment_attempts where assignment_id = _assignment_id;
  if v_used >= s.max_attempts then raise exception 'Limite de % tentativas atingido. Procure o RH.', s.max_attempts; end if;

  select count(*), count(*) filter (where (_answers ->> q.id::text)::int = q.correct_option)
    into v_total, v_right from public.assessment_questions q where q.assessment_id = s.id;
  if v_total = 0 then raise exception 'Avaliação sem perguntas'; end if;
  v_score := round(100.0 * v_right / v_total, 2);
  select passing_score into v_pass from public.courses where id = a.course_id;
  v_passed := v_score >= v_pass;

  insert into public.assessment_attempts (assignment_id, assessment_id, answers, score, passed)
  values (_assignment_id, s.id, _answers, v_score, v_passed);
  update public.training_assignments set started_at = coalesce(started_at, now()),
    status = case when status = 'pending' then 'in_progress' else status end where id = _assignment_id;
  if v_passed then v_cert := public._issue_certificate(_assignment_id); end if;
  return jsonb_build_object('score', v_score, 'passed', v_passed, 'passing_score', v_pass,
    'attempts_left', s.max_attempts - v_used - 1, 'certificate_id', v_cert);
end; $$;

-- RH libera nova tentativa (apaga as tentativas reprovadas)
create or replace function public.reset_assessment_attempts(_assignment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then raise exception 'Apenas RH ou TI' using errcode = '42501'; end if;
  delete from public.assessment_attempts where assignment_id = _assignment_id and not passed;
end; $$;

-- RS-20: atrasados (rodado diariamente pelo pg_cron)
create or replace function public.mark_overdue_trainings()
returns integer language sql security definer set search_path = public as $$
  with u as (
    update public.training_assignments set status = 'overdue'
    where due_date < current_date and status in ('pending', 'in_progress') returning 1)
  select count(*)::int from u
$$;
revoke execute on function public.mark_overdue_trainings() from anon, authenticated, public;

grant execute on function public.assign_training(text, uuid, uuid, uuid, date) to authenticated;
grant execute on function public.complete_module(uuid, uuid) to authenticated;
grant execute on function public.get_assessment_for_attempt(uuid) to authenticated;
grant execute on function public.submit_assessment_attempt(uuid, jsonb) to authenticated;
grant execute on function public.reset_assessment_attempts(uuid) to authenticated;
revoke execute on function public.assign_training(text, uuid, uuid, uuid, date) from anon, public;
revoke execute on function public.complete_module(uuid, uuid) from anon, public;
revoke execute on function public.get_assessment_for_attempt(uuid) from anon, public;
revoke execute on function public.submit_assessment_attempt(uuid, jsonb) from anon, public;
revoke execute on function public.reset_assessment_attempts(uuid) from anon, public;

create extension if not exists pg_cron;
select cron.unschedule('mark-overdue-trainings') where exists (select 1 from cron.job where jobname = 'mark-overdue-trainings');
select cron.schedule('mark-overdue-trainings', '0 9 * * *', 'select public.mark_overdue_trainings()'); -- 06:00 BRT
