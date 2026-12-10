# PRS — Plataforma Unificada de RH, Treinamento e EPI com IA

> Especificação de requisitos de sistema. Cada RS rastreia o requisito funcional (RF) do PRD, numerado conforme as fases do PROCESSO.

**Mapa de RFs (inferido do PROCESSO/ESTRUTURA):**

| RF | Descrição |
|---|---|
| RF-01 | Login e autenticação (e-mail/senha, magic link, redefinição) |
| RF-02 | Perfis de acesso: TI, Diretoria, Gestor, RH, Funcionário |
| RF-03 | Estrutura organizacional (empresa, setores, equipes, gestor) |
| RF-04 | Gestão de usuários pela TI |
| RF-05 | Importação de dados por planilhas com relatório de erros |
| RF-06 | Ficha do colaborador e histórico funcional |
| RF-07 | Admissão e desligamento com motivo obrigatório |
| RF-08 | Vagas e cadastro de currículos |
| RF-09 | Triagem de currículos por IA (recomendação) |
| RF-10 | Etapas do processo seletivo e contratação |
| RF-11 | Cursos, módulos e trilhas |
| RF-12 | Atribuição de treinamentos (colaborador, cargo, setor, onboarding) |
| RF-13 | Execução, avaliação e certificado |
| RF-14 | Catálogo e estoque de EPI |
| RF-15 | Registro de entrega de EPI e ficha do colaborador |
| RF-16 | Correção auditada de entregas (sem exclusão) |
| RF-17 | Controle de vencimento e e-mail ao gestor |
| RF-18 | Agendamento e registro de troca de EPI |
| RF-19 | Análise de turnover por IA |
| RF-20 | Painéis gerenciais |
| RF-21 | Auditoria de alterações |
| RF-22 | Configurações gerais |
| RF-23 | Acesso responsivo (celular) |

## 1. Requisitos de sistema

**RS-01:** O Supabase Auth deve ter cadastro público desativado; tentativa de signup sem a Edge Function `admin-create-user` deve retornar erro.
Rastreia: RF-01, RF-04

**RS-02:** O login deve aceitar e-mail/senha e magic link; e-mails de magic link e redefinição devem ser enviados via SMTP Resend.
Rastreia: RF-01

**RS-03:** `admin-create-user` deve validar que o chamador possui role `ti` (via JWT + `has_role`) e criar atomicamente `auth.users`, `profiles` e `user_roles`; chamadas por outros perfis devem retornar 403.
Rastreia: RF-04, RF-02

**RS-04:** Perfis devem ser armazenados apenas em `user_roles` (enum `app_role`); nenhuma policy pode ler role de `profiles` ou de metadados editáveis pelo usuário.
Rastreia: RF-02

**RS-05:** Um usuário Gestor consultando `employees` deve receber apenas linhas onde `is_manager_of(id)` é verdadeiro; teste: gestor da equipe A não retorna colaborador da equipe B.
Rastreia: RF-02, RF-03

**RS-06:** Um Funcionário deve obter apenas registros com `employee_id = current_employee_id()` em `employees`, `training_assignments`, `certificates` e `epi_deliveries`.
Rastreia: RF-02

**RS-07:** O trigger `trg_employee_pending_setup` deve definir `status = 'pending_setup'` quando `team_id` for nulo ou a equipe não tiver `manager_employee_id`; `/admin/org-structure` deve listar esses colaboradores.
Rastreia: RF-03, RF-17

**RS-08:** `process-data-import` deve aceitar CSV/XLSX do bucket `imports`, validar linha a linha (CPF único, campos NOT NULL, FKs existentes), inserir válidas e gravar inválidas em `data_import_errors` com `row_number` e `error_message`, atualizando `total_rows`, `success_rows`, `error_rows`.
Rastreia: RF-05

**RS-09:** A reimportação de uma planilha corrigida não deve duplicar colaboradores (upsert por `cpf` / `registration_number`).
Rastreia: RF-05

**RS-10:** Insert/update em `employees` só deve ser permitido a TI e RH; DELETE deve ser negado a todos os perfis.
Rastreia: RF-06

**RS-11:** A RPC `register_termination` deve rejeitar chamada sem `termination_reason_id`, gravar `terminations`, atualizar `employees.status = 'terminated'` e criar evento em `employee_history` na mesma transação.
Rastreia: RF-07, RF-19

**RS-12:** Upload de currículo (PDF/DOCX, máx. 10 MB) deve ser salvo no bucket privado `resumes` e `parse-resume` deve preencher `resume_text`; arquivos de outros formatos devem ser rejeitados.
Rastreia: RF-08

**RS-13:** `screen-resumes` deve enviar requisitos da vaga + `resume_text` ao Claude Sonnet 4.6 com saída JSON validada (`score` 0–100, `summary`, `strengths`, `gaps`) e gravar colunas `ai_*` e `stage = 'screened'` usando service role; resposta inválida deve manter `stage = 'received'` e registrar erro.
Rastreia: RF-09

**RS-14:** Colunas `ai_*` de `candidate_applications` não podem ser alteradas por clientes autenticados (somente service role).
Rastreia: RF-09

**RS-15:** A triagem em lote deve processar currículos em blocos que caibam no limite de execução da Edge Function, com status por candidatura.
Rastreia: RF-09

**RS-16:** Mudança para `approved`, `rejected` ou `hired` só ocorre via `move_application_stage`/`hire_candidate` executadas por RH/TI, gravando `hr_decision_by` e `application_stage_history`; a IA nunca altera esses estágios.
Rastreia: RF-10, RF-09

**RS-17:** `hire_candidate` deve criar `employees` vinculado a `team_id` e `candidate_id` e chamar `assign_onboarding_trainings`.
Rastreia: RF-10, RF-12

**RS-18:** Funcionário deve ver apenas cursos com `is_published = true`.
Rastreia: RF-11

**RS-19:** `assign_training` com alvo cargo ou setor deve criar uma linha em `training_assignments` por colaborador ativo do alvo, sem duplicar atribuição pendente do mesmo curso.
Rastreia: RF-12

**RS-20:** `send-training-reminders` (cron diário) deve marcar como `overdue` atribuições com `due_date < current_date` e status diferente de `completed`.
Rastreia: RF-12

**RS-21:** `get_assessment_for_attempt` não deve retornar `correct_option`; `submit_assessment_attempt` deve corrigir no servidor, bloquear após `max_attempts` e, se `score >= passing_score`, concluir a atribuição e criar `certificates` com `certificate_code` único e `expires_at` conforme `validity_months`.
Rastreia: RF-13

**RS-22:** `generate-certificate-pdf` deve gerar o PDF no bucket `certificates`, acessível por URL assinada apenas ao dono, gestor, RH, TI e Diretoria.
Rastreia: RF-13

**RS-23:** `epi_items.replacement_days` deve ser NOT NULL e > 0; insert sem prazo deve falhar.
Rastreia: RF-14

**RS-24:** `epi_stock.quantity` deve ter CHECK >= 0 e só ser alterado via RPCs (`register_epi_stock_entry`, `register_epi_delivery`), sempre gerando `epi_stock_movements`.
Rastreia: RF-14

**RS-25:** `register_epi_delivery` deve rejeitar quando `quantity > epi_stock.quantity`, e em caso de sucesso baixar estoque, criar movimento e calcular `expires_at = delivered_at + replacement_days` numa única transação com lock de linha.
Rastreia: RF-15, RF-14

**RS-26:** DELETE em `epi_deliveries`, `epi_stock_movements` e `epi_delivery_corrections` deve ser negado a todos os perfis; alterações só via `correct_epi_delivery`, que exige `reason` e grava autor.
Rastreia: RF-16, RF-21

**RS-27:** `generate-epi-sheet-pdf` deve gerar a ficha de EPI do colaborador com entregas, CA e campo de assinatura em papel.
Rastreia: RF-15

**RS-28:** `send-epi-expiration-emails` (cron diário 07:00 BRT) deve criar alertas para entregas `active` com `expires_at <= hoje + epi_alert_days_before`, enviar e-mail ao gestor via Resend, repetir a cada `epi_alert_repeat_days` enquanto não `closed`, e registrar cada envio em `email_logs`.
Rastreia: RF-17, RF-22

**RS-29:** Alertas cujo colaborador não tem gestor devem ser registrados com falha em `email_logs` e exibidos para RH em `/epi/expirations`.
Rastreia: RF-17

**RS-30:** `schedule_epi_replacement` só pode ser executada pelo gestor do alerta, RH ou TI, mudando status para `scheduled`.
Rastreia: RF-18

**RS-31:** `register_epi_replacement` deve marcar a entrega antiga como `replaced`, criar nova entrega (nova contagem) e fechar o alerta (`closed_at`).
Rastreia: RF-18

**RS-32:** `analyze-turnover` deve enviar à IA dados pseudonimizados (sem nome, CPF, salário nominal), gravar `turnover_risk_scores` com `risk_score` 0–100, `risk_level` e `factors` JSON, e criar `turnover_analysis_runs`; execução mensal por cron e manual por TI/Diretoria/RH.
Rastreia: RF-19

**RS-33:** Tabelas de turnover devem negar SELECT ao perfil Funcionário e restringir Gestor à sua equipe.
Rastreia: RF-19, RF-02

**RS-34:** Views `v_employee_epi_status`, `v_training_compliance` e `v_hr_kpis` devem usar `security_invoker = true`; `get_dashboard_kpis` deve respeitar o RLS do chamador.
Rastreia: RF-20

**RS-35:** `trg_audit_log` deve gravar old/new em `audit_logs` para `employees`, `epi_deliveries`, `terminations`, `user_roles` e `candidate_applications`; UPDATE/DELETE em `audit_logs` negados.
Rastreia: RF-21

**RS-36:** `app_settings` deve ser editável apenas por TI.
Rastreia: RF-22

**RS-37:** Todas as rotas devem ser utilizáveis em viewport de 360px sem rolagem horizontal; tabelas viram cards no mobile.
Rastreia: RF-23

## 2. Arquitetura

```
┌──────────────────────────────────────────────┐
│ FRONTEND (Vercel) React+Vite+Tailwind+shadcn │
│ mobile-first · menu por perfil · supabase-js │
└───────────────┬──────────────────────────────┘
                │ HTTPS (JWT do Supabase Auth)
┌───────────────▼──────────────────────────────┐
│ SUPABASE                                     │
│  Auth ── Postgres (RLS, RPCs, triggers,views)│
│  Storage (imports, resumes, employee-docs,   │
│           training-content, certificates)    │
│  Edge Functions (Deno)                       │
│  pg_cron + pg_net (diário/mensal)            │
└──────┬───────────────┬───────────────────────┘
       │               │
┌──────▼─────┐  ┌──────▼──────┐
│ Anthropic  │  │ Resend      │
│ Sonnet 4.6 │  │ e-mail/SMTP │
└────────────┘  └─────────────┘
```

- **Frontend:** só leitura/escrita via supabase-js sob RLS; operações sensíveis via RPC.
- **Lógica de negócio crítica** (estoque, avaliação, desligamento) em RPCs Postgres transacionais.
- **Edge Functions:** IA, e-mail, PDF, importação e criação de usuários (service role nunca no browser).
- **Fases:** 0 Fundação → 1 Migração → 2 RH → 3 Recrutamento+IA → 4 Treinamentos → 5 EPI entrega → 6 EPI alertas → 7 Turnover IA → 8 Painéis → 9 Futuro (reconhecimento facial, QR, assinatura digital, folha/ponto/ERP).

## 3. Stack tecnológica

**Backend (não negociável): Supabase** — Postgres com RLS, Auth, Storage, Edge Functions (Deno), Realtime (opcional para status de importação/triagem) e pg_cron. Plano **Pro R$125/mês** recomendado por backups e dados sensíveis de RH.

**Frontend: Claude Code + Supabase, publicado na Vercel.** Justificativa: vocês disseram duas vezes que "o desenvolvimento será Claude, Supabase e Vercel" e têm acesso direto a todo o banco atual — indicador de time técnico capaz de manter código. Por isso Claude Code (e não Lovable). Stack: React + Vite + TypeScript + Tailwind + shadcn/ui. Vercel Free no início; Pro R$95/mês para uso comercial com equipe.

**IA:** Claude Sonnet 4.6 (~US$3/Mtok in, US$15/Mtok out) para triagem de currículos e turnover — as duas IAs priorizadas. ~US$0,02 por currículo. Alternativa em volume: Claude Haiku 4.5 (US$0,80/US$4).

**E-mail:** Resend Free (100/dia) para o aviso de vencimento ao supervisor; Pro R$95/mês se crescer.

**Bibliotecas:** SheetJS (importação), pdf-lib (PDFs). **Automação:** Edge Functions + pg_cron (sem N8N/Zapier).

## 4. Segurança

- **RLS habilitado em 100% das tabelas**, com helpers SECURITY DEFINER (`has_role`, `is_full_access`, `is_hr`, `current_employee_id`, `is_manager_of`) e `search_path` fixo. Matriz conforme ESTRUTURA §2: TI/Diretoria tudo (escrita operacional com TI/RH), Gestor só equipe, Funcionário só próprios dados, turnover nunca visível ao Funcionário.
- **Autenticação:** e-mail/senha + magic link, sem signup público, usuários criados pela TI; SSO Google/Microsoft opcional no futuro. Sessão JWT com refresh; desativar `profiles.is_active` bloqueia acesso.
- **LGPD:** dados de RH (CPF, salário, endereço, currículos, motivos de desligamento) são pessoais; buckets privados com URL assinada de curta duração (≤ 10 min); minimização no envio à IA (turnover pseudonimizado, currículos sem CPF); IA apenas recomendatória (art. 20, revisão humana garantida pelo RH); política de retenção de currículos de candidatos não contratados (sugestão: 12 meses) com rotina de expurgo; auditoria em `audit_logs`.
- **Segredos:** `ANTHROPIC_API_KEY`, `RESEND_API_KEY` e `SUPABASE_SERVICE_ROLE_KEY` apenas em Supabase Secrets; frontend usa somente `VITE_SUPABASE_URL` e anon key via variáveis da Vercel. Nada hardcoded nem commitado.
- **Integridade:** entregas de EPI e movimentações imutáveis; gabarito de avaliação nunca exposto; validação de tipo/tamanho em uploads.

## 5. Performance

- **Carga esperada:** empresa única com centenas a poucos milhares de colaboradores (base migrada por planilhas); acesso simultâneo baixo/moderado, picos na carga inicial e em campanhas de treinamento. Supabase Pro comporta folgadamente.
- **Índices críticos:** `employees(team_id)`, `teams(manager_employee_id)` (RLS de gestor); `epi_deliveries(status, expires_at)` (cron de vencimento); `training_assignments(employee_id, status)` e `(due_date)`; `candidate_applications(job_opening_id, ai_score desc)`; `turnover_risk_scores(team_id, risk_score desc)`; `audit_logs(created_at desc)`.
- **Limites conhecidos:** Edge Function com timeout ~60s (CPU limitada) → importação em lotes de ~500 linhas e triagem em blocos de ~5 currículos por invocação, com retomada; payload de request ~6MB → planilhas sobem ao Storage e a função lê de lá; Resend Free 100 e-mails/dia → alertas agrupados por gestor (um e-mail com vários itens); rate limit da Anthropic → retry com backoff.
- **Frontend:** paginação server-side (50 por página), code splitting por módulo, vídeos de treinamento servidos do Storage com URL assinada; meta de carregamento de tela < 2s em 4G.