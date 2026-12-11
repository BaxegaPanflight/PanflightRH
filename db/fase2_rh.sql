-- Fase 2 — RH essencial: histórico funcional automático, desligamento (RS-11) e documentos.

-- Desligamento também vira evento no histórico funcional
alter table public.employee_history drop constraint if exists employee_history_event_type_check;
alter table public.employee_history add constraint employee_history_event_type_check
  check (event_type in ('hire','promotion','transfer','salary_change','leave','return','termination'));

-- Histórico automático: admissão no insert; cargo, equipe, salário e afastamento/retorno no update.
create or replace function public.trg_employee_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then v_actor := null; end if;
  if tg_op = 'INSERT' then
    insert into public.employee_history (employee_id, event_type, to_value, effective_date, created_by)
    values (new.id, 'hire', jsonb_build_object('job_position_id', new.job_position_id, 'team_id', new.team_id, 'salary', new.salary), new.hire_date, v_actor);
    return new;
  end if;
  if new.job_position_id is distinct from old.job_position_id then
    insert into public.employee_history (employee_id, event_type, from_value, to_value, effective_date, created_by)
    values (new.id, 'promotion', jsonb_build_object('job_position_id', old.job_position_id), jsonb_build_object('job_position_id', new.job_position_id), current_date, v_actor);
  end if;
  if new.team_id is distinct from old.team_id then
    insert into public.employee_history (employee_id, event_type, from_value, to_value, effective_date, created_by)
    values (new.id, 'transfer', jsonb_build_object('team_id', old.team_id), jsonb_build_object('team_id', new.team_id), current_date, v_actor);
  end if;
  if new.salary is distinct from old.salary then
    insert into public.employee_history (employee_id, event_type, from_value, to_value, effective_date, created_by)
    values (new.id, 'salary_change', jsonb_build_object('salary', old.salary), jsonb_build_object('salary', new.salary), current_date, v_actor);
  end if;
  if new.status = 'on_leave' and old.status <> 'on_leave' then
    insert into public.employee_history (employee_id, event_type, effective_date, created_by) values (new.id, 'leave', current_date, v_actor);
  elsif old.status = 'on_leave' and new.status in ('active','pending_setup') then
    insert into public.employee_history (employee_id, event_type, effective_date, created_by) values (new.id, 'return', current_date, v_actor);
  end if;
  return new;
end; $$;

drop trigger if exists trg_employees_history on public.employees;
create trigger trg_employees_history after insert or update of job_position_id, team_id, salary, status on public.employees
  for each row execute function public.trg_employee_history();

-- RS-11: desligamento numa única transação
create or replace function public.register_termination(
  _employee_id uuid, _termination_reason_id uuid, _termination_date date, _notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_emp public.employees; v_id uuid;
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI podem registrar desligamentos' using errcode = '42501';
  end if;
  if _termination_reason_id is null then raise exception 'O motivo do desligamento é obrigatório'; end if;
  if _termination_date is null then raise exception 'A data do desligamento é obrigatória'; end if;
  select * into v_emp from public.employees where id = _employee_id for update;
  if not found then raise exception 'Colaborador não encontrado'; end if;
  if v_emp.status = 'terminated' then raise exception 'Colaborador já está desligado'; end if;
  if _termination_date < v_emp.hire_date then raise exception 'Data de desligamento anterior à admissão'; end if;

  insert into public.terminations (employee_id, termination_reason_id, termination_date, notes, created_by)
  values (_employee_id, _termination_reason_id, _termination_date, _notes, auth.uid()) returning id into v_id;
  update public.employees set status = 'terminated', termination_date = _termination_date where id = _employee_id;
  insert into public.employee_history (employee_id, event_type, from_value, to_value, effective_date, notes, created_by)
  values (_employee_id, 'termination', jsonb_build_object('status', v_emp.status),
          jsonb_build_object('termination_reason_id', _termination_reason_id), _termination_date, _notes, auth.uid());
  return v_id;
end; $$;
revoke execute on function public.register_termination(uuid, uuid, date, text) from anon, public;
grant execute on function public.register_termination(uuid, uuid, date, text) to authenticated;

-- RS-10: ninguém apaga colaborador
revoke delete on public.employees from authenticated, anon;

-- Documentos do colaborador: bucket privado, pasta = employee_id
insert into storage.buckets (id, name, public, file_size_limit)
values ('employee-documents', 'employee-documents', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "employee_docs_select" on storage.objects;
drop policy if exists "employee_docs_insert" on storage.objects;
drop policy if exists "employee_docs_delete" on storage.objects;
create policy "employee_docs_select" on storage.objects for select to authenticated using (
  bucket_id = 'employee-documents' and exists (select 1 from public.employees e where e.id::text = (storage.foldername(name))[1]));
create policy "employee_docs_insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'employee-documents' and (public.has_role(auth.uid(), 'ti') or public.is_hr()));
create policy "employee_docs_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'employee-documents' and public.has_role(auth.uid(), 'ti'));
