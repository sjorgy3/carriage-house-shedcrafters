-- Carriage House ShedCrafters CRM schema.
-- Run once in Supabase: SQL Editor -> New query -> paste this file -> Run.
-- Safe to re-run: it only creates what is missing.

-- ---------- Profiles (one per login) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'pending' check (role in ('pending', 'admin')),
  created_at timestamptz not null default now()
);

-- Every new sign-up gets a profile. New accounts start as 'pending' until an admin approves them.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Contacts (website quote requests + manual entries) ----------
create table if not exists public.contacts (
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
  source text not null default 'website',  -- website, phone, referral, manual
  status text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'won', 'lost')),
  opted_in boolean not null default false, -- agreed to be contacted about offers/updates
  opted_in_at timestamptz,
  opted_out_at timestamptz,
  notes text
);
create index if not exists contacts_created_idx on public.contacts (created_at desc);

-- ---------- Jobs ----------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contact_id uuid references public.contacts (id) on delete set null,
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
create index if not exists jobs_start_idx on public.jobs (start_date);

create table if not exists public.job_expenses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  spent_on date not null default current_date,
  category text not null default 'materials'
    check (category in ('materials', 'labor', 'subcontractor', 'permits', 'equipment', 'other')),
  description text,
  amount numeric(12, 2) not null check (amount >= 0)
);
create index if not exists job_expenses_job_idx on public.job_expenses (job_id);

create table if not exists public.job_payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  paid_on date not null default current_date,
  method text not null default 'check'
    check (method in ('cash', 'check', 'card', 'transfer', 'financing', 'other')),
  note text,
  amount numeric(12, 2) not null check (amount >= 0)
);
create index if not exists job_payments_job_idx on public.job_payments (job_id);

-- ---------- Row Level Security: only admins can see or change CRM data ----------
alter table public.profiles enable row level security;
alter table public.contacts enable row level security;
alter table public.jobs enable row level security;
alter table public.job_expenses enable row level security;
alter table public.job_payments enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "admins manage profiles" on public.profiles;
create policy "admins manage profiles" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins all" on public.contacts;
create policy "admins all" on public.contacts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins all" on public.jobs;
create policy "admins all" on public.jobs for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins all" on public.job_expenses;
create policy "admins all" on public.job_expenses for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins all" on public.job_payments;
create policy "admins all" on public.job_payments for all using (public.is_admin()) with check (public.is_admin());

-- Website quote requests are saved by the server with the service key, so the public never writes directly.

-- ---------- Make someone an admin by hand (alternative to the ADMIN_EMAILS setting) ----------
-- update public.profiles set role = 'admin' where email = 'someone@example.com';
