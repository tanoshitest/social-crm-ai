create table public.workflow_templates (
 key text primary key,version int not null,definition jsonb not null
);
insert into public.workflow_templates values ('source_to_case',1,'{"steps":["validate_signal","create_case"]}'),('daily_content',1,'{"steps":["collect_sources","generate_drafts","wait_approval"]}'),('stale_followup',1,'{"steps":["find_stale_cases","create_activities"]}');
create table public.workflow_versions (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,template text not null references public.workflow_templates(key),version int not null default 1,config jsonb not null,actor_id uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.schedules (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),workflow_version_id uuid not null,enabled boolean not null default false,timezone text not null,interval_minutes int not null check(interval_minutes>=60),next_run_at timestamptz not null,lease_until timestamptz,last_run_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,workflow_version_id) references public.workflow_versions(workspace_id,id)
);
create index schedules_due on public.schedules(next_run_at) where enabled=true;
create table public.publication_records (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),content_item_id uuid not null,approval_id uuid not null,remote_id text,status text not null check(status in ('pending','succeeded','reconciliation_required','failed')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,approval_id) references public.approvals(workspace_id,id),foreign key(workspace_id,content_item_id) references public.content_items(workspace_id,id)
);
create table public.oauth_grants (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),user_id uuid not null references auth.users(id),client_id text not null,resource text not null,scopes text[] not null,expires_at timestamptz not null,revoked_at timestamptz,last_used_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
do $$ declare t text; begin
 foreach t in array array['workflow_versions','schedules','publication_records','oauth_grants'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 execute format('create policy tenant_read on public.%I for select to authenticated using(private.member_role(workspace_id) in (''owner'',''admin''))',t);
 end loop;
end $$;
alter table public.workflow_templates enable row level security;
grant select on public.workflow_templates to authenticated;
create policy read_templates on public.workflow_templates for select to authenticated using(true);
