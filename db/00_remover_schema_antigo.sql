-- db/00_remover_schema_antigo.sql
-- ATENÇÃO: APAGA DEFINITIVAMENTE as tabelas antigas do projeto GestaoRH-Panflight e os dados delas.
-- Faça backup antes (Database > Backups, ou exporte as tabelas em CSV).
-- Tabelas encontradas em 09/12/2026 (linhas): companies (1), profiles (3), employees (2), trainings (2),
-- training_modules (1), job_openings (2), reports (4); as demais estavam vazias.
-- Usuários de auth.users NÃO são apagados.

begin;
drop table if exists
  public.chat_messages,
  public.chat_conversations,
  public.hr_knowledge_base,
  public.module_completions,
  public.training_assignments,
  public.training_modules,
  public.trainings,
  public.performance_reviews,
  public.feedbacks,
  public.candidates,
  public.job_openings,
  public.reports,
  public.employee_personal_data,
  public.salary_history,
  public.employees,
  public.profiles,
  public.companies
cascade;
commit;

-- Se schemas.sql reclamar de tipo, função ou trigger já existente, remova o item indicado na mensagem
-- (ex.: drop type if exists public.app_role cascade;) e rode novamente.
