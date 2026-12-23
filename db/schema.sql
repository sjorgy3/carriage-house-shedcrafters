-- Carriage House ShedCrafters CRM schema (Postgres 17 on Amazon RDS).
-- Apply with: npm run db:migrate   (safe to re-run: it only creates what is missing)
-- Access control lives in the app: every admin page and action checks the signed-in
-- user's role first, and the website can only add contacts through /api/leads.

-- ---------- Profiles (one per Cognito login) ----------
create table if not exists profiles (
  id text primary key,                 -- Cognito user "sub", or "google:<sub>"
  email text not null,
  full_name text,
  role text not null default 'pending' check (role in ('pending', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------- Quick sign-in: Face ID / fingerprint (passkeys) and Google ----------
create table if not exists passkeys (
  id text primary key,                 -- credential id from the phone or computer
  profile_id text not null references profiles (id) on delete cascade,
  public_key bytea not null,           -- only checks signatures; no fingerprint or face data ever leaves the device
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device text not null,                -- "iPhone", "Mac", ...
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists passkeys_profile_idx on passkeys (profile_id);

-- One-time codes a device signs to prove it's there. Each works once, for five minutes.
create table if not exists passkey_challenges (
  challenge text primary key,
  profile_id text references profiles (id) on delete cascade, -- set when adding a passkey, empty when signing in
  expires_at timestamptz not null
);

-- Logins made with a passkey or Google. The cookie holds a random token; only its hash is kept here.
create table if not exists sessions (
  token_hash text primary key,
  profile_id text not null references profiles (id) on delete cascade,
  passkey_id text references passkeys (id) on delete cascade, -- removing a passkey signs out its logins
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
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

-- ---------- Marketing ----------
-- Where each website lead came from (filled in by /api/leads from the visitor's first ad or link click).
alter table contacts add column if not exists channel text;
alter table contacts add column if not exists utm_source text;
alter table contacts add column if not exists utm_medium text;
alter table contacts add column if not exists utm_campaign text;
alter table contacts add column if not exists utm_term text;
alter table contacts add column if not exists ad_click_id text;   -- gclid / gbraid / wbraid / fbclid
alter table contacts add column if not exists landing_page text;
alter table contacts add column if not exists referrer text;
alter table contacts add column if not exists visitor_id text;
create index if not exists contacts_channel_idx on contacts (channel);

-- What people do on the public website: page views, clicks, how they leave. No IP addresses or names.
create table if not exists site_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  visitor text not null,                 -- random id kept in the visitor's browser
  session text not null,                 -- one visit (ends after 30 minutes idle)
  kind text not null check (kind in ('view', 'click', 'leave', 'form_start', 'quote')),
  path text not null,
  label text,                            -- what was clicked, e.g. "Call us" or "Gallery: View photo"
  area text,                             -- part of the page, e.g. "design" or "quote"
  target text,                           -- call, text, quote, designer, gallery, link, outbound, button
  seconds int,                           -- leave: time on the page
  scroll int,                            -- leave: how far down the page they got (0-100)
  channel text not null,
  source text,
  campaign text,
  landing_page text,
  mobile boolean not null default false
);
create index if not exists site_events_created_idx on site_events (created_at);
create index if not exists site_events_session_idx on site_events (session, created_at);

-- Money spent on ads each month, entered by hand on the Marketing page, so cost per lead can be worked out.
create table if not exists ad_spend (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  month date not null,                   -- first day of the month
  channel text not null,
  amount numeric(10,2) not null check (amount >= 0 and amount < 1000000),
  added_by text,
  unique (month, channel)
);

-- ---------- Ad platforms (synced nightly from Google Ads, Meta and Google Analytics) ----------
-- One row per campaign per day, as the ad platform reports it.
create table if not exists ad_daily (
  day date not null,
  channel text not null check (channel in ('google_ads', 'meta_ads')),
  campaign_id text not null,
  campaign text,
  impressions int not null default 0,
  clicks int not null default 0,
  cost numeric(12,2) not null default 0,
  conversions numeric(10,2) not null default 0,  -- what the ad platform counts as a conversion
  calls int not null default 0,                  -- phone calls straight from the ad (Google Ads call assets)
  synced_at timestamptz not null default now(),
  primary key (day, channel, campaign_id)
);
alter table ad_daily add column if not exists calls int not null default 0;

-- Google Analytics' own daily numbers, by its channel groups (Paid Search, Organic Search...).
create table if not exists ga_daily (
  day date not null,
  channel_group text not null,
  sessions int not null default 0,
  users int not null default 0,
  engaged_sessions int not null default 0,
  key_events numeric(10,2) not null default 0,
  synced_at timestamptz not null default now(),
  primary key (day, channel_group)
);

-- Each sync attempt, so the Marketing page can say when data last came in or what went wrong.
create table if not exists sync_runs (
  id bigserial primary key,
  source text not null,                  -- google_ads, meta_ads, ga4
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  rows int,
  message text
);
create index if not exists sync_runs_source_idx on sync_runs (source, started_at desc);
