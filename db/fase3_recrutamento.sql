-- Fase 3 — Recrutamento e triagem por IA (RS-12, RS-13, RS-15, RS-16, RS-17)

-- Status da leitura/triagem por candidatura (RS-15)
alter table public.candidate_applications
  add column if not exists ai_status text check (ai_status in ('pending','processing','done','error')),
  add column if not exists ai_error text;

-- Bucket privado de currículos (RS-12)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 10485760, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "resumes_select" on storage.objects;
drop policy if exists "resumes_insert" on storage.objects;
drop policy if exists "resumes_delete" on storage.objects;
create policy "resumes_select" on storage.objects for select to authenticated using (
  bucket_id = 'resumes' and (public.is_full_access() or public.is_hr()));
create policy "resumes_insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'resumes' and (public.has_role(auth.uid(), 'ti') or public.is_hr()));
create policy "resumes_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'resumes' and (public.has_role(auth.uid(), 'ti') or public.is_hr()));

-- RS-16: toda mudança de etapa vira histórico; aprovar, reprovar e contratar só por RH/TI (nunca pela IA)
create or replace function public.trg_application_stage()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_actor uuid := auth.uid();
begin
  if new.stage is not distinct from old.stage then return new; end if;
  if new.stage in ('approved','rejected','hired') then
    if v_actor is null or not (public.has_role(v_actor, 'ti') or public.is_hr()) then
      raise exception 'Somente RH ou TI podem aprovar, reprovar ou contratar' using errcode = '42501';
    end if;
    new.hr_decision_by := v_actor;
    new.hr_decision_at := now();
  end if;
  if v_actor is not null and exists (select 1 from public.profiles where id = v_actor) then
    insert into public.application_stage_history (application_id, from_stage, to_stage, changed_by, notes)
    values (new.id, old.stage, new.stage, v_actor, new.hr_notes);
  end if;
  return new;
end; $$;
drop trigger if exists trg_candidate_applications_stage on public.candidate_applications;
create trigger trg_candidate_applications_stage before update of stage on public.candidate_applications
  for each row execute function public.trg_application_stage();

create or replace function public.move_application_stage(_application_id uuid, _to_stage public.candidate_stage, _notes text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if _to_stage = 'hired' then raise exception 'Use a contratação para concluir o processo'; end if;
  update public.candidate_applications set stage = _to_stage, hr_notes = coalesce(_notes, hr_notes) where id = _application_id;
  if not found then raise exception 'Candidatura não encontrada'; end if;
end; $$;

-- Integração de novos colaboradores: preenchida na Fase 4 (Treinamentos)
create or replace function public.assign_onboarding_trainings(_employee_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
begin
  return 0;
end; $$;

-- RS-17: contratação cria o colaborador a partir do candidato
create or replace function public.hire_candidate(
  _application_id uuid, _team_id uuid, _job_position_id uuid, _hire_date date, _cpf text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_app public.candidate_applications; v_cand public.candidates; v_company uuid; v_cpf text; v_emp uuid;
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI podem contratar' using errcode = '42501';
  end if;
  select * into v_app from public.candidate_applications where id = _application_id for update;
  if not found then raise exception 'Candidatura não encontrada'; end if;
  if v_app.stage = 'hired' then raise exception 'Candidato já contratado'; end if;
  if v_app.stage = 'rejected' then raise exception 'Candidato reprovado não pode ser contratado'; end if;
  select * into v_cand from public.candidates where id = v_app.candidate_id;
  select company_id into v_company from public.job_positions where id = _job_position_id;
  if v_company is null then raise exception 'Cargo não encontrado'; end if;
  if _hire_date is null then raise exception 'Data de admissão obrigatória'; end if;
  v_cpf := regexp_replace(coalesce(nullif(_cpf, ''), v_cand.cpf, ''), '\D', '', 'g');
  if length(v_cpf) <> 11 then raise exception 'CPF do candidato é obrigatório para a contratação'; end if;
  if exists (select 1 from public.employees where cpf = v_cpf) then raise exception 'Já existe colaborador com este CPF'; end if;

  update public.candidates set cpf = v_cpf where id = v_cand.id;
  insert into public.employees (company_id, team_id, job_position_id, full_name, cpf, email, phone, hire_date, candidate_id)
  values (v_company, _team_id, _job_position_id, v_cand.full_name, v_cpf, v_cand.email, v_cand.phone, _hire_date, v_cand.id)
  returning id into v_emp;
  update public.candidate_applications set stage = 'hired' where id = _application_id;
  perform public.assign_onboarding_trainings(v_emp);
  return v_emp;
end; $$;

revoke execute on function public.hire_candidate(uuid, uuid, uuid, date, text) from anon, public;
grant execute on function public.hire_candidate(uuid, uuid, uuid, date, text) to authenticated;
revoke execute on function public.move_application_stage(uuid, public.candidate_stage, text) from anon, public;
grant execute on function public.move_application_stage(uuid, public.candidate_stage, text) to authenticated;
revoke execute on function public.assign_onboarding_trainings(uuid) from anon, public;
