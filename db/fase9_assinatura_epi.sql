-- Fase 9 — Assinatura eletrônica do termo de EPI (assinatura simples, Lei 14.063/2020 art. 4º, I)
-- Guarda a imagem da assinatura, o texto do termo, as entregas, data/hora, IP, navegador e um hash SHA-256
-- de tudo isso; o hash permite verificar depois que nada foi alterado. Registros são imutáveis.

create table if not exists public.epi_receipt_signatures (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  delivery_ids uuid[] not null,
  deliveries_snapshot jsonb not null,
  term_text text not null,
  signature_png text not null check (signature_png like 'data:image/png;base64,%' and length(signature_png) < 400000),
  signer_name text not null,
  signed_at timestamptz not null default now(),
  signed_by_user uuid not null,
  collected_by_employee boolean not null,
  ip text,
  user_agent text,
  document_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_epi_receipt_signatures_employee on public.epi_receipt_signatures (employee_id, signed_at desc);

alter table public.epi_deliveries add column if not exists signature_id uuid references public.epi_receipt_signatures(id);

alter table public.epi_receipt_signatures enable row level security;
drop policy if exists epi_receipt_signatures_select on public.epi_receipt_signatures;
create policy epi_receipt_signatures_select on public.epi_receipt_signatures for select to authenticated
  using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
revoke insert, update, delete on public.epi_receipt_signatures from authenticated, anon;

create or replace function public._epi_signature_hash(s public.epi_receipt_signatures)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(convert_to(
    s.employee_id::text || '|' || s.signer_name || '|' || s.deliveries_snapshot::text || '|' || s.term_text || '|' ||
    to_char(s.signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || coalesce(s.ip, '') || '|' || s.signature_png, 'UTF8'), 'sha256'), 'hex');
$$;

-- RH/TI coletando no aparelho da empresa, ou o próprio colaborador no "Meus EPIs"
create or replace function public.sign_epi_receipt(_employee_id uuid, _delivery_ids uuid[], _signature_png text, _term_text text, _user_agent text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v public.epi_receipt_signatures; v_self boolean := coalesce(_employee_id = public.current_employee_id(), false); v_ok int; v_hdr json;
begin
  if not (v_self or public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Sem permissão para coletar esta assinatura' using errcode = '42501';
  end if;
  if coalesce(array_length(_delivery_ids, 1), 0) = 0 then raise exception 'Selecione ao menos uma entrega'; end if;
  if coalesce(trim(_term_text), '') = '' then raise exception 'Termo vazio'; end if;
  if _signature_png is null or length(_signature_png) < 1500 then raise exception 'Assinatura vazia'; end if;
  select count(*) into v_ok from (select id from public.epi_deliveries where id = any(_delivery_ids) and employee_id = _employee_id and signature_id is null for update) x;
  if v_ok <> array_length(_delivery_ids, 1) then raise exception 'Entrega inválida, de outro colaborador ou já assinada'; end if;

  begin v_hdr := current_setting('request.headers', true)::json; exception when others then v_hdr := null; end;
  v.id := gen_random_uuid();
  v.employee_id := _employee_id;
  v.delivery_ids := _delivery_ids;
  select jsonb_agg(jsonb_build_object('id', d.id, 'epi', i.name, 'ca', i.ca_number, 'quantity', d.quantity, 'delivered_at', d.delivered_at, 'expires_at', d.expires_at) order by d.delivered_at, i.name)
    into v.deliveries_snapshot from public.epi_deliveries d join public.epi_items i on i.id = d.epi_item_id where d.id = any(_delivery_ids);
  v.term_text := trim(_term_text);
  v.signature_png := _signature_png;
  select full_name into v.signer_name from public.employees where id = _employee_id;
  v.signed_at := date_trunc('milliseconds', now());
  v.signed_by_user := auth.uid();
  v.collected_by_employee := v_self;
  v.ip := nullif(split_part(coalesce(v_hdr->>'x-forwarded-for', v_hdr->>'x-real-ip', ''), ',', 1), '');
  v.user_agent := left(_user_agent, 400);
  v.document_hash := public._epi_signature_hash(v);
  v.created_at := now();
  insert into public.epi_receipt_signatures select v.*;
  update public.epi_deliveries set signature_id = v.id where id = any(_delivery_ids);
  return v.id;
end; $$;

-- Confere se o registro continua íntegro (recalcula o hash)
create or replace function public.verify_epi_signature(_id uuid)
returns boolean language sql stable security invoker set search_path = public as $$
  select s.document_hash = public._epi_signature_hash(s) from public.epi_receipt_signatures s where s.id = _id;
$$;

revoke execute on function public.sign_epi_receipt(uuid, uuid[], text, text, text) from anon, public;
grant execute on function public.sign_epi_receipt(uuid, uuid[], text, text, text) to authenticated;
revoke execute on function public.verify_epi_signature(uuid) from anon, public;
grant execute on function public.verify_epi_signature(uuid) to authenticated;
revoke execute on function public._epi_signature_hash(public.epi_receipt_signatures) from anon, public;
grant execute on function public._epi_signature_hash(public.epi_receipt_signatures) to authenticated;
