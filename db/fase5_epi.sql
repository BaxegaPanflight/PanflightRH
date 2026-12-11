-- Fase 5 — EPI: cadastro, estoque e entrega (RS-23 a RS-27)

-- Todo EPI nasce com saldo zero
create or replace function public.trg_epi_item_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.epi_stock (epi_item_id, quantity) values (new.id, 0) on conflict (epi_item_id) do nothing;
  return new;
end; $$;
drop trigger if exists trg_epi_items_stock on public.epi_items;
create trigger trg_epi_items_stock after insert on public.epi_items for each row execute function public.trg_epi_item_stock();
insert into public.epi_stock (epi_item_id, quantity) select id, 0 from public.epi_items on conflict (epi_item_id) do nothing;

-- RS-24 / RS-26: estoque, movimentos, entregas e correções só via RPC; nada é apagado
revoke insert, update, delete on public.epi_stock, public.epi_stock_movements, public.epi_deliveries, public.epi_delivery_corrections
  from authenticated, anon;

create or replace function public._require_epi_operator()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'ti') or public.is_hr()) then
    raise exception 'Apenas RH ou TI podem movimentar EPI' using errcode = '42501';
  end if;
end; $$;

create or replace function public.register_epi_stock_entry(_epi_item_id uuid, _quantity int, _notes text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_qty int;
begin
  perform public._require_epi_operator();
  if _quantity is null or _quantity <= 0 then raise exception 'Quantidade deve ser maior que zero'; end if;
  insert into public.epi_stock (epi_item_id, quantity) values (_epi_item_id, 0) on conflict (epi_item_id) do nothing;
  update public.epi_stock set quantity = quantity + _quantity where epi_item_id = _epi_item_id returning quantity into v_qty;
  insert into public.epi_stock_movements (epi_item_id, movement_type, quantity, notes, created_by)
  values (_epi_item_id, 'entry', _quantity, _notes, auth.uid());
  return v_qty;
end; $$;

-- Inventário: ajusta o saldo para o valor contado
create or replace function public.register_epi_stock_adjustment(_epi_item_id uuid, _new_quantity int, _notes text)
returns int language plpgsql security definer set search_path = public as $$
declare v_old int;
begin
  perform public._require_epi_operator();
  if _new_quantity is null or _new_quantity < 0 then raise exception 'Saldo não pode ser negativo'; end if;
  if coalesce(trim(_notes), '') = '' then raise exception 'Informe o motivo do ajuste'; end if;
  insert into public.epi_stock (epi_item_id, quantity) values (_epi_item_id, 0) on conflict (epi_item_id) do nothing;
  select quantity into v_old from public.epi_stock where epi_item_id = _epi_item_id for update;
  if v_old = _new_quantity then return v_old; end if;
  update public.epi_stock set quantity = _new_quantity where epi_item_id = _epi_item_id;
  insert into public.epi_stock_movements (epi_item_id, movement_type, quantity, notes, created_by)
  values (_epi_item_id, 'adjustment', _new_quantity - v_old, _notes, auth.uid());
  return _new_quantity;
end; $$;

-- RS-25: entrega com baixa de estoque, numa transação, com lock da linha de saldo
create or replace function public.register_epi_delivery(
  _employee_id uuid, _epi_item_id uuid, _quantity int, _delivered_at date default current_date, _notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_item public.epi_items; v_stock int; v_id uuid; v_status public.employee_status;
begin
  perform public._require_epi_operator();
  if _quantity is null or _quantity <= 0 then raise exception 'Quantidade deve ser maior que zero'; end if;
  select status into v_status from public.employees where id = _employee_id;
  if not found then raise exception 'Colaborador não encontrado'; end if;
  if v_status = 'terminated' then raise exception 'Colaborador desligado não recebe EPI'; end if;
  select * into v_item from public.epi_items where id = _epi_item_id;
  if not found or not v_item.is_active then raise exception 'EPI não encontrado ou inativo'; end if;
  _delivered_at := coalesce(_delivered_at, current_date);
  if _delivered_at > current_date then raise exception 'Data de entrega no futuro'; end if;

  select quantity into v_stock from public.epi_stock where epi_item_id = _epi_item_id for update;
  if coalesce(v_stock, 0) < _quantity then
    raise exception 'Estoque insuficiente de %: saldo %, pedido %', v_item.name, coalesce(v_stock, 0), _quantity;
  end if;
  update public.epi_stock set quantity = quantity - _quantity where epi_item_id = _epi_item_id;
  insert into public.epi_deliveries (employee_id, epi_item_id, quantity, delivered_at, expires_at, delivered_by, notes)
  values (_employee_id, _epi_item_id, _quantity, _delivered_at, _delivered_at + v_item.replacement_days, auth.uid(), _notes)
  returning id into v_id;
  insert into public.epi_stock_movements (epi_item_id, movement_type, quantity, delivery_id, created_by)
  values (_epi_item_id, 'delivery', -_quantity, v_id, auth.uid());
  return v_id;
end; $$;

-- Troca: nova entrega do mesmo EPI, a antiga vira 'replaced' e o alerta é encerrado
create or replace function public.register_epi_replacement(_old_delivery_id uuid, _quantity int default null, _delivered_at date default current_date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_old public.epi_deliveries; v_new uuid;
begin
  perform public._require_epi_operator();
  select * into v_old from public.epi_deliveries where id = _old_delivery_id for update;
  if not found then raise exception 'Entrega não encontrada'; end if;
  if v_old.status <> 'active' then raise exception 'Só entregas ativas podem ser trocadas'; end if;
  v_new := public.register_epi_delivery(v_old.employee_id, v_old.epi_item_id, coalesce(_quantity, v_old.quantity), _delivered_at, 'Troca');
  update public.epi_deliveries set status = 'replaced', replaced_by_delivery_id = v_new where id = _old_delivery_id;
  update public.epi_expiration_alerts set status = 'closed', closed_at = now() where delivery_id = _old_delivery_id and status <> 'closed';
  return v_new;
end; $$;

-- Devolução (ex.: desligamento): opcionalmente volta ao estoque
create or replace function public.register_epi_return(_delivery_id uuid, _back_to_stock boolean, _notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.epi_deliveries;
begin
  perform public._require_epi_operator();
  select * into v from public.epi_deliveries where id = _delivery_id for update;
  if not found then raise exception 'Entrega não encontrada'; end if;
  if v.status <> 'active' then raise exception 'Só entregas ativas podem ser devolvidas'; end if;
  update public.epi_deliveries set status = 'returned', notes = concat_ws(' | ', notes, 'Devolvido' || coalesce(': ' || _notes, '')) where id = _delivery_id;
  update public.epi_expiration_alerts set status = 'closed', closed_at = now() where delivery_id = _delivery_id and status <> 'closed';
  if _back_to_stock then
    update public.epi_stock set quantity = quantity + v.quantity where epi_item_id = v.epi_item_id;
    insert into public.epi_stock_movements (epi_item_id, movement_type, quantity, delivery_id, notes, created_by)
    values (v.epi_item_id, 'return', v.quantity, v.id, _notes, auth.uid());
  end if;
end; $$;

-- RS-26 / RF-31: correção com motivo e autor; a entrega nunca é apagada
create or replace function public.correct_epi_delivery(_delivery_id uuid, _field_name text, _new_value text, _reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.epi_deliveries; v_old text; v_qty int; v_date date; v_stock int;
begin
  perform public._require_epi_operator();
  if coalesce(trim(_reason), '') = '' then raise exception 'O motivo da correção é obrigatório'; end if;
  select * into v from public.epi_deliveries where id = _delivery_id for update;
  if not found then raise exception 'Entrega não encontrada'; end if;

  case _field_name
    when 'quantity' then
      v_old := v.quantity::text; v_qty := _new_value::int;
      if v_qty is null or v_qty <= 0 then raise exception 'Quantidade deve ser maior que zero'; end if;
      select quantity into v_stock from public.epi_stock where epi_item_id = v.epi_item_id for update;
      if v_qty - v.quantity > v_stock then raise exception 'Estoque insuficiente para aumentar a quantidade (saldo %)', v_stock; end if;
      update public.epi_stock set quantity = quantity - (v_qty - v.quantity) where epi_item_id = v.epi_item_id;
      insert into public.epi_stock_movements (epi_item_id, movement_type, quantity, delivery_id, notes, created_by)
      values (v.epi_item_id, 'adjustment', -(v_qty - v.quantity), v.id, 'Correção de entrega: ' || _reason, auth.uid());
      update public.epi_deliveries set quantity = v_qty where id = _delivery_id;
    when 'delivered_at' then
      v_old := v.delivered_at::text; v_date := _new_value::date;
      if v_date is null or v_date > current_date then raise exception 'Data inválida'; end if;
      update public.epi_deliveries set delivered_at = v_date,
        expires_at = v_date + (select replacement_days from public.epi_items where id = v.epi_item_id) where id = _delivery_id;
    when 'expires_at' then
      v_old := v.expires_at::text; v_date := _new_value::date;
      if v_date is null or v_date < v.delivered_at then raise exception 'Vencimento anterior à entrega'; end if;
      update public.epi_deliveries set expires_at = v_date where id = _delivery_id;
    when 'paper_receipt_signed' then
      v_old := v.paper_receipt_signed::text;
      update public.epi_deliveries set paper_receipt_signed = _new_value::boolean where id = _delivery_id;
    when 'notes' then
      v_old := v.notes;
      update public.epi_deliveries set notes = nullif(trim(_new_value), '') where id = _delivery_id;
    else
      raise exception 'Campo não pode ser corrigido: %', _field_name;
  end case;

  insert into public.epi_delivery_corrections (delivery_id, field_name, old_value, new_value, reason, corrected_by)
  values (_delivery_id, _field_name, v_old, _new_value, trim(_reason), auth.uid());
end; $$;

-- Ficha assinada em papel: marca várias entregas de uma vez (fica no audit_logs)
create or replace function public.set_epi_receipt_signed(_delivery_ids uuid[], _signed boolean)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._require_epi_operator();
  update public.epi_deliveries set paper_receipt_signed = _signed where id = any(_delivery_ids) and paper_receipt_signed <> _signed;
  get diagnostics n = row_count;
  return n;
end; $$;

do $$ declare f text; begin
  foreach f in array array[
    'register_epi_stock_entry(uuid, int, text)', 'register_epi_stock_adjustment(uuid, int, text)',
    'register_epi_delivery(uuid, uuid, int, date, text)', 'register_epi_replacement(uuid, int, date)',
    'register_epi_return(uuid, boolean, text)', 'correct_epi_delivery(uuid, text, text, text)',
    'set_epi_receipt_signed(uuid[], boolean)'] loop
    execute format('revoke execute on function public.%s from anon, public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public._require_epi_operator() from anon, public;
