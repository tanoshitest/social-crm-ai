create table public.release_receipts (
 environment text primary key check(environment in ('staging','production')),
 sha text not null check(sha ~ '^[a-f0-9]{40}$'),
 run_id text not null check(run_id ~ '^[0-9]+$'),
 verified_at timestamptz not null default now()
);
alter table public.release_receipts enable row level security;
revoke all on public.release_receipts from public,anon,authenticated;
grant all on public.release_receipts to service_role;
