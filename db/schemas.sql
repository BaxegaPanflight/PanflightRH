-- db/schemas.sql (PostgreSQL / Supabase)

-- --------------------------------------------------------------------
-- 1. Função de updated_at, usada por todas as tabelas
-- --------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- --------------------------------------------------------------------
-- 2. Tipos
-- --------------------------------------------------------------------
CREATE TYPE public.app_role AS ENUM ('ti','diretoria','gestor','rh','funcionario');
CREATE TYPE public.employee_status AS ENUM ('active','on_leave','terminated','pending_setup');
CREATE TYPE public.training_assignment_status AS ENUM ('pending','in_progress','completed','overdue');
CREATE TYPE public.epi_delivery_status AS ENUM ('active','replaced','returned','corrected');
CREATE TYPE public.candidate_stage AS ENUM ('received','screened','interview','approved','rejected','hired');
CREATE TYPE public.job_status AS ENUM ('draft','open','closed');
CREATE TYPE public.import_status AS ENUM ('uploaded','validating','processed','failed');

-- --------------------------------------------------------------------
-- 3. Tabelas, com Row Level Security ligado
-- --------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cnpj text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.companies enable row level security;
create trigger trg_companies_updated_at
  before update on public.companies
  for each row execute function public.set_updated_at();

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.departments enable row level security;
create index idx_departments_company_id on public.departments (company_id);
create trigger trg_departments_updated_at
  before update on public.departments
  for each row execute function public.set_updated_at();

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null,
  name text not null,
  manager_employee_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.teams enable row level security;
create index idx_teams_department_id on public.teams (department_id);
create index idx_teams_manager_employee_id on public.teams (manager_employee_id);
create trigger trg_teams_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

create table public.profiles (
  id uuid primary key,
  full_name text not null,
  email text not null unique,
  employee_id uuid unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, role)
);
alter table public.user_roles enable row level security;
create index idx_user_roles_user_id on public.user_roles (user_id);
create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

create table public.app_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create index idx_app_settings_updated_by on public.app_settings (updated_by);
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert','update','delete','correction')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.audit_logs enable row level security;
create index idx_audit_logs_table_name_record_id on public.audit_logs (table_name, record_id);
create index idx_audit_logs_created_at_desc on public.audit_logs (created_at desc);
create index idx_audit_logs_actor_id on public.audit_logs (actor_id);
create trigger trg_audit_logs_updated_at
  before update on public.audit_logs
  for each row execute function public.set_updated_at();

create table public.data_imports (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('employees','job_positions','teams','training_history','hr_history','epi_items','epi_deliveries')),
  file_path text not null,
  status public.import_status not null default 'uploaded',
  total_rows int not null default 0,
  success_rows int not null default 0,
  error_rows int not null default 0,
  created_by uuid not null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.data_imports enable row level security;
create index idx_data_imports_status on public.data_imports (status);
create index idx_data_imports_created_at_desc on public.data_imports (created_at desc);
create index idx_data_imports_created_by on public.data_imports (created_by);
create trigger trg_data_imports_updated_at
  before update on public.data_imports
  for each row execute function public.set_updated_at();

create table public.data_import_errors (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null,
  row_number int not null,
  row_data jsonb,
  error_message text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.data_import_errors enable row level security;
create index idx_data_import_errors_import_id on public.data_import_errors (import_id);
create trigger trg_data_import_errors_updated_at
  before update on public.data_import_errors
  for each row execute function public.set_updated_at();

create table public.job_positions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  title text not null,
  cbo_code text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.job_positions enable row level security;
create index idx_job_positions_company_id on public.job_positions (company_id);
create trigger trg_job_positions_updated_at
  before update on public.job_positions
  for each row execute function public.set_updated_at();

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  team_id uuid,
  job_position_id uuid,
  registration_number text unique,
  full_name text not null,
  cpf text not null unique,
  birth_date date,
  email text,
  phone text,
  address jsonb,
  hire_date date not null,
  termination_date date,
  status public.employee_status not null default 'active',
  salary numeric(12,2) check (salary >= 0),
  candidate_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (termination_date is null or termination_date >= hire_date)
);
alter table public.employees enable row level security;
create index idx_employees_status on public.employees (status);
create index idx_employees_hire_date on public.employees (hire_date);
create index idx_employees_company_id on public.employees (company_id);
create index idx_employees_team_id on public.employees (team_id);
create index idx_employees_job_position_id on public.employees (job_position_id);
create index idx_employees_candidate_id on public.employees (candidate_id);
create trigger trg_employees_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

create table public.employee_history (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  event_type text not null check (event_type in ('hire','promotion','transfer','salary_change','leave','return')),
  from_value jsonb,
  to_value jsonb,
  effective_date date not null,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employee_history enable row level security;
create index idx_employee_history_employee_id_effective_date_desc on public.employee_history (employee_id, effective_date desc);
create index idx_employee_history_employee_id on public.employee_history (employee_id);
create index idx_employee_history_created_by on public.employee_history (created_by);
create trigger trg_employee_history_updated_at
  before update on public.employee_history
  for each row execute function public.set_updated_at();

create table public.termination_reasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_voluntary boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.termination_reasons enable row level security;
create trigger trg_termination_reasons_updated_at
  before update on public.termination_reasons
  for each row execute function public.set_updated_at();

create table public.terminations (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null unique,
  termination_reason_id uuid not null,
  termination_date date not null,
  notes text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.terminations enable row level security;
create index idx_terminations_termination_date on public.terminations (termination_date);
create index idx_terminations_termination_reason_id on public.terminations (termination_reason_id);
create index idx_terminations_created_by on public.terminations (created_by);
create trigger trg_terminations_updated_at
  before update on public.terminations
  for each row execute function public.set_updated_at();

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  doc_type text not null,
  file_path text not null,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employee_documents enable row level security;
create index idx_employee_documents_employee_id on public.employee_documents (employee_id);
create index idx_employee_documents_uploaded_by on public.employee_documents (uploaded_by);
create trigger trg_employee_documents_updated_at
  before update on public.employee_documents
  for each row execute function public.set_updated_at();

create table public.job_openings (
  id uuid primary key default gen_random_uuid(),
  job_position_id uuid not null,
  department_id uuid,
  title text not null,
  requirements text not null,
  desired_profile text,
  status public.job_status not null default 'draft',
  opened_at date,
  closed_at date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closed_at is null or opened_at is null or closed_at >= opened_at)
);
alter table public.job_openings enable row level security;
create index idx_job_openings_status on public.job_openings (status);
create index idx_job_openings_job_position_id on public.job_openings (job_position_id);
create index idx_job_openings_department_id on public.job_openings (department_id);
create index idx_job_openings_created_by on public.job_openings (created_by);
create trigger trg_job_openings_updated_at
  before update on public.job_openings
  for each row execute function public.set_updated_at();

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text,
  phone text,
  cpf text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.candidates enable row level security;
create index idx_candidates_email on public.candidates (email);
create index idx_candidates_cpf on public.candidates (cpf);
create trigger trg_candidates_updated_at
  before update on public.candidates
  for each row execute function public.set_updated_at();

create table public.candidate_applications (
  id uuid primary key default gen_random_uuid(),
  job_opening_id uuid not null,
  candidate_id uuid not null,
  resume_path text not null,
  resume_text text,
  stage public.candidate_stage not null default 'received',
  ai_score numeric(5,2) check (ai_score between 0 and 100),
  ai_summary text,
  ai_strengths jsonb,
  ai_gaps jsonb,
  ai_model text,
  ai_screened_at timestamptz,
  hr_decision_by uuid,
  hr_decision_at timestamptz,
  hr_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_opening_id, candidate_id)
);
alter table public.candidate_applications enable row level security;
create index idx_candidate_applications_job_opening_id_ai_score_desc on public.candidate_applications (job_opening_id, ai_score desc);
create index idx_candidate_applications_stage on public.candidate_applications (stage);
create index idx_candidate_applications_job_opening_id on public.candidate_applications (job_opening_id);
create index idx_candidate_applications_candidate_id on public.candidate_applications (candidate_id);
create index idx_candidate_applications_hr_decision_by on public.candidate_applications (hr_decision_by);
create trigger trg_candidate_applications_updated_at
  before update on public.candidate_applications
  for each row execute function public.set_updated_at();

create table public.application_stage_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null,
  from_stage public.candidate_stage,
  to_stage public.candidate_stage not null,
  changed_by uuid not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.application_stage_history enable row level security;
create index idx_application_stage_history_application_id on public.application_stage_history (application_id);
create index idx_application_stage_history_changed_by on public.application_stage_history (changed_by);
create trigger trg_application_stage_history_updated_at
  before update on public.application_stage_history
  for each row execute function public.set_updated_at();

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  workload_hours numeric(5,1) check (workload_hours >= 0),
  passing_score numeric(5,2) not null default 70 check (passing_score between 0 and 100),
  validity_months int check (validity_months > 0),
  is_mandatory boolean not null default false,
  is_published boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.courses enable row level security;
create index idx_courses_is_published on public.courses (is_published);
create index idx_courses_created_by on public.courses (created_by);
create trigger trg_courses_updated_at
  before update on public.courses
  for each row execute function public.set_updated_at();

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null,
  title text not null,
  content_type text not null check (content_type in ('video','pdf','text','link')),
  content_url text,
  body text,
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.course_modules enable row level security;
create index idx_course_modules_course_id_position on public.course_modules (course_id, position);
create index idx_course_modules_course_id on public.course_modules (course_id);
create trigger trg_course_modules_updated_at
  before update on public.course_modules
  for each row execute function public.set_updated_at();

create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.learning_paths enable row level security;
create index idx_learning_paths_created_by on public.learning_paths (created_by);
create trigger trg_learning_paths_updated_at
  before update on public.learning_paths
  for each row execute function public.set_updated_at();

create table public.learning_path_courses (
  id uuid primary key default gen_random_uuid(),
  learning_path_id uuid not null,
  course_id uuid not null,
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (learning_path_id, course_id)
);
alter table public.learning_path_courses enable row level security;
create index idx_learning_path_courses_learning_path_id on public.learning_path_courses (learning_path_id);
create index idx_learning_path_courses_course_id on public.learning_path_courses (course_id);
create trigger trg_learning_path_courses_updated_at
  before update on public.learning_path_courses
  for each row execute function public.set_updated_at();

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null unique,
  title text not null,
  max_attempts int not null default 3 check (max_attempts > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.assessments enable row level security;
create trigger trg_assessments_updated_at
  before update on public.assessments
  for each row execute function public.set_updated_at();

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  question text not null,
  options jsonb not null,
  correct_option int not null check (correct_option >= 0),
  position int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.assessment_questions enable row level security;
create index idx_assessment_questions_assessment_id on public.assessment_questions (assessment_id);
create trigger trg_assessment_questions_updated_at
  before update on public.assessment_questions
  for each row execute function public.set_updated_at();

create table public.training_assignments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  course_id uuid,
  learning_path_id uuid,
  assigned_by uuid,
  assignment_source text check (assignment_source in ('individual','job_position','department','onboarding')),
  due_date date,
  status public.training_assignment_status not null default 'pending',
  progress_pct numeric(5,2) not null default 0 check (progress_pct between 0 and 100),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (course_id is not null or learning_path_id is not null)
);
alter table public.training_assignments enable row level security;
create index idx_training_assignments_employee_id_status on public.training_assignments (employee_id, status);
create index idx_training_assignments_due_date on public.training_assignments (due_date);
create index idx_training_assignments_employee_id on public.training_assignments (employee_id);
create index idx_training_assignments_course_id on public.training_assignments (course_id);
create index idx_training_assignments_learning_path_id on public.training_assignments (learning_path_id);
create index idx_training_assignments_assigned_by on public.training_assignments (assigned_by);
create trigger trg_training_assignments_updated_at
  before update on public.training_assignments
  for each row execute function public.set_updated_at();

create table public.module_progress (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null,
  module_id uuid not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, module_id)
);
alter table public.module_progress enable row level security;
create index idx_module_progress_assignment_id on public.module_progress (assignment_id);
create index idx_module_progress_module_id on public.module_progress (module_id);
create trigger trg_module_progress_updated_at
  before update on public.module_progress
  for each row execute function public.set_updated_at();

create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null,
  assessment_id uuid not null,
  answers jsonb not null,
  score numeric(5,2) not null check (score between 0 and 100),
  passed boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.assessment_attempts enable row level security;
create index idx_assessment_attempts_assignment_id on public.assessment_attempts (assignment_id);
create index idx_assessment_attempts_assessment_id on public.assessment_attempts (assessment_id);
create trigger trg_assessment_attempts_updated_at
  before update on public.assessment_attempts
  for each row execute function public.set_updated_at();

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique,
  employee_id uuid not null,
  course_id uuid not null,
  certificate_code text not null unique,
  file_path text,
  issued_at timestamptz not null default now(),
  expires_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.certificates enable row level security;
create index idx_certificates_expires_at on public.certificates (expires_at);
create index idx_certificates_employee_id on public.certificates (employee_id);
create index idx_certificates_course_id on public.certificates (course_id);
create trigger trg_certificates_updated_at
  before update on public.certificates
  for each row execute function public.set_updated_at();

create table public.training_history_legacy (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  course_name text not null,
  completed_at date,
  score numeric,
  workload_hours numeric,
  import_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.training_history_legacy enable row level security;
create index idx_training_history_legacy_employee_id on public.training_history_legacy (employee_id);
create index idx_training_history_legacy_import_id on public.training_history_legacy (import_id);
create trigger trg_training_history_legacy_updated_at
  before update on public.training_history_legacy
  for each row execute function public.set_updated_at();

create table public.epi_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  ca_number text,
  ca_expiration date,
  category text,
  replacement_days int not null check (replacement_days > 0),
  unit text not null default 'un',
  min_stock int not null default 0 check (min_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.epi_items enable row level security;
create index idx_epi_items_is_active on public.epi_items (is_active);
create index idx_epi_items_ca_number on public.epi_items (ca_number);
create trigger trg_epi_items_updated_at
  before update on public.epi_items
  for each row execute function public.set_updated_at();

create table public.epi_stock (
  id uuid primary key default gen_random_uuid(),
  epi_item_id uuid not null unique,
  quantity int not null default 0 check (quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.epi_stock enable row level security;
create trigger trg_epi_stock_updated_at
  before update on public.epi_stock
  for each row execute function public.set_updated_at();

create table public.epi_stock_movements (
  id uuid primary key default gen_random_uuid(),
  epi_item_id uuid not null,
  movement_type text not null check (movement_type in ('entry','delivery','adjustment','return')),
  quantity int not null,
  delivery_id uuid,
  notes text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.epi_stock_movements enable row level security;
create index idx_epi_stock_movements_epi_item_id_created_at_desc on public.epi_stock_movements (epi_item_id, created_at desc);
create index idx_epi_stock_movements_epi_item_id on public.epi_stock_movements (epi_item_id);
create index idx_epi_stock_movements_delivery_id on public.epi_stock_movements (delivery_id);
create index idx_epi_stock_movements_created_by on public.epi_stock_movements (created_by);
create trigger trg_epi_stock_movements_updated_at
  before update on public.epi_stock_movements
  for each row execute function public.set_updated_at();

create table public.epi_deliveries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  epi_item_id uuid not null,
  quantity int not null check (quantity > 0),
  delivered_at date not null default current_date,
  expires_at date not null,
  delivered_by uuid not null,
  status public.epi_delivery_status not null default 'active',
  replaced_by_delivery_id uuid,
  paper_receipt_signed boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at >= delivered_at)
);
alter table public.epi_deliveries enable row level security;
create index idx_epi_deliveries_employee_id_delivered_at_desc on public.epi_deliveries (employee_id, delivered_at desc);
create index idx_epi_deliveries_status_expires_at on public.epi_deliveries (status, expires_at);
create index idx_epi_deliveries_employee_id on public.epi_deliveries (employee_id);
create index idx_epi_deliveries_epi_item_id on public.epi_deliveries (epi_item_id);
create index idx_epi_deliveries_delivered_by on public.epi_deliveries (delivered_by);
create index idx_epi_deliveries_replaced_by_delivery_id on public.epi_deliveries (replaced_by_delivery_id);
create trigger trg_epi_deliveries_updated_at
  before update on public.epi_deliveries
  for each row execute function public.set_updated_at();

create table public.epi_delivery_corrections (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null,
  field_name text not null,
  old_value text,
  new_value text,
  reason text not null,
  corrected_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.epi_delivery_corrections enable row level security;
create index idx_epi_delivery_corrections_delivery_id on public.epi_delivery_corrections (delivery_id);
create index idx_epi_delivery_corrections_corrected_by on public.epi_delivery_corrections (corrected_by);
create trigger trg_epi_delivery_corrections_updated_at
  before update on public.epi_delivery_corrections
  for each row execute function public.set_updated_at();

create table public.epi_expiration_alerts (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null unique,
  manager_employee_id uuid,
  status text not null default 'open' check (status in ('open','scheduled','closed')),
  scheduled_replacement_date date,
  scheduled_by uuid,
  last_email_sent_at timestamptz,
  email_count int not null default 0 check (email_count >= 0),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.epi_expiration_alerts enable row level security;
create index idx_epi_expiration_alerts_status on public.epi_expiration_alerts (status);
create index idx_epi_expiration_alerts_last_email_sent_at on public.epi_expiration_alerts (last_email_sent_at);
create index idx_epi_expiration_alerts_manager_employee_id on public.epi_expiration_alerts (manager_employee_id);
create index idx_epi_expiration_alerts_scheduled_by on public.epi_expiration_alerts (scheduled_by);
create trigger trg_epi_expiration_alerts_updated_at
  before update on public.epi_expiration_alerts
  for each row execute function public.set_updated_at();

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  template text not null,
  related_table text,
  related_id uuid,
  provider_id text,
  status text not null,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_logs enable row level security;
create index idx_email_logs_related_table_related_id on public.email_logs (related_table, related_id);
create index idx_email_logs_created_at_desc on public.email_logs (created_at desc);
create trigger trg_email_logs_updated_at
  before update on public.email_logs
  for each row execute function public.set_updated_at();

create table public.turnover_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  run_at timestamptz not null default now(),
  ai_model text,
  scope text not null default 'company',
  status text not null,
  summary text,
  triggered_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.turnover_analysis_runs enable row level security;
create index idx_turnover_analysis_runs_run_at_desc on public.turnover_analysis_runs (run_at desc);
create index idx_turnover_analysis_runs_triggered_by on public.turnover_analysis_runs (triggered_by);
create trigger trg_turnover_analysis_runs_updated_at
  before update on public.turnover_analysis_runs
  for each row execute function public.set_updated_at();

create table public.turnover_risk_scores (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  employee_id uuid not null,
  team_id uuid,
  risk_score numeric(5,2) not null check (risk_score between 0 and 100),
  risk_level text not null check (risk_level in ('low','medium','high')),
  factors jsonb not null,
  recommendation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.turnover_risk_scores enable row level security;
create index idx_turnover_risk_scores_team_id_risk_score_desc on public.turnover_risk_scores (team_id, risk_score desc);
create index idx_turnover_risk_scores_run_id on public.turnover_risk_scores (run_id);
create index idx_turnover_risk_scores_employee_id on public.turnover_risk_scores (employee_id);
create index idx_turnover_risk_scores_team_id on public.turnover_risk_scores (team_id);
create trigger trg_turnover_risk_scores_updated_at
  before update on public.turnover_risk_scores
  for each row execute function public.set_updated_at();

create table public.team_turnover_snapshots (
  id uuid primary key default gen_random_uuid(),
  run_id uuid,
  team_id uuid not null,
  period_month date not null,
  headcount int check (headcount >= 0),
  hires int check (hires >= 0),
  terminations int check (terminations >= 0),
  turnover_rate numeric(6,2),
  avg_risk_score numeric(5,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.team_turnover_snapshots enable row level security;
create index idx_team_turnover_snapshots_team_id_period_month on public.team_turnover_snapshots (team_id, period_month);
create index idx_team_turnover_snapshots_run_id on public.team_turnover_snapshots (run_id);
create index idx_team_turnover_snapshots_team_id on public.team_turnover_snapshots (team_id);
create trigger trg_team_turnover_snapshots_updated_at
  before update on public.team_turnover_snapshots
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------
-- 4. Relacionamentos
-- --------------------------------------------------------------------
alter table public.departments add constraint departments_company_id_fkey
  foreign key (company_id) references public.companies(id) on delete restrict;
alter table public.teams add constraint teams_department_id_fkey
  foreign key (department_id) references public.departments(id) on delete restrict;
alter table public.teams add constraint teams_manager_employee_id_fkey
  foreign key (manager_employee_id) references public.employees(id) on delete set null;
alter table public.profiles add constraint profiles_id_fkey
  foreign key (id) references auth.users(id) on delete cascade;
alter table public.profiles add constraint profiles_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete set null;
alter table public.user_roles add constraint user_roles_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete cascade;
alter table public.app_settings add constraint app_settings_updated_by_fkey
  foreign key (updated_by) references public.profiles(id) on delete set null;
alter table public.audit_logs add constraint audit_logs_actor_id_fkey
  foreign key (actor_id) references public.profiles(id) on delete set null;
alter table public.data_imports add constraint data_imports_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete restrict;
alter table public.data_import_errors add constraint data_import_errors_import_id_fkey
  foreign key (import_id) references public.data_imports(id) on delete cascade;
alter table public.job_positions add constraint job_positions_company_id_fkey
  foreign key (company_id) references public.companies(id) on delete restrict;
alter table public.employees add constraint employees_company_id_fkey
  foreign key (company_id) references public.companies(id) on delete restrict;
alter table public.employees add constraint employees_team_id_fkey
  foreign key (team_id) references public.teams(id) on delete set null;
alter table public.employees add constraint employees_job_position_id_fkey
  foreign key (job_position_id) references public.job_positions(id) on delete set null;
alter table public.employees add constraint employees_candidate_id_fkey
  foreign key (candidate_id) references public.candidates(id) on delete set null;
alter table public.employee_history add constraint employee_history_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.employee_history add constraint employee_history_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.terminations add constraint terminations_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete restrict;
alter table public.terminations add constraint terminations_termination_reason_id_fkey
  foreign key (termination_reason_id) references public.termination_reasons(id) on delete restrict;
alter table public.terminations add constraint terminations_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete restrict;
alter table public.employee_documents add constraint employee_documents_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.employee_documents add constraint employee_documents_uploaded_by_fkey
  foreign key (uploaded_by) references public.profiles(id) on delete set null;
alter table public.job_openings add constraint job_openings_job_position_id_fkey
  foreign key (job_position_id) references public.job_positions(id) on delete restrict;
alter table public.job_openings add constraint job_openings_department_id_fkey
  foreign key (department_id) references public.departments(id) on delete set null;
alter table public.job_openings add constraint job_openings_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete restrict;
alter table public.candidate_applications add constraint candidate_applications_job_opening_id_fkey
  foreign key (job_opening_id) references public.job_openings(id) on delete cascade;
alter table public.candidate_applications add constraint candidate_applications_candidate_id_fkey
  foreign key (candidate_id) references public.candidates(id) on delete cascade;
alter table public.candidate_applications add constraint candidate_applications_hr_decision_by_fkey
  foreign key (hr_decision_by) references public.profiles(id) on delete set null;
alter table public.application_stage_history add constraint application_stage_history_application_id_fkey
  foreign key (application_id) references public.candidate_applications(id) on delete cascade;
alter table public.application_stage_history add constraint application_stage_history_changed_by_fkey
  foreign key (changed_by) references public.profiles(id) on delete restrict;
alter table public.courses add constraint courses_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.course_modules add constraint course_modules_course_id_fkey
  foreign key (course_id) references public.courses(id) on delete cascade;
alter table public.learning_paths add constraint learning_paths_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.learning_path_courses add constraint learning_path_courses_learning_path_id_fkey
  foreign key (learning_path_id) references public.learning_paths(id) on delete cascade;
alter table public.learning_path_courses add constraint learning_path_courses_course_id_fkey
  foreign key (course_id) references public.courses(id) on delete cascade;
alter table public.assessments add constraint assessments_course_id_fkey
  foreign key (course_id) references public.courses(id) on delete cascade;
alter table public.assessment_questions add constraint assessment_questions_assessment_id_fkey
  foreign key (assessment_id) references public.assessments(id) on delete cascade;
alter table public.training_assignments add constraint training_assignments_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.training_assignments add constraint training_assignments_course_id_fkey
  foreign key (course_id) references public.courses(id) on delete restrict;
alter table public.training_assignments add constraint training_assignments_learning_path_id_fkey
  foreign key (learning_path_id) references public.learning_paths(id) on delete restrict;
alter table public.training_assignments add constraint training_assignments_assigned_by_fkey
  foreign key (assigned_by) references public.profiles(id) on delete set null;
alter table public.module_progress add constraint module_progress_assignment_id_fkey
  foreign key (assignment_id) references public.training_assignments(id) on delete cascade;
alter table public.module_progress add constraint module_progress_module_id_fkey
  foreign key (module_id) references public.course_modules(id) on delete cascade;
alter table public.assessment_attempts add constraint assessment_attempts_assignment_id_fkey
  foreign key (assignment_id) references public.training_assignments(id) on delete cascade;
alter table public.assessment_attempts add constraint assessment_attempts_assessment_id_fkey
  foreign key (assessment_id) references public.assessments(id) on delete restrict;
alter table public.certificates add constraint certificates_assignment_id_fkey
  foreign key (assignment_id) references public.training_assignments(id) on delete restrict;
alter table public.certificates add constraint certificates_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.certificates add constraint certificates_course_id_fkey
  foreign key (course_id) references public.courses(id) on delete restrict;
alter table public.training_history_legacy add constraint training_history_legacy_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.training_history_legacy add constraint training_history_legacy_import_id_fkey
  foreign key (import_id) references public.data_imports(id) on delete set null;
alter table public.epi_stock add constraint epi_stock_epi_item_id_fkey
  foreign key (epi_item_id) references public.epi_items(id) on delete cascade;
alter table public.epi_stock_movements add constraint epi_stock_movements_epi_item_id_fkey
  foreign key (epi_item_id) references public.epi_items(id) on delete restrict;
alter table public.epi_stock_movements add constraint epi_stock_movements_delivery_id_fkey
  foreign key (delivery_id) references public.epi_deliveries(id) on delete restrict;
alter table public.epi_stock_movements add constraint epi_stock_movements_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete restrict;
alter table public.epi_deliveries add constraint epi_deliveries_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete restrict;
alter table public.epi_deliveries add constraint epi_deliveries_epi_item_id_fkey
  foreign key (epi_item_id) references public.epi_items(id) on delete restrict;
alter table public.epi_deliveries add constraint epi_deliveries_delivered_by_fkey
  foreign key (delivered_by) references public.profiles(id) on delete restrict;
alter table public.epi_deliveries add constraint epi_deliveries_replaced_by_delivery_id_fkey
  foreign key (replaced_by_delivery_id) references public.epi_deliveries(id) on delete restrict;
alter table public.epi_delivery_corrections add constraint epi_delivery_corrections_delivery_id_fkey
  foreign key (delivery_id) references public.epi_deliveries(id) on delete restrict;
alter table public.epi_delivery_corrections add constraint epi_delivery_corrections_corrected_by_fkey
  foreign key (corrected_by) references public.profiles(id) on delete restrict;
alter table public.epi_expiration_alerts add constraint epi_expiration_alerts_delivery_id_fkey
  foreign key (delivery_id) references public.epi_deliveries(id) on delete restrict;
alter table public.epi_expiration_alerts add constraint epi_expiration_alerts_manager_employee_id_fkey
  foreign key (manager_employee_id) references public.employees(id) on delete set null;
alter table public.epi_expiration_alerts add constraint epi_expiration_alerts_scheduled_by_fkey
  foreign key (scheduled_by) references public.profiles(id) on delete set null;
alter table public.turnover_analysis_runs add constraint turnover_analysis_runs_triggered_by_fkey
  foreign key (triggered_by) references public.profiles(id) on delete set null;
alter table public.turnover_risk_scores add constraint turnover_risk_scores_run_id_fkey
  foreign key (run_id) references public.turnover_analysis_runs(id) on delete cascade;
alter table public.turnover_risk_scores add constraint turnover_risk_scores_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.turnover_risk_scores add constraint turnover_risk_scores_team_id_fkey
  foreign key (team_id) references public.teams(id) on delete set null;
alter table public.team_turnover_snapshots add constraint team_turnover_snapshots_run_id_fkey
  foreign key (run_id) references public.turnover_analysis_runs(id) on delete set null;
alter table public.team_turnover_snapshots add constraint team_turnover_snapshots_team_id_fkey
  foreign key (team_id) references public.teams(id) on delete cascade;

-- --------------------------------------------------------------------
-- 5. Funções usadas pelas regras de acesso
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_role(_user uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user AND ur.role = _role) $$;

CREATE OR REPLACE FUNCTION public.is_full_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('ti','diretoria')) $$;

CREATE OR REPLACE FUNCTION public.is_hr() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'rh') $$;

CREATE OR REPLACE FUNCTION public.current_employee_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT p.employee_id FROM public.profiles p WHERE p.id = auth.uid() $$;

CREATE OR REPLACE FUNCTION public.is_manager_of(_employee_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.employees e JOIN public.teams t ON t.id = e.team_id WHERE e.id = _employee_id AND t.manager_employee_id IS NOT NULL AND t.manager_employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = auth.uid())) $$;

CREATE OR REPLACE FUNCTION public.is_manager_of_team(_team_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.teams t WHERE t.id = _team_id AND t.manager_employee_id IS NOT NULL AND t.manager_employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = auth.uid())) $$;

-- --------------------------------------------------------------------
-- 6. Regras de acesso
-- --------------------------------------------------------------------

create policy "companies_select" on public.companies
  for select to authenticated using (auth.uid() is not null);
create policy "companies_insert" on public.companies
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "companies_update" on public.companies
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "companies_delete" on public.companies
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "departments_select" on public.departments
  for select to authenticated using (auth.uid() is not null);
create policy "departments_insert" on public.departments
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "departments_update" on public.departments
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "departments_delete" on public.departments
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "teams_select" on public.teams
  for select to authenticated using (auth.uid() is not null);
create policy "teams_insert" on public.teams
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "teams_update" on public.teams
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "teams_delete" on public.teams
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "profiles_select" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_full_access() or public.is_hr());
create policy "profiles_insert" on public.profiles
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "profiles_delete" on public.profiles
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));
create policy "profiles_update" on public.profiles
  for update to authenticated using (id = auth.uid() or public.has_role(auth.uid(), 'ti')) with check (id = auth.uid() or public.has_role(auth.uid(), 'ti'));

create policy "user_roles_select" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(), 'ti'));
create policy "user_roles_insert" on public.user_roles
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "user_roles_update" on public.user_roles
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "user_roles_delete" on public.user_roles
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "app_settings_select" on public.app_settings
  for select to authenticated using (auth.uid() is not null);
create policy "app_settings_insert" on public.app_settings
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "app_settings_update" on public.app_settings
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "app_settings_delete" on public.app_settings
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "audit_logs_select" on public.audit_logs
  for select to authenticated using (public.is_full_access());

create policy "data_imports_select" on public.data_imports
  for select to authenticated using (public.has_role(auth.uid(), 'ti'));
create policy "data_imports_insert" on public.data_imports
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "data_imports_update" on public.data_imports
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "data_imports_delete" on public.data_imports
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "data_import_errors_select" on public.data_import_errors
  for select to authenticated using (public.has_role(auth.uid(), 'ti'));
create policy "data_import_errors_insert" on public.data_import_errors
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "data_import_errors_update" on public.data_import_errors
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "data_import_errors_delete" on public.data_import_errors
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "job_positions_select" on public.job_positions
  for select to authenticated using (auth.uid() is not null);
create policy "job_positions_insert" on public.job_positions
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti'));
create policy "job_positions_update" on public.job_positions
  for update to authenticated using (public.has_role(auth.uid(), 'ti')) with check (public.has_role(auth.uid(), 'ti'));
create policy "job_positions_delete" on public.job_positions
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "employees_select" on public.employees
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(id) or id = public.current_employee_id());
create policy "employees_insert" on public.employees
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "employees_update" on public.employees
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "employee_history_select" on public.employee_history
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
create policy "employee_history_insert" on public.employee_history
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "employee_history_update" on public.employee_history
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "employee_history_delete" on public.employee_history
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "termination_reasons_select" on public.termination_reasons
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.has_role(auth.uid(), 'gestor'));
create policy "termination_reasons_insert" on public.termination_reasons
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "termination_reasons_update" on public.termination_reasons
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "terminations_select" on public.terminations
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id));
create policy "terminations_insert" on public.terminations
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "terminations_update" on public.terminations
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "employee_documents_select" on public.employee_documents
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
create policy "employee_documents_insert" on public.employee_documents
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "employee_documents_update" on public.employee_documents
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "employee_documents_delete" on public.employee_documents
  for delete to authenticated using (public.has_role(auth.uid(), 'ti'));

create policy "job_openings_select" on public.job_openings
  for select to authenticated using (public.is_full_access() or public.is_hr());
create policy "job_openings_insert" on public.job_openings
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "job_openings_update" on public.job_openings
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "job_openings_delete" on public.job_openings
  for delete to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "candidates_select" on public.candidates
  for select to authenticated using (public.is_full_access() or public.is_hr());
create policy "candidates_insert" on public.candidates
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "candidates_update" on public.candidates
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "candidates_delete" on public.candidates
  for delete to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "candidate_applications_select" on public.candidate_applications
  for select to authenticated using (public.is_full_access() or public.is_hr());
create policy "candidate_applications_insert" on public.candidate_applications
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "candidate_applications_update" on public.candidate_applications
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "candidate_applications_delete" on public.candidate_applications
  for delete to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "application_stage_history_select" on public.application_stage_history
  for select to authenticated using (public.is_full_access() or public.is_hr());
create policy "application_stage_history_insert" on public.application_stage_history
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "application_stage_history_update" on public.application_stage_history
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "application_stage_history_delete" on public.application_stage_history
  for delete to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "courses_select" on public.courses
  for select to authenticated using (is_published or public.is_full_access() or public.is_hr() or public.has_role(auth.uid(), 'gestor'));
create policy "courses_insert" on public.courses
  for insert to authenticated with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "courses_update" on public.courses
  for update to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr()) with check (public.has_role(auth.uid(), 'ti') or public.is_hr());
create policy "courses_delete" on public.courses
  for delete to authenticated using (public.has_role(auth.uid(), 'ti') or public.is_hr());

create policy "course_modules_select" on public.course_modules
  for select to authenticated using (public.is_full_access() or public.is_hr() or exists (select 1 from public.courses c where c.id = course_id and c.is_published));
create policy "course_modules_insert" on public.course_modules
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "course_modules_update" on public.course_modules
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "course_modules_delete" on public.course_modules
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "learning_paths_select" on public.learning_paths
  for select to authenticated using (auth.uid() is not null);
create policy "learning_paths_insert" on public.learning_paths
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "learning_paths_update" on public.learning_paths
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "learning_paths_delete" on public.learning_paths
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "learning_path_courses_select" on public.learning_path_courses
  for select to authenticated using (auth.uid() is not null);
create policy "learning_path_courses_insert" on public.learning_path_courses
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "learning_path_courses_update" on public.learning_path_courses
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "learning_path_courses_delete" on public.learning_path_courses
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "assessments_select" on public.assessments
  for select to authenticated using (public.is_full_access() or public.is_hr() or exists (select 1 from public.courses c where c.id = course_id and c.is_published));
create policy "assessments_insert" on public.assessments
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "assessments_update" on public.assessments
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "assessments_delete" on public.assessments
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "assessment_questions_select" on public.assessment_questions
  for select to authenticated using (public.is_full_access() or public.is_hr());
create policy "assessment_questions_insert" on public.assessment_questions
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "assessment_questions_update" on public.assessment_questions
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "assessment_questions_delete" on public.assessment_questions
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "training_assignments_select" on public.training_assignments
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
create policy "training_assignments_insert" on public.training_assignments
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "training_assignments_update" on public.training_assignments
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "training_assignments_delete" on public.training_assignments
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "module_progress_select" on public.module_progress
  for select to authenticated using (exists (select 1 from public.training_assignments a where a.id = assignment_id and (public.is_full_access() or public.is_hr() or public.is_manager_of(a.employee_id) or a.employee_id = public.current_employee_id())));
create policy "module_progress_insert" on public.module_progress
  for insert to authenticated with check (exists (select 1 from public.training_assignments a where a.id = assignment_id and (public.has_role(auth.uid(),'ti') or public.is_hr() or a.employee_id = public.current_employee_id())));
create policy "module_progress_update" on public.module_progress
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "module_progress_delete" on public.module_progress
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "assessment_attempts_select" on public.assessment_attempts
  for select to authenticated using (exists (select 1 from public.training_assignments a where a.id = assignment_id and (public.is_full_access() or public.is_hr() or public.is_manager_of(a.employee_id) or a.employee_id = public.current_employee_id())));

create policy "certificates_select" on public.certificates
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
create policy "certificates_insert" on public.certificates
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "certificates_update" on public.certificates
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "certificates_delete" on public.certificates
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "training_history_legacy_select" on public.training_history_legacy
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());
create policy "training_history_legacy_insert" on public.training_history_legacy
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "training_history_legacy_update" on public.training_history_legacy
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "training_history_legacy_delete" on public.training_history_legacy
  for delete to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr());

create policy "epi_items_select" on public.epi_items
  for select to authenticated using (auth.uid() is not null);
create policy "epi_items_insert" on public.epi_items
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "epi_items_update" on public.epi_items
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr()) with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "epi_items_delete" on public.epi_items
  for delete to authenticated using (public.has_role(auth.uid(),'ti'));

create policy "epi_stock_select" on public.epi_stock
  for select to authenticated using (auth.uid() is not null);
create policy "epi_stock_insert" on public.epi_stock
  for insert to authenticated with check (public.has_role(auth.uid(),'ti') or public.is_hr());
create policy "epi_stock_delete" on public.epi_stock
  for delete to authenticated using (public.has_role(auth.uid(),'ti'));

create policy "epi_stock_movements_select" on public.epi_stock_movements
  for select to authenticated using (public.is_full_access() or public.is_hr());

create policy "epi_deliveries_select" on public.epi_deliveries
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of(employee_id) or employee_id = public.current_employee_id());

create policy "epi_delivery_corrections_select" on public.epi_delivery_corrections
  for select to authenticated using (exists (select 1 from public.epi_deliveries d where d.id = delivery_id and (public.is_full_access() or public.is_hr() or public.is_manager_of(d.employee_id) or d.employee_id = public.current_employee_id())));

create policy "epi_expiration_alerts_select" on public.epi_expiration_alerts
  for select to authenticated using (public.is_full_access() or public.is_hr() or manager_employee_id = public.current_employee_id());
create policy "epi_expiration_alerts_update" on public.epi_expiration_alerts
  for update to authenticated using (public.has_role(auth.uid(),'ti') or public.is_hr() or manager_employee_id = public.current_employee_id()) with check (public.has_role(auth.uid(),'ti') or public.is_hr() or manager_employee_id = public.current_employee_id());

create policy "email_logs_select" on public.email_logs
  for select to authenticated using (public.has_role(auth.uid(),'ti'));

create policy "turnover_analysis_runs_select" on public.turnover_analysis_runs
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.has_role(auth.uid(),'gestor'));
create policy "turnover_analysis_runs_delete" on public.turnover_analysis_runs
  for delete to authenticated using (public.has_role(auth.uid(),'ti'));

create policy "turnover_risk_scores_select" on public.turnover_risk_scores
  for select to authenticated using (public.is_full_access() or public.is_hr() or (public.is_manager_of(employee_id) and employee_id <> public.current_employee_id()));
create policy "turnover_risk_scores_delete" on public.turnover_risk_scores
  for delete to authenticated using (public.has_role(auth.uid(),'ti'));

create policy "team_turnover_snapshots_select" on public.team_turnover_snapshots
  for select to authenticated using (public.is_full_access() or public.is_hr() or public.is_manager_of_team(team_id));
create policy "team_turnover_snapshots_delete" on public.team_turnover_snapshots
  for delete to authenticated using (public.has_role(auth.uid(),'ti'));
