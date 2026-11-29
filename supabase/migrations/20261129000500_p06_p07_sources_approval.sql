create table public.source_connections (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),connector_key text not null,external_namespace text not null,status text not null default 'DISCONNECTED',capabilities text[] not null default '{}',cursor jsonb,last_sync_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.ingestion_runs (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),connection_id uuid,status text not null,received int not null default 0,duplicates int not null default 0,error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,connection_id) references public.source_connections(workspace_id,id)
);
create table public.metric_snapshots (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),source_item_id uuid not null,observed_at timestamptz not null,engagement bigint,reach bigint,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,source_item_id) references public.source_items(workspace_id,id)
);
create table public.briefs (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),brand_profile_id uuid not null,title text not null,source_ids uuid[] not null,goal text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,brand_profile_id) references public.brand_profiles(workspace_id,id)
);
create table public.trend_evaluations (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),topic text not null,score numeric,score_version text not null,window_start timestamptz not null,window_end timestamptz not null,source_ids uuid[] not null,completeness numeric not null,reasons jsonb not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.approvals (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),content_item_id uuid not null,content_version int not null,checksum text not null,action text not null check(action in ('export','publish')),target text not null,status text not null check(status in ('approved','rejected','invalidated')),reviewer_id uuid not null,expires_at timestamptz not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,content_item_id,content_version) references public.content_versions(workspace_id,content_item_id,version)
);
create table public.content_measurements (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),content_item_id uuid not null,source_url text not null,observed_at timestamptz not null,window_hours numeric not null,engagement bigint,reach bigint,provenance text not null default 'manual',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,content_item_id) references public.content_items(workspace_id,id)
);
do $$ declare t text; begin
 foreach t in array array['source_connections','ingestion_runs','metric_snapshots','briefs','trend_evaluations','approvals','content_measurements'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 execute format('create policy tenant_read on public.%I for select to authenticated using(private.member_role(workspace_id) is not null)',t);
 end loop;
end $$;
