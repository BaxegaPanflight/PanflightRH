-- RH passa a criar e editar estrutura (empresas, setores, equipes) e cargos. Excluir continua só TI.
do $$ declare t text; begin
  foreach t in array array['companies', 'departments', 'teams', 'job_positions'] loop
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (public.has_role(auth.uid(), ''ti'') or public.is_hr())', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (public.has_role(auth.uid(), ''ti'') or public.is_hr()) with check (public.has_role(auth.uid(), ''ti'') or public.is_hr())', t);
  end loop;
end $$;
