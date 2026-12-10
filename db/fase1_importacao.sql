-- db/fase1_importacao.sql
-- Fase 1 — Migração de dados. Rodar depois de schemas.sql e fase0_complemento.sql. Idempotente.

-- Bucket privado para as planilhas enviadas pela TI
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imports', 'imports', false, 10485760, array[
  'text/csv', 'text/plain', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'])
on conflict (id) do nothing;

drop policy if exists "imports_ti_select" on storage.objects;
drop policy if exists "imports_ti_insert" on storage.objects;
drop policy if exists "imports_ti_update" on storage.objects;
drop policy if exists "imports_ti_delete" on storage.objects;

create policy "imports_ti_select" on storage.objects for select to authenticated
  using (bucket_id = 'imports' and public.has_role(auth.uid(), 'ti'));
create policy "imports_ti_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'imports' and public.has_role(auth.uid(), 'ti'));
create policy "imports_ti_update" on storage.objects for update to authenticated
  using (bucket_id = 'imports' and public.has_role(auth.uid(), 'ti'));
create policy "imports_ti_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'imports' and public.has_role(auth.uid(), 'ti'));

-- Evita duplicar histórico importado na reimportação (RS-09)
create unique index if not exists uq_training_history_legacy_natural
  on public.training_history_legacy (employee_id, lower(course_name), coalesce(completed_at, '1900-01-01'::date));
create unique index if not exists uq_job_positions_company_title
  on public.job_positions (company_id, lower(title));
create unique index if not exists uq_departments_company_name
  on public.departments (company_id, lower(name));
create unique index if not exists uq_teams_department_name
  on public.teams (department_id, lower(name));
