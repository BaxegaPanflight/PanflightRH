-- 1) alter type public.job_status add value if not exists 'cancelled';
-- Vaga: finalizar ao contratar e cancelar com motivo.
-- (migração separada antes desta: alter type public.job_status add value 'cancelled')
alter table public.job_openings add column if not exists close_reason text;
alter table public.job_openings add column if not exists closed_by uuid references auth.users(id);

-- Contratação passa a finalizar a vaga (opcional, padrão sim)
drop function if exists public.hire_candidate(uuid, uuid, uuid, date, text);
create or replace function public.hire_candidate(_application_id uuid, _team_id uuid, _job_position_id uuid, _hire_date date,
  _cpf text default null, _close_job boolean default true)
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
  if exists (select 1 from public.job_openings where id = v_app.job_opening_id and status = 'cancelled') then
    raise exception 'Vaga cancelada: não é possível contratar por ela';
  end if;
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
  if _close_job then
    update public.job_openings set status = 'closed', closed_at = current_date, closed_by = auth.uid(),
      close_reason = 'Finalizada com a contratação de ' || v_cand.full_name
    where id = v_app.job_opening_id and status <> 'closed';
  end if;
  perform public.assign_onboarding_trainings(v_emp);
  return v_emp;
end; $$;
revoke execute on function public.hire_candidate(uuid, uuid, uuid, date, text, boolean) from public, anon;
grant execute on function public.hire_candidate(uuid, uuid, uuid, date, text, boolean) to authenticated;

-- Cancelar vaga (motivo obrigatório); some da página pública
create or replace function public.cancel_job_opening(_job_opening_id uuid, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_status public.job_status;
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI podem cancelar vagas' using errcode = '42501';
  end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'Informe o motivo do cancelamento'; end if;
  select status into v_status from public.job_openings where id = _job_opening_id for update;
  if not found then raise exception 'Vaga não encontrada'; end if;
  if v_status = 'cancelled' then raise exception 'Vaga já está cancelada'; end if;
  if v_status = 'closed' then raise exception 'Vaga finalizada não pode ser cancelada'; end if;
  update public.job_openings set status = 'cancelled', closed_at = current_date, closed_by = auth.uid(), close_reason = trim(_reason)
  where id = _job_opening_id;
end; $$;
revoke execute on function public.cancel_job_opening(uuid, text) from public, anon;
grant execute on function public.cancel_job_opening(uuid, text) to authenticated;
