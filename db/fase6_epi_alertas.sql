-- Fase 6 — EPI: alertas de vencimento e e-mail ao gestor (RS-28, RS-29, RF-35 a RF-37)
create extension if not exists pg_net;

-- Alertas só mudam por RPC
revoke insert, update, delete on public.epi_expiration_alerts, public.email_logs from authenticated, anon;

create or replace function public._setting_int(_key text, _default int)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from public.app_settings where key = _key), _default);
$$;

-- Cria alertas para entregas em uso que vencem em até N dias; atualiza o gestor (a equipe pode ter mudado)
create or replace function public.generate_epi_expiration_alerts()
returns int language plpgsql security definer set search_path = public as $$
declare n int; d int := public._setting_int('epi_alert_days_before', 30);
begin
  if auth.uid() is not null and not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  insert into public.epi_expiration_alerts (delivery_id, manager_employee_id)
  select dl.id, t.manager_employee_id
  from public.epi_deliveries dl
  join public.employees e on e.id = dl.employee_id
  left join public.teams t on t.id = e.team_id
  where dl.status = 'active' and dl.expires_at <= current_date + d and e.status <> 'terminated'
  on conflict (delivery_id) do nothing;
  get diagnostics n = row_count;

  update public.epi_expiration_alerts a set manager_employee_id = t.manager_employee_id
  from public.epi_deliveries dl join public.employees e on e.id = dl.employee_id left join public.teams t on t.id = e.team_id
  where a.delivery_id = dl.id and a.status <> 'closed' and a.manager_employee_id is distinct from t.manager_employee_id;

  -- Entrega que deixou de estar ativa (ou colaborador desligado) fecha o alerta
  update public.epi_expiration_alerts a set status = 'closed', closed_at = now()
  from public.epi_deliveries dl join public.employees e on e.id = dl.employee_id
  where a.delivery_id = dl.id and a.status <> 'closed' and (dl.status <> 'active' or e.status = 'terminated');
  return n;
end; $$;

-- RF-36: gestor (do liderado), RH ou TI agenda a troca
create or replace function public.schedule_epi_replacement(_alert_id uuid, _date date)
returns void language plpgsql security definer set search_path = public as $$
declare a public.epi_expiration_alerts;
begin
  select * into a from public.epi_expiration_alerts where id = _alert_id for update;
  if not found then raise exception 'Alerta não encontrado'; end if;
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr() or a.manager_employee_id = public.current_employee_id()) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if a.status = 'closed' then raise exception 'Alerta já encerrado'; end if;
  if _date is null or _date < current_date then raise exception 'Data de troca inválida'; end if;
  update public.epi_expiration_alerts set status = 'scheduled', scheduled_replacement_date = _date, scheduled_by = auth.uid() where id = _alert_id;
end; $$;

-- Segredo do cron (gerado aqui, nunca exposto) para a chamada da Edge Function
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'epi_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'epi_cron_secret');
  end if;
end $$;

create or replace function public.verify_cron_secret(_secret text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'epi_cron_secret' and decrypted_secret = _secret);
$$;
revoke execute on function public.verify_cron_secret(text) from anon, authenticated, public;
grant execute on function public.verify_cron_secret(text) to service_role;

revoke execute on function public.generate_epi_expiration_alerts() from anon, public;
grant execute on function public.generate_epi_expiration_alerts() to authenticated, service_role;
revoke execute on function public.schedule_epi_replacement(uuid, date) from anon, public;
grant execute on function public.schedule_epi_replacement(uuid, date) to authenticated;
revoke execute on function public._setting_int(text, int) from anon, public;

-- Diário 07:00 BRT (10:00 UTC)
select cron.unschedule('send-epi-expiration-emails') where exists (select 1 from cron.job where jobname = 'send-epi-expiration-emails');
select cron.schedule('send-epi-expiration-emails', '0 10 * * *', $job$
  select net.http_post(
    url := 'https://iipbgytvpffwnlapjmhv.supabase.co/functions/v1/send-epi-expiration-emails',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'epi_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
$job$);
