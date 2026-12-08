-- Carriage House ShedCrafters CRM schema (Postgres 17 on Amazon RDS).
-- Apply with: npm run db:migrate   (safe to re-run: it only creates what is missing)
-- Access control lives in the app: every admin page and action checks the signed-in
-- user's role first, and the website can only add contacts through /api/leads.

-- ---------- Profiles (one per Cognito login) ----------
create table if not exists profiles (
  id text primary key,                 -- Cognito user "sub"
  email text not null,
  full_name text,
  role text not null default 'pending' check (role in ('pending', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------- Contacts (website quote requests + manual entries) ----------
create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  phone text,
  email text,
  city text,
  address text,
  project text,          -- Storage shed, Workshop, Office / studio, ...
  details text,          -- size from the 3D designer
  timeline text,
  design text,           -- summary from the 3D designer
  message text,
  source text not null default 'website' check (source in ('website', 'phone', 'referral', 'manual')),
  status text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'won', 'lost')),
  opted_in boolean not null default false, -- agreed to be contacted about offers/updates
  opted_in_at timestamptz,
  opted_out_at timestamptz,
  notes text
);
create index if not exists contacts_created_idx on contacts (created_at desc);

-- Lead follow-up: tick "reached out", or cross a lead off when it's dealt with.
alter table contacts add column if not exists reached_out_at timestamptz;
alter table contacts add column if not exists reached_out_by text;
alter table contacts add column if not exists crossed_off_at timestamptz;
alter table contacts add column if not exists crossed_off_by text;

-- ---------- Jobs ----------
create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contact_id uuid references contacts (id) on delete set null,
  title text not null,
  project_type text,
  address text,
  status text not null default 'estimate'
    check (status in ('estimate', 'scheduled', 'in_progress', 'completed', 'cancelled')),
  start_date date,
  end_date date,
  quoted_amount numeric(12, 2) not null default 0,
  notes text,
  calendar_event_id text
);
create index if not exists jobs_start_idx on jobs (start_date);
create index if not exists jobs_contact_idx on jobs (contact_id);

create table if not exists job_expenses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references jobs (id) on delete cascade,
  spent_on date not null default current_date,
  category text not null default 'materials'
    check (category in ('materials', 'labor', 'subcontractor', 'permits', 'equipment', 'other')),
  description text,
  amount numeric(12, 2) not null check (amount >= 0)
);
create index if not exists job_expenses_job_idx on job_expenses (job_id);

create table if not exists job_payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references jobs (id) on delete cascade,
  paid_on date not null default current_date,
  method text not null default 'check'
    check (method in ('cash', 'check', 'card', 'transfer', 'financing', 'other')),
  note text,
  amount numeric(12, 2) not null check (amount >= 0)
);
create index if not exists job_payments_job_idx on job_payments (job_id);

-- ---------- Receipts (photos or PDFs, read by Claude into line items) ----------
create table if not exists receipts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references jobs (id) on delete cascade,
  uploaded_by text,
  file_key text not null,            -- object key in the receipts S3 bucket
  file_type text not null,           -- image/jpeg, application/pdf, ...
  file_name text,
  status text not null default 'uploaded' check (status in ('uploaded', 'reading', 'read', 'failed')),
  vendor text,
  purchased_on date,
  subtotal numeric(12, 2),
  tax numeric(12, 2),
  total numeric(12, 2),
  ai_note text,                      -- anything Claude flagged (blurry, cut off, ...)
  error text,
  read_at timestamptz
);
create index if not exists receipts_job_idx on receipts (job_id, created_at desc);

-- Expense line items can come from a receipt.
alter table job_expenses add column if not exists receipt_id uuid references receipts (id) on delete cascade;
alter table job_expenses add column if not exists quantity numeric(12, 3);
alter table job_expenses add column if not exists unit_price numeric(12, 2);
alter table job_expenses add column if not exists added_by text;
create index if not exists job_expenses_receipt_idx on job_expenses (receipt_id);
do $$ begin
  -- Discounts on a receipt are negative lines; more categories for receipts.
  alter table job_expenses drop constraint if exists job_expenses_amount_check;
  alter table job_expenses add constraint job_expenses_amount_check check (amount > -1000000 and amount < 10000000);
  alter table job_expenses drop constraint if exists job_expenses_category_check;
  alter table job_expenses add constraint job_expenses_category_check check (category in
    ('materials', 'tools', 'equipment', 'fuel', 'delivery', 'labor', 'subcontractor', 'permits', 'other'));
end $$;

-- ---------- Settings (app-wide values, such as the calendar feed key) ----------
create table if not exists settings (
  key text primary key,
  value text not null
);

-- Make someone an admin by hand (alternative to the ADMIN_EMAILS setting):
-- update profiles set role = 'admin' where email = 'someone@example.com';
