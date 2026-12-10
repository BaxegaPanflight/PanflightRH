# Estrutura Técnica — Plataforma Unificada de RH, Treinamento e EPI com IA

> **Caminho de build: Claude Code + Supabase + Vercel.** A escolha segue o que foi dito duas vezes nas respostas: "o projeto será desenvolvido no Claude, Supabase e Vercel". Há acesso direto a todo o banco de dados atual, o que indica capacidade técnica para manter o código. Por isso o caminho é Claude Code, e não Lovable.
>
> **Stack:**
> - **Frontend:** React + Vite + Tailwind + shadcn/ui, responsivo (mobile-first), publicado na Vercel.
> - **Backend:** Supabase (Postgres + RLS, Auth, Storage, Edge Functions, pg_cron).
>
> **Nomenclatura:**
> - Tabelas, colunas e RPCs: inglês snake_case.
> - Edge Functions e rotas: kebab-case.
>
> **Escopo desta etapa:** triagem de currículos e análise de turnover são as únicas IAs. Reconhecimento facial, QR code, assinatura digital e integração com folha, ponto ou ERP ficam fora (Fase 9).

---

## 1. Modelo de dados

### 1.1 Fundação e acesso (Fase 0)

**Enums**
- `app_role`: `ti`, `diretoria`, `gestor`, `rh`, `funcionario`
- `employee_status`: `active`, `on_leave`, `terminated`, `pending_setup`
- `training_assignment_status`: `pending`, `in_progress`, `completed`, `overdue`
- `epi_delivery_status`: `active`, `replaced`, `returned`, `corrected`
- `candidate_stage`: `received`, `screened`, `interview`, `approved`, `rejected`, `hired`
- `job_status`: `draft`, `open`, `closed`
- `import_status`: `uploaded`, `validating`, `processed`, `failed`

**companies** — Empresa dona dos dados. Prepara o sistema para mais de uma unidade.
- `id` uuid PK default `gen_random_uuid()`
- `name` text NOT NULL
- `cnpj` text unique
- `created_at` timestamptz NOT NULL default `now()`

**departments** — Setores da empresa.
- `id` uuid PK
- `company_id` uuid FK → `companies` NOT NULL
- `name` text NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`company_id`)

**teams** — Equipes. Cada equipe tem um gestor, que é o destinatário do aviso de vencimento de EPI.
- `id` uuid PK
- `department_id` uuid FK → `departments` NOT NULL
- `name` text NOT NULL
- `manager_employee_id` uuid FK → `employees` NULL
- `created_at` timestamptz default `now()`
- Índices: (`department_id`), (`manager_employee_id`)

**profiles** — Usuário autenticado (1:1 com `auth.users`) e seu vínculo com o colaborador.
- `id` uuid PK FK → `auth.users` ON DELETE CASCADE
- `full_name` text NOT NULL
- `email` text NOT NULL unique
- `employee_id` uuid FK → `employees` unique NULL
- `is_active` boolean NOT NULL default `true`
- `created_at` timestamptz default `now()`
- Índices: (`employee_id`)

**user_roles** — Perfil de acesso. Fica em tabela separada para evitar escalonamento de privilégio.
- `id` uuid PK
- `user_id` uuid FK → `profiles` NOT NULL
- `role` `app_role` NOT NULL
- unique (`user_id`, `role`)
- Índices: (`user_id`)

**app_settings** — Configurações gerais ajustadas pela TI (ex.: antecedência do aviso de EPI, modelo de e-mail).
- `key` text PK
- `value` jsonb NOT NULL
- `updated_by` uuid FK → `profiles`
- `updated_at` timestamptz default `now()`
- Valores iniciais:
  - `epi_alert_days_before` = 30
  - `epi_alert_repeat_days` = 7
  - `epi_alert_email_template`

**audit_logs** — Registro de quem alterou o quê. É imutável.
- `id` bigint PK identity
- `actor_id` uuid FK → `profiles`
- `table_name` text NOT NULL
- `record_id` uuid
- `action` text NOT NULL (`insert` / `update` / `delete` / `correction`)
- `old_data` jsonb
- `new_data` jsonb
- `created_at` timestamptz NOT NULL default `now()`
- Índices: (`table_name`, `record_id`), (`actor_id`), (`created_at` desc)

### 1.2 Migração de dados (Fase 1)

**data_imports** — Cada planilha enviada pela TI.
- `id` uuid PK
- `entity` text NOT NULL (`employees`, `job_positions`, `teams`, `training_history`, `hr_history`, `epi_items`, `epi_deliveries`)
- `file_path` text NOT NULL (bucket `imports`)
- `status` `import_status` NOT NULL default `'uploaded'`
- `total_rows` int default 0
- `success_rows` int default 0
- `error_rows` int default 0
- `created_by` uuid FK → `profiles` NOT NULL
- `created_at` timestamptz default `now()`
- `processed_at` timestamptz
- Índices: (`created_by`), (`status`), (`created_at` desc)

**data_import_errors** — Linhas rejeitadas, para correção e reimportação.
- `id` uuid PK
- `import_id` uuid FK → `data_imports` ON DELETE CASCADE NOT NULL
- `row_number` int NOT NULL
- `row_data` jsonb
- `error_message` text NOT NULL
- Índices: (`import_id`)

### 1.3 RH essencial (Fase 2)

**job_positions** — Cargos.
- `id` uuid PK
- `company_id` uuid FK NOT NULL
- `title` text NOT NULL
- `cbo_code` text
- `description` text
- `created_at` timestamptz default `now()`
- Índices: (`company_id`)

**employees** — Ficha do colaborador. É a entidade central.
- `id` uuid PK
- `company_id` uuid FK NOT NULL
- `team_id` uuid FK → `teams` NULL (se nulo, `status` = `pending_setup`)
- `job_position_id` uuid FK → `job_positions`
- `registration_number` text unique (matrícula)
- `full_name` text NOT NULL
- `cpf` text unique NOT NULL
- `birth_date` date
- `email` text
- `phone` text
- `address` jsonb
- `hire_date` date NOT NULL
- `termination_date` date
- `status` `employee_status` NOT NULL default `'active'`
- `salary` numeric(12,2)
- `candidate_id` uuid FK → `candidates` NULL
- `created_at` timestamptz default `now()`
- `updated_at` timestamptz default `now()`
- Índices: (`team_id`), (`job_position_id`), (`company_id`), (`status`), (`hire_date`), (`candidate_id`)

**employee_history** — Histórico funcional: movimentações de cargo, equipe e salário.
- `id` uuid PK
- `employee_id` uuid FK NOT NULL
- `event_type` text NOT NULL (`hire`, `promotion`, `transfer`, `salary_change`, `leave`, `return`)
- `from_value` jsonb
- `to_value` jsonb
- `effective_date` date NOT NULL
- `notes` text
- `created_by` uuid FK → `profiles`
- `created_at` timestamptz default `now()`
- Índices: (`employee_id`, `effective_date` desc)

**termination_reasons** — Catálogo de motivos de desligamento.
- `id` uuid PK
- `name` text NOT NULL unique
- `is_voluntary` boolean NOT NULL

**terminations** — Desligamentos. O motivo é obrigatório porque alimenta o turnover.
- `id` uuid PK
- `employee_id` uuid FK unique NOT NULL
- `termination_reason_id` uuid FK NOT NULL
- `termination_date` date NOT NULL
- `notes` text
- `created_by` uuid FK NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`termination_reason_id`), (`termination_date`)

**employee_documents** — Arquivos da ficha (bucket `employee-documents`).
- `id` uuid PK
- `employee_id` uuid FK NOT NULL
- `doc_type` text NOT NULL
- `file_path` text NOT NULL
- `uploaded_by` uuid FK
- `created_at` timestamptz default `now()`
- Índices: (`employee_id`)

### 1.4 Recrutamento e triagem por IA (Fase 3)

**job_openings** — Vagas.
- `id` uuid PK
- `job_position_id` uuid FK NOT NULL
- `department_id` uuid FK
- `title` text NOT NULL
- `requirements` text NOT NULL
- `desired_profile` text
- `status` `job_status` NOT NULL default `'draft'`
- `opened_at` date
- `closed_at` date
- `created_by` uuid FK NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`status`), (`job_position_id`), (`department_id`)

**candidates** — Candidatos.
- `id` uuid PK
- `full_name` text NOT NULL
- `email` text
- `phone` text
- `cpf` text
- `created_at` timestamptz default `now()`
- Índices: (`email`), (`cpf`)

**candidate_applications** — Candidatura de um candidato a uma vaga, com o resultado da IA.
- `id` uuid PK
- `job_opening_id` uuid FK NOT NULL
- `candidate_id` uuid FK NOT NULL
- `resume_path` text NOT NULL (bucket `resumes`)
- `resume_text` text
- `stage` `candidate_stage` NOT NULL default `'received'`
- Resultado da IA:
  - `ai_score` numeric(5,2)
  - `ai_summary` text
  - `ai_strengths` jsonb
  - `ai_gaps` jsonb
  - `ai_model` text
  - `ai_screened_at` timestamptz
- Decisão do RH:
  - `hr_decision_by` uuid FK → `profiles`
  - `hr_decision_at` timestamptz
  - `hr_notes` text
- `created_at` timestamptz default `now()`
- unique (`job_opening_id`, `candidate_id`)
- Índices: (`job_opening_id`, `ai_score` desc), (`candidate_id`), (`stage`)

**application_stage_history** — Etapas percorridas pelo candidato.
- `id` uuid PK
- `application_id` uuid FK NOT NULL
- `from_stage` `candidate_stage`
- `to_stage` `candidate_stage` NOT NULL
- `changed_by` uuid FK NOT NULL
- `notes` text
- `created_at` timestamptz default `now()`
- Índices: (`application_id`)

### 1.5 Treinamentos (Fase 4)

**courses** — Cursos.
- `id` uuid PK
- `title` text NOT NULL
- `description` text
- `workload_hours` numeric(5,1)
- `passing_score` numeric(5,2) default 70
- `validity_months` int (reciclagem)
- `is_mandatory` boolean default `false`
- `is_published` boolean default `false`
- `created_by` uuid FK
- `created_at` timestamptz default `now()`
- Índices: (`is_published`)

**course_modules** — Conteúdos do curso: vídeo, PDF ou texto (bucket `training-content`).
- `id` uuid PK
- `course_id` uuid FK ON DELETE CASCADE NOT NULL
- `title` text NOT NULL
- `content_type` text NOT NULL (`video`, `pdf`, `text`, `link`)
- `content_url` text
- `body` text
- `position` int NOT NULL
- Índices: (`course_id`, `position`)

**learning_paths** — Trilhas.
- `id` uuid PK
- `title` text NOT NULL
- `description` text
- `created_by` uuid FK
- `created_at` timestamptz default `now()`

**learning_path_courses** — Ligação entre trilha e cursos.
- `learning_path_id` uuid FK
- `course_id` uuid FK
- `position` int NOT NULL
- PK (`learning_path_id`, `course_id`)
- Índices: (`course_id`)

**assessments** — Avaliação do curso.
- `id` uuid PK
- `course_id` uuid FK unique NOT NULL
- `title` text NOT NULL
- `max_attempts` int default 3

**assessment_questions** — Perguntas da avaliação.
- `id` uuid PK
- `assessment_id` uuid FK ON DELETE CASCADE NOT NULL
- `question` text NOT NULL
- `options` jsonb NOT NULL
- `correct_option` int NOT NULL
- `position` int
- Índices: (`assessment_id`)

**training_assignments** — Atribuição de curso ou trilha a um colaborador, cargo ou setor, expandida por colaborador.
- `id` uuid PK
- `employee_id` uuid FK NOT NULL
- `course_id` uuid FK NULL
- `learning_path_id` uuid FK NULL
- CHECK: um dos dois (`course_id` ou `learning_path_id`) preenchido
- `assigned_by` uuid FK
- `assignment_source` text (`individual`, `job_position`, `department`, `onboarding`)
- `due_date` date
- `status` `training_assignment_status` NOT NULL default `'pending'`
- `progress_pct` numeric(5,2) default 0
- `started_at` timestamptz
- `completed_at` timestamptz
- `created_at` timestamptz default `now()`
- Índices: (`employee_id`, `status`), (`course_id`), (`learning_path_id`), (`due_date`)

**module_progress** — Progresso por módulo.
- `id` uuid PK
- `assignment_id` uuid FK NOT NULL
- `module_id` uuid FK NOT NULL
- `completed_at` timestamptz
- unique (`assignment_id`, `module_id`)
- Índices: (`module_id`)

**assessment_attempts** — Tentativas de avaliação.
- `id` uuid PK
- `assignment_id` uuid FK NOT NULL
- `assessment_id` uuid FK NOT NULL
- `answers` jsonb NOT NULL
- `score` numeric(5,2) NOT NULL
- `passed` boolean NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`assignment_id`), (`assessment_id`)

**certificates** — Certificados emitidos (bucket `certificates`).
- `id` uuid PK
- `assignment_id` uuid FK unique NOT NULL
- `employee_id` uuid FK NOT NULL
- `course_id` uuid FK NOT NULL
- `certificate_code` text unique NOT NULL
- `file_path` text
- `issued_at` timestamptz default `now()`
- `expires_at` date
- Índices: (`employee_id`), (`course_id`), (`expires_at`)

**training_history_legacy** — Histórico de treinamentos importado dos sistemas atuais.
- `id` uuid PK
- `employee_id` uuid FK NOT NULL
- `course_name` text NOT NULL
- `completed_at` date
- `score` numeric
- `workload_hours` numeric
- `import_id` uuid FK → `data_imports`
- Índices: (`employee_id`)

### 1.6 EPI (Fases 5 e 6)

**epi_items** — Tipos de EPI. A validade é obrigatória.
- `id` uuid PK
- `name` text NOT NULL
- `ca_number` text (Certificado de Aprovação)
- `ca_expiration` date
- `category` text
- `replacement_days` int NOT NULL CHECK > 0
- `unit` text default `'un'`
- `min_stock` int default 0
- `is_active` boolean default `true`
- `created_at` timestamptz default `now()`
- Índices: (`is_active`), (`ca_number`)

**epi_stock** — Saldo atual por EPI.
- `epi_item_id` uuid PK FK → `epi_items`
- `quantity` int NOT NULL default 0 CHECK >= 0
- `updated_at` timestamptz default `now()`

**epi_stock_movements** — Entradas, saídas e ajustes. É imutável.
- `id` uuid PK
- `epi_item_id` uuid FK NOT NULL
- `movement_type` text NOT NULL (`entry`, `delivery`, `adjustment`, `return`)
- `quantity` int NOT NULL
- `delivery_id` uuid FK → `epi_deliveries` NULL
- `notes` text
- `created_by` uuid FK NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`epi_item_id`, `created_at` desc), (`delivery_id`)

**epi_deliveries** — Entrega de EPI ao funcionário. Não pode ser apagada.
- `id` uuid PK
- `employee_id` uuid FK NOT NULL
- `epi_item_id` uuid FK NOT NULL
- `quantity` int NOT NULL CHECK > 0
- `delivered_at` date NOT NULL default `current_date`
- `expires_at` date NOT NULL (`delivered_at` + `replacement_days`)
- `delivered_by` uuid FK → `profiles` NOT NULL
- `status` `epi_delivery_status` NOT NULL default `'active'`
- `replaced_by_delivery_id` uuid FK → `epi_deliveries` NULL
- `paper_receipt_signed` boolean default `false`
- `notes` text
- `created_at` timestamptz default `now()`
- Índices: (`employee_id`, `delivered_at` desc), (`epi_item_id`), (`status`, `expires_at`)

**epi_delivery_corrections** — Correções de entrega, com autor.
- `id` uuid PK
- `delivery_id` uuid FK NOT NULL
- `field_name` text NOT NULL
- `old_value` text
- `new_value` text
- `reason` text NOT NULL
- `corrected_by` uuid FK NOT NULL
- `created_at` timestamptz default `now()`
- Índices: (`delivery_id`)

**epi_expiration_alerts** — Alerta de vencimento. É encerrado quando a troca é registrada.
- `id` uuid PK
- `delivery_id` uuid FK unique NOT NULL
- `manager_employee_id` uuid FK → `employees`
- `status` text NOT NULL default `'open'` (`open`, `scheduled`, `closed`)
- `scheduled_replacement_date` date
- `scheduled_by` uuid FK
- `last_email_sent_at` timestamptz
- `email_count` int default 0
- `closed_at` timestamptz
- `created_at` timestamptz default `now()`
- Índices: (`status`), (`manager_employee_id`), (`last_email_sent_at`)

**email_logs** — Registro dos e-mails enviados.
- `id` uuid PK
- `to_email` text NOT NULL
- `template` text NOT NULL
- `related_table` text
- `related_id` uuid
- `provider_id` text
- `status` text NOT NULL
- `error` text
- `created_at` timestamptz default `now()`
- Índices: (`related_table`, `related_id`), (`created_at` desc)

### 1.7 Turnover por IA (Fase 7)

**turnover_analysis_runs** — Cada execução da análise.
- `id` uuid PK
- `run_at` timestamptz default `now()`
- `ai_model` text
- `scope` text default `'company'`
- `status` text NOT NULL
- `summary` text
- `triggered_by` uuid FK NULL
- Índices: (`run_at` desc)

**turnover_risk_scores** — Risco de saída por colaborador, com os fatores explicativos.
- `id` uuid PK
- `run_id` uuid FK NOT NULL
- `employee_id` uuid FK NOT NULL
- `team_id` uuid FK
- `risk_score` numeric(5,2) NOT NULL (0–100)
- `risk_level` text NOT NULL (`low`, `medium`, `high`)
- `factors` jsonb NOT NULL
- `recommendation` text
- `created_at` timestamptz default `now()`
- Índices: (`run_id`), (`employee_id`), (`team_id`, `risk_score` desc)

**team_turnover_snapshots** — Agregado por equipe e período, para os painéis.
- `id` uuid PK
- `run_id` uuid FK
- `team_id` uuid FK NOT NULL
- `period_month` date NOT NULL
- `headcount` int
- `hires` int
- `terminations` int
- `turnover_rate` numeric(6,2)
- `avg_risk_score` numeric(5,2)
- Índices: (`team_id`, `period_month`)

### 1.8 Views (Fase 8)

- **`v_employee_epi_status`**: colaborador × EPI ativo, com dias para vencer e situação `ok` / `expiring` / `expired`.
- **`v_training_compliance`**: conclusão de treinamentos por equipe e setor.
- **`v_hr_kpis`**: headcount, admissões e desligamentos por mês.
- Todas as views usam `security_invoker = true`, para herdar o RLS das tabelas.

---

## 2. RLS e autenticação

### Autenticação

- **Login:** Supabase Auth com e-mail e senha, mais magic link como alternativa para funcionários no celular.
- **Sem cadastro aberto:** a TI cria os usuários pela Edge Function `admin-create-user`.
- **Redefinição de senha:** por e-mail (Resend como SMTP).
- **Funcionário sem e-mail corporativo:** o login usa o e-mail pessoal cadastrado.
- **Futuro:** SSO via OAuth (Google ou Microsoft) pode ser ativado depois.

### Funções auxiliares (SECURITY DEFINER, `search_path` fixo)

- `has_role(_user uuid, _role app_role) returns boolean`
- `is_full_access()`: retorna true se o usuário é `ti` ou `diretoria`
- `is_hr()`: retorna true se o usuário é `rh`
- `current_employee_id()`: retorna `profiles.employee_id` do `auth.uid()`
- `is_manager_of(_employee_id uuid) returns boolean`: o colaborador pertence a uma equipe cujo `manager_employee_id` = `current_employee_id()`

### Políticas por tabela

O perfil **Diretoria** tem acesso total, como foi respondido. Por segurança, porém, as escritas operacionais ficam com TI e RH; a Diretoria recebe escrita apenas onde está indicado.

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `companies`, `departments`, `teams`, `job_positions` | todos autenticados | TI | TI | TI |
| `profiles` | próprio; TI, Diretoria e RH: todos | TI (via função) | próprio (`full_name`); TI | TI |
| `user_roles` | próprio; TI | TI | TI | TI |
| `app_settings` | todos autenticados | TI | TI | TI |
| `audit_logs` | TI, Diretoria | apenas triggers | ninguém | ninguém |
| `data_imports`, `data_import_errors` | TI | TI | TI (via função) | TI |
| `employees` | TI, Diretoria, RH: todos; Gestor: `is_manager_of(id)`; Funcionário: `id = current_employee_id()` | TI, RH | TI, RH | ninguém (desligamento é lógico) |
| `employee_history`, `employee_documents` | mesma regra de `employees`, pelo `employee_id` | TI, RH | TI, RH | TI |
| `terminations`, `termination_reasons` | TI, Diretoria, RH; Gestor: da sua equipe | RH, TI | RH, TI | ninguém |
| `job_openings`, `candidates`, `candidate_applications`, `application_stage_history` | TI, Diretoria, RH | RH, TI | RH, TI (colunas `ai_*` só via service role) | RH, TI |
| `courses`, `course_modules`, `learning_paths`, `learning_path_courses`, `assessments` | todos autenticados (Funcionário só `is_published`) | RH, TI | RH, TI | RH, TI |
| `assessment_questions` | RH, TI; Funcionário só pela RPC `get_assessment_for_attempt` (sem `correct_option`) | RH, TI | RH, TI | RH, TI |
| `training_assignments`, `module_progress`, `certificates`, `training_history_legacy` | TI, Diretoria, RH; Gestor: equipe; Funcionário: próprios | RH, TI; `module_progress`: próprio Funcionário | RH, TI; Funcionário: só progresso próprio via RPC | RH, TI |
| `assessment_attempts` | igual a `training_assignments` | via RPC `submit_assessment_attempt` | ninguém | ninguém |
| `epi_items`, `epi_stock` | todos autenticados | RH, TI | RH, TI (estoque só via RPC) | TI |
| `epi_stock_movements` | TI, Diretoria, RH | via RPC | ninguém | ninguém |
| `epi_deliveries` | TI, Diretoria, RH; Gestor: equipe; Funcionário: próprias | RH, TI via `register_epi_delivery` | apenas via `correct_epi_delivery` | **ninguém** (histórico não pode ser apagado) |
| `epi_delivery_corrections` | mesma regra de `epi_deliveries` | via RPC | ninguém | ninguém |
| `epi_expiration_alerts` | TI, Diretoria, RH; Gestor: `manager_employee_id = current_employee_id()` | service role (cron) | Gestor (agendar), RH, TI | ninguém |
| `email_logs` | TI | service role | ninguém | ninguém |
| `turnover_analysis_runs`, `turnover_risk_scores`, `team_turnover_snapshots` | TI, Diretoria, RH; Gestor: só a sua equipe; **Funcionário: nunca** | service role | ninguém | TI |

### Storage (buckets privados, URLs assinadas)

- **`imports`**: apenas TI.
- **`resumes`**: RH, TI e Diretoria.
- **`employee-documents`**: mesma regra de `employees`.
- **`training-content`**: leitura para todos os autenticados; escrita para RH e TI.
- **`certificates`**: o dono, o Gestor da equipe, RH, TI e Diretoria.

---

## 3. Functions/endpoints

### Postgres RPCs e triggers

**Acesso e cadastro**
- `has_role`, `is_full_access`, `is_hr`, `current_employee_id`, `is_manager_of`: helpers de RLS.
- `trg_audit_log`: trigger genérico que grava em `audit_logs` (`employees`, `epi_deliveries`, `terminations`, `user_roles`, `candidate_applications`).
- `trg_employee_pending_setup`: marca `status = 'pending_setup'` quando `team_id` é nulo ou a equipe não tem gestor.
- `register_termination(employee_id, termination_reason_id, termination_date, notes)`: exige motivo, grava em `terminations`, atualiza `employees` e cria o evento em `employee_history`.
- `hire_candidate(application_id, team_id, job_position_id, hire_date)`: cria o `employees` a partir do candidato, muda `stage` para `hired` e dispara `assign_onboarding_trainings`.
- `move_application_stage(application_id, to_stage, notes)`: atualiza a etapa, grava em `application_stage_history` e registra a decisão do RH.

**Treinamentos**
- `assign_training(target_type, target_id, course_id, learning_path_id, due_date)`: expande a atribuição por colaborador, cargo ou setor.
- `assign_onboarding_trainings(employee_id)`: atribui a integração aos recém-admitidos.
- `complete_module(assignment_id, module_id)`: grava o progresso e recalcula `progress_pct`.
- `get_assessment_for_attempt(assessment_id)`: devolve as perguntas sem o gabarito.
- `submit_assessment_attempt(assignment_id, answers)`: corrige no servidor, respeita `max_attempts` e, se aprovado, conclui o curso e emite o registro em `certificates`.

**EPI**
- `register_epi_delivery(employee_id, epi_item_id, quantity, delivered_at, notes)`:
  - bloqueia a entrega se `epi_stock.quantity < quantity`;
  - baixa o estoque e cria o `epi_stock_movements`;
  - calcula `expires_at`.
- `register_epi_replacement(old_delivery_id, quantity, delivered_at)`:
  - cria a nova entrega e marca a antiga como `replaced`;
  - fecha o `epi_expiration_alerts`, iniciando nova contagem.
- `register_epi_stock_entry(epi_item_id, quantity, notes)`: entrada de estoque.
- `correct_epi_delivery(delivery_id, field_name, new_value, reason)`: correção auditada em `epi_delivery_corrections`.
- `schedule_epi_replacement(alert_id, date)`: o Gestor agenda a troca e o alerta passa a `scheduled`.
- `generate_epi_expiration_alerts()`: cria ou atualiza os alertas de entregas ativas com `expires_at` ≤ hoje + `epi_alert_days_before`.

**Painéis**
- `refresh_turnover_snapshots(period_month)`: calcula as métricas determinísticas por equipe.
- `get_dashboard_kpis(scope_team_id)`: indicadores para Diretoria, RH e Gestor, respeitando o RLS.

### Supabase Edge Functions (Deno)

| Nome | O que faz | Quando |
|---|---|---|
| `admin-create-user` | Cria o usuário no Auth, o `profiles` e o `user_roles`, e vincula ao `employee_id` | TI clica em "Criar usuário" |
| `process-data-import` | Lê o CSV/XLSX do bucket `imports`, valida linha a linha, insere e grava `data_import_errors` | TI envia a planilha ou reimporta |
| `parse-resume` | Extrai o texto do PDF/DOCX para `resume_text` | Upload de currículo |
| `screen-resumes` | Envia vaga + currículo à IA; grava `ai_score`, `ai_summary`, `ai_strengths`, `ai_gaps` e muda `stage` para `screened` | RH clica em "Triar com IA" (um ou em lote) |
| `analyze-turnover` | Monta os dados anonimizados (tempo de casa, movimentações, treinamentos, motivos de saída), chama a IA e grava `turnover_risk_scores` e `team_turnover_snapshots` | Cron mensal ou manual por TI, Diretoria ou RH |
| `send-epi-expiration-emails` | Roda `generate_epi_expiration_alerts`, envia e-mail ao gestor (repetindo a cada `epi_alert_repeat_days` até a troca) e grava `email_logs` | Cron diário às 07:00 |
| `send-training-reminders` | Marca atribuições como `overdue` (o e-mail de lembrete é opcional e pode ficar desligado em `app_settings`) | Cron diário |
| `generate-certificate-pdf` | Gera o PDF no bucket `certificates` | Após aprovação na avaliação |
| `generate-epi-sheet-pdf` | Gera a ficha de EPI do colaborador para assinatura em papel | RH clica em "Emitir ficha" |

### Agendamentos (pg_cron + pg_net)

- `send-epi-expiration-emails`: diário, `0 10 * * *` UTC.
- `send-training-reminders`: diário.
- `analyze-turnover`: mensal, dia 1.
- `refresh_turnover_snapshots`: mensal.

---

## 4. Páginas do frontend

Todas são responsivas (mobile-first). O menu se adapta ao perfil do usuário.

### Geral

| Rota | Propósito |
|---|---|
| `/login` | Login por e-mail e senha ou magic link. |
| `/reset-password` | Redefinição de senha. |
| `/dashboard` | Início por perfil: executivo (TI/Diretoria), equipe (Gestor), operação (RH), "meus pendentes" (Funcionário). |
| `/my-profile` | Funcionário confere seus dados cadastrais. |

### Administração (TI)

| Rota | Propósito |
|---|---|
| `/admin/users` | Criar usuários, atribuir perfis, ativar e desativar acessos. |
| `/admin/org-structure` | Setores, equipes e gestor de cada equipe; lista os colaboradores com `pending_setup`. |
| `/admin/job-positions` | Cadastro de cargos. |
| `/admin/data-imports` | Envio de planilhas por entidade, com modelos para download. |
| `/admin/data-imports/:id` | Relatório de importação, linhas rejeitadas e botão de reimportar. |
| `/admin/settings` | Antecedência e repetição do aviso de EPI e modelos de e-mail. |
| `/admin/audit-logs` | Consulta de quem alterou o quê. |

### RH — pessoas

| Rota | Propósito |
|---|---|
| `/employees` | Lista filtrada por setor, equipe e status (o Gestor vê só a sua equipe). |
| `/employees/new` | Admissão manual. |
| `/employees/:id` | Ficha completa em abas: dados, histórico funcional, documentos, treinamentos, EPIs e risco de turnover (este último não aparece para o Funcionário). |
| `/employees/:id/termination` | Registrar desligamento com motivo obrigatório. |
| `/termination-reasons` | Catálogo de motivos de saída. |

### Recrutamento

| Rota | Propósito |
|---|---|
| `/recruitment/job-openings` | Lista de vagas. |
| `/recruitment/job-openings/new` | Criar vaga com cargo, requisitos e perfil desejado. |
| `/recruitment/job-openings/:id` | Candidatos ranqueados por `ai_score`, upload em lote de currículos e botão "Triar com IA". |
| `/recruitment/applications/:id` | Currículo, justificativa da IA, aprovar ou descartar, mudar etapa e contratar. A IA é apenas recomendação; a decisão é do RH. |

### Treinamentos

| Rota | Propósito |
|---|---|
| `/trainings/courses` | Catálogo de cursos (RH). |
| `/trainings/courses/new` | Criar curso com módulos e avaliação. |
| `/trainings/courses/:id/edit` | Editar curso com módulos e avaliação. |
| `/trainings/learning-paths` | Trilhas de treinamento. |
| `/trainings/assignments` | Atribuir por colaborador, cargo ou setor e acompanhar status. |
| `/trainings/team` | Gestor acompanha pendentes, em andamento, concluídos e atrasados da equipe. |
| `/my-trainings` | Funcionário vê seus treinamentos atribuídos e prazos. |
| `/my-trainings/:assignmentId` | Player de conteúdo por módulo. |
| `/my-trainings/:assignmentId/assessment` | Realizar a avaliação. |
| `/my-certificates` | Histórico e download de certificados. |

### EPI

| Rota | Propósito |
|---|---|
| `/epi/items` | Tipos de EPI, com CA e prazo de troca obrigatório. |
| `/epi/stock` | Saldo, entradas e alerta de estoque mínimo. |
| `/epi/deliveries/new` | Registrar entrega; bloqueia se não houver saldo. |
| `/epi/deliveries` | Histórico de entregas e correções auditadas. |
| `/epi/expirations` | EPIs vencendo e vencidos e trocas agendadas (RH e Gestor). |
| `/epi/employee/:employeeId` | Ficha de EPI do colaborador e emissão do PDF. |
| `/my-epis` | Funcionário vê o que recebeu, as datas e as próximas trocas. |

### Turnover e painéis

| Rota | Propósito |
|---|---|
| `/turnover` | Risco de saída por colaborador e equipe, com fatores. O Gestor vê só a sua equipe; serve para ação preventiva, não para decisão automática. |
| `/turnover/:employeeId` | Detalhe dos fatores e recomendação. |
| `/reports/executive` | Headcount, admissões, desligamentos, turnover, conclusão de treinamentos e situação de EPIs. |

---

## 5. Integrações externas

Todas as chamadas a terceiros passam por Supabase Edge Functions. As chaves ficam em Supabase Secrets e nunca no frontend.

**Anthropic — Claude Sonnet 4.6** (US$3/Mtok in, US$15/Mtok out)
- **Usado em:** `screen-resumes` e `analyze-turnover`.
- **Por quê:** são as duas IAs prioritárias que vocês definiram. O Sonnet tem raciocínio sólido para comparar currículo com requisitos e explicar fatores de risco em português, e fica alinhado ao uso de Claude que vocês já escolheram.
- **Custo estimado:** uma triagem tem cerca de 4k tokens de entrada e 600 de saída, perto de US$0,02 por currículo. A análise de turnover é mensal.
- **Alternativa barata:** Claude Haiku 4.5 (US$0,80/US$4) para triagem em grande volume.

**Resend — e-mail**
- **Usado em:** `send-epi-expiration-emails`, além do SMTP do Auth (redefinição de senha e magic link).
- **Por quê:** é o requisito explícito de "e-mail ao supervisor para agendar a troca".
- **Plano:** Free (100/dia) basta no início; Pro R$95/mês se o volume de alertas crescer.

**Biblioteca de PDF no Deno (pdf-lib)**
- **Usado em:** extração de texto em `parse-resume` e geração em `generate-certificate-pdf` e `generate-epi-sheet-pdf`.
- **Custo:** nenhum serviço pago.

**Biblioteca de planilha (SheetJS) em `process-data-import`**
- **Por quê:** a carga inicial vem das planilhas que você vai exportar do banco atual.

**Vercel — hospedagem do frontend**
- **Por quê:** escolhida por vocês.
- **Plano:** Free para começar; Pro R$95/mês se for uso comercial com equipe.

### Custos de referência

- **Supabase Pro:** R$125/mês. Recomendado por causa dos backups, dos dados sensíveis de RH e dos buckets de documentos, currículos e conteúdos.
- **Vercel:** Free ou Pro R$95/mês.
- **Resend:** Free ou Pro R$95/mês.
- **Claude Sonnet 4.6:** pago por uso.

### Fora do escopo agora (Fase 9)

- Reconhecimento facial (a avaliar).
- Leitura de QR code ou código de barras.
- Assinatura digital do termo de EPI.
- Integração com folha, ponto ou ERP.
- Outras IAs.

O modelo já prevê ganchos para essas evoluções: `paper_receipt_signed`, `epi_stock_movements` e `registration_number`. Elas entrarão como novas Edge Functions, sem mudar a nomenclatura definida aqui.