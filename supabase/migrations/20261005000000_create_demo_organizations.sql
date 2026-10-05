-- Bootstrap demo only; no student or financial data.
create table public.demo_organizations (
  id uuid primary key,
  name text not null,
  is_synthetic boolean not null default true check (is_synthetic),
  created_at timestamptz not null default now()
);

alter table public.demo_organizations enable row level security;
-- No public policies: user access is denied until authorization is designed.
revoke all on table public.demo_organizations from anon, authenticated;
comment on table public.demo_organizations is 'Synthetic bootstrap fixtures only';
