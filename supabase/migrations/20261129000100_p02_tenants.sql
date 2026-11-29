create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.workspaces (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 200),
 pack_key text not null check(pack_key in ('education','recruitment','sales')), pack_version integer not null default 1,
 timezone text not null default 'Asia/Ho_Chi_Minh', status text not null default 'active' check(status in ('active','suspended')),
 monthly_budget_units bigint not null default 100000 check(monthly_budget_units>=0), max_concurrent_jobs int not null default 3 check(max_concurrent_jobs between 1 and 20),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.memberships (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),user_id uuid not null references auth.users(id),
 role text not null check(role in ('owner','admin','operator','viewer')),status text not null default 'active' check(status in ('active','suspended')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,user_id)
);
create table public.platform_admins (user_id uuid primary key references auth.users(id),created_at timestamptz not null default now());
create table public.audit_events (
 id uuid primary key default gen_random_uuid(),workspace_id uuid references public.workspaces(id),actor_id uuid not null,actor_type text not null,
 action text not null,object_id uuid,outcome text not null default 'success',request_id text,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index memberships_user on public.memberships(user_id,workspace_id);
create index audit_workspace on public.audit_events(workspace_id,created_at desc);

create function private.member_role(w uuid) returns text language sql stable security definer set search_path='' as $$
 select m.role from public.memberships m join public.workspaces ws on ws.id=m.workspace_id
 where m.workspace_id=w and m.user_id=auth.uid() and m.status='active' and ws.status='active'
$$;
create function private.is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.platform_admins where user_id=auth.uid()) and coalesce(auth.jwt()->>'aal','')='aal2'
$$;
grant usage on schema private to authenticated;
revoke all on function private.member_role(uuid),private.is_platform_admin() from public,anon;
grant execute on function private.member_role(uuid),private.is_platform_admin() to authenticated;

alter table public.workspaces enable row level security;
alter table public.memberships enable row level security;
alter table public.platform_admins enable row level security;
alter table public.audit_events enable row level security;
create policy member_workspace on public.workspaces for select to authenticated using(private.member_role(id) is not null);
create policy member_membership on public.memberships for select to authenticated using(user_id=auth.uid() or private.member_role(workspace_id) in ('owner','admin'));
create policy admin_self on public.platform_admins for select to authenticated using(user_id=auth.uid());
create policy audit_owner on public.audit_events for select to authenticated using(private.member_role(workspace_id) in ('owner','admin'));
revoke all on public.workspaces,public.memberships,public.platform_admins,public.audit_events from anon,authenticated;
grant select on public.workspaces,public.memberships,public.platform_admins,public.audit_events to authenticated;
grant all on public.workspaces,public.memberships,public.platform_admins,public.audit_events to service_role;
