-- Tutor LMS Business Platform
-- PostgreSQL schema focused on strict relational integrity
-- and whole-hour billing/session rules.

create extension if not exists pgcrypto;

-- -----------------------------
-- Enums
-- -----------------------------
create type user_status as enum ('INVITED', 'ACTIVE', 'DISABLED');
create type role_type as enum ('ADMIN', 'SALES', 'TUTOR', 'PARENT', 'FINANCE');
create type account_status as enum ('PROSPECT', 'ACTIVE', 'INACTIVE');
create type lead_status as enum ('NEW', 'CONTACTED', 'QUALIFIED', 'DISQUALIFIED', 'CONVERTED');
create type opportunity_stage as enum ('DISCOVERY', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST');
create type agreement_status as enum ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED', 'CANCELED');
create type student_status as enum ('ACTIVE', 'INACTIVE', 'ARCHIVED');
create type enrollment_status as enum ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELED');
create type session_status as enum ('PLANNED', 'COMPLETED', 'CANCELED', 'NO_SHOW');
create type invoice_status as enum ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID', 'OVERDUE');
create type invoice_line_kind as enum ('SESSION', 'MANUAL_SERVICE', 'ADJUSTMENT', 'CREDIT');
create type payment_method as enum ('ACH', 'CARD', 'CHECK', 'CASH', 'WIRE', 'OTHER');
create type account_user_role as enum ('OWNER', 'BILLING_CONTACT', 'GUARDIAN', 'VIEWER');

-- -----------------------------
-- Multi-tenant root
-- -----------------------------
create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'America/Los_Angeles',
  currency_code char(3) not null default 'USD',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------
-- Identity / Access
-- -----------------------------
create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  email text not null,
  password_hash text not null,
  first_name text not null,
  last_name text not null,
  status user_status not null default 'INVITED',
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role role_type not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index idx_user_roles_tenant_role on user_roles (tenant_id, role);

-- -----------------------------
-- CRM / Accounts
-- -----------------------------
create table accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_code text,
  name text not null,
  status account_status not null default 'PROSPECT',
  primary_email text,
  primary_phone text,
  billing_day_of_month int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, account_code),
  check (billing_day_of_month is null or (billing_day_of_month between 1 and 28))
);
create index idx_accounts_tenant_status on accounts (tenant_id, status);

create table account_users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role account_user_role not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (account_id, user_id, role)
);
create index idx_account_users_account on account_users (account_id);
create index idx_account_users_user on account_users (user_id);

create table leads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  owner_user_id uuid references users(id) on delete set null,
  account_name text not null,
  contact_name text,
  contact_email text,
  contact_phone text,
  source text,
  status lead_status not null default 'NEW',
  notes text,
  converted_account_id uuid references accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_leads_tenant_status on leads (tenant_id, status);

create table opportunities (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  lead_id uuid references leads(id) on delete set null,
  account_id uuid references accounts(id) on delete set null,
  owner_user_id uuid references users(id) on delete set null,
  name text not null,
  stage opportunity_stage not null default 'DISCOVERY',
  expected_monthly_hours int,
  proposed_hourly_rate_cents int,
  expected_close_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expected_monthly_hours is null or expected_monthly_hours > 0),
  check (proposed_hourly_rate_cents is null or proposed_hourly_rate_cents >= 0)
);
create index idx_opportunities_tenant_stage on opportunities (tenant_id, stage);

-- -----------------------------
-- Services / Delivery
-- -----------------------------
create table services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  service_code text not null,
  name text not null,
  description text,
  default_hourly_rate_cents int not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, service_code),
  check (default_hourly_rate_cents >= 0)
);

create table tutors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null unique references users(id) on delete cascade,
  hourly_pay_rate_cents int,
  bio text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hourly_pay_rate_cents is null or hourly_pay_rate_cents >= 0)
);

create table students (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete restrict,
  full_name text not null,
  grade_level text,
  goals text,
  status student_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_students_tenant_status on students (tenant_id, status);
create index idx_students_account on students (account_id);

create table student_subjects (
  student_id uuid not null references students(id) on delete cascade,
  subject text not null,
  primary key (student_id, subject)
);

create table student_guardians (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  guardian_user_id uuid not null references users(id) on delete cascade,
  relationship_label text,
  is_primary boolean not null default false,
  can_view_progress boolean not null default true,
  can_manage_billing boolean not null default true,
  created_at timestamptz not null default now(),
  unique (student_id, guardian_user_id)
);

create table service_agreements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete restrict,
  opportunity_id uuid references opportunities(id) on delete set null,
  service_id uuid not null references services(id) on delete restrict,
  status agreement_status not null default 'DRAFT',
  start_date date not null,
  end_date date,
  hourly_rate_cents int not null,
  notes text,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hourly_rate_cents >= 0),
  check (end_date is null or end_date >= start_date)
);
create index idx_service_agreements_account on service_agreements (account_id);

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  agreement_id uuid not null references service_agreements(id) on delete restrict,
  student_id uuid not null references students(id) on delete restrict,
  tutor_id uuid references tutors(id) on delete set null,
  status enrollment_status not null default 'ACTIVE',
  start_date date not null,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agreement_id, student_id),
  check (end_date is null or end_date >= start_date)
);
create index idx_enrollments_student on enrollments (student_id);
create index idx_enrollments_tutor on enrollments (tutor_id);

create table tutoring_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete restrict,
  student_id uuid not null references students(id) on delete restrict,
  tutor_id uuid not null references tutors(id) on delete restrict,
  starts_at timestamptz not null,
  duration_hours int not null default 1,
  status session_status not null default 'PLANNED',
  summary text,
  internal_notes text,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (duration_hours between 1 and 12),
  check (date_trunc('hour', starts_at) = starts_at)
);
create index idx_sessions_tutor_time on tutoring_sessions (tutor_id, starts_at);
create index idx_sessions_student_time on tutoring_sessions (student_id, starts_at);
create index idx_sessions_status on tutoring_sessions (tenant_id, status);

-- Optional hard guard to prevent exact duplicate start for same tutor:
create unique index uq_tutor_exact_start on tutoring_sessions (tutor_id, starts_at)
where status in ('PLANNED', 'COMPLETED');

-- -----------------------------
-- Billing / Payments
-- -----------------------------
create table invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete restrict,
  invoice_number text not null,
  status invoice_status not null default 'DRAFT',
  issued_at timestamptz,
  due_at timestamptz,
  period_start date,
  period_end date,
  subtotal_cents int not null default 0,
  discount_cents int not null default 0,
  tax_cents int not null default 0,
  total_cents int not null default 0,
  balance_cents int not null default 0,
  notes text,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, invoice_number),
  check (subtotal_cents >= 0),
  check (discount_cents >= 0),
  check (tax_cents >= 0),
  check (total_cents >= 0),
  check (balance_cents >= 0),
  check (period_end is null or period_start is null or period_end >= period_start)
);
create index idx_invoices_account_status on invoices (account_id, status);

create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  kind invoice_line_kind not null,
  description text not null,
  session_id uuid references tutoring_sessions(id) on delete set null,
  agreement_id uuid references service_agreements(id) on delete set null,
  quantity_hours int not null default 1,
  unit_rate_cents int not null,
  line_total_cents int not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (quantity_hours >= 1),
  check (unit_rate_cents >= 0)
);
create index idx_invoice_lines_invoice_sort on invoice_lines (invoice_id, sort_order);
create unique index uq_invoice_line_session on invoice_lines (session_id) where session_id is not null;

create table payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete restrict,
  received_at timestamptz not null default now(),
  amount_cents int not null,
  method payment_method not null,
  reference text,
  notes text,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (amount_cents > 0)
);
create index idx_payments_account_received on payments (account_id, received_at desc);

create table payment_allocations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  payment_id uuid not null references payments(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete restrict,
  amount_cents int not null,
  created_at timestamptz not null default now(),
  unique (payment_id, invoice_id),
  check (amount_cents > 0)
);

-- -----------------------------
-- Notes on whole-hour enforcement
-- -----------------------------
-- 1) tutoring_sessions.duration_hours is integer with CHECK >= 1
-- 2) tutoring_sessions.starts_at must align to top of hour
-- 3) invoice_lines.quantity_hours is integer with CHECK >= 1
-- Together these prevent half-hour teaching/billing in core flows.
