-- db/fase0_complemento.sql
-- Rodar DEPOIS de db/schemas.sql. Completa a Fase 0 com o que o schemas.sql ainda não traz:
-- trigger de auditoria, trigger de cadastro pendente e valores iniciais de app_settings.
-- Idempotente: pode ser executado mais de uma vez.

-- --------------------------------------------------------------------
-- 1. Auditoria genérica (RS: trg_audit_log)
-- --------------------------------------------------------------------
create or replace function public.trg_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  -- actor_id tem FK para profiles; chamadas de service role ficam sem autor.
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then
    v_actor := null;
  end if;

  insert into public.audit_logs (actor_id, table_name, record_id, action, old_data, new_data)
  values (
    v_actor,
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id', null)::uuid,
    lower(tg_op),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['employees','epi_deliveries','terminations','user_roles','candidate_applications'] loop
    execute format('drop trigger if exists trg_%1$s_audit on public.%1$I', t);
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.trg_audit_log()', t);
  end loop;
end $$;

-- audit_logs é imutável: nenhuma policy de insert/update/delete para usuários.
revoke update, delete on public.audit_logs from authenticated, anon;

-- --------------------------------------------------------------------
-- 2. Cadastro pendente (RS-07)
-- --------------------------------------------------------------------
create or replace function public.trg_employee_pending_setup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('terminated','on_leave') then
    return new;
  end if;
  if new.team_id is null
     or not exists (select 1 from public.teams t where t.id = new.team_id and t.manager_employee_id is not null) then
    new.status := 'pending_setup';
  elsif new.status = 'pending_setup' then
    new.status := 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_employees_pending_setup on public.employees;
create trigger trg_employees_pending_setup
  before insert or update of team_id, status on public.employees
  for each row execute function public.trg_employee_pending_setup();

-- Quando o gestor de uma equipe muda, reavalia os colaboradores dela.
create or replace function public.trg_team_manager_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.employees
     set status = status  -- dispara trg_employees_pending_setup
   where team_id = new.id
     and status in ('active','pending_setup');
  return new;
end;
$$;

drop trigger if exists trg_teams_manager_changed on public.teams;
create trigger trg_teams_manager_changed
  after update of manager_employee_id on public.teams
  for each row
  when (old.manager_employee_id is distinct from new.manager_employee_id)
  execute function public.trg_team_manager_changed();

-- --------------------------------------------------------------------
-- 3. Valores iniciais de app_settings
-- --------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('epi_alert_days_before', '30'::jsonb),
  ('epi_alert_repeat_days', '7'::jsonb),
  ('epi_alert_email_template', to_jsonb(
    'Olá {{manager_name}},' || chr(10) || chr(10) ||
    'O EPI {{epi_name}} (CA {{ca_number}}) entregue a {{employee_name}} vence em {{expires_at}}.' || chr(10) ||
    'Por favor, agende a troca no sistema.'::text))
on conflict (key) do nothing;

-- --------------------------------------------------------------------
-- 4. Primeiro usuário TI (rodar manualmente uma vez, trocando o e-mail)
-- --------------------------------------------------------------------
-- Crie o usuário em Authentication > Users e depois:
-- insert into public.profiles (id, full_name, email)
--   select id, 'Administrador TI', email from auth.users where email = '<email-da-ti>';
-- insert into public.user_roles (user_id, role)
--   select id, 'ti' from auth.users where email = '<email-da-ti>';
