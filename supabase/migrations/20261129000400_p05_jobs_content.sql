create table public.api_keys (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),bot_account_id uuid not null,prefix text not null,digest text not null unique,scopes text[] not null,expires_at timestamptz not null,revoked_at timestamptz,last_used_at timestamptz,created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,bot_account_id) references public.bot_accounts(workspace_id,id)
);
create table public.brand_profiles (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,audience text not null default '',voice text not null default '',approved_facts jsonb not null default '[]',avoid jsonb not null default '[]',version int not null default 1,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.content_items (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),title text not null,brand_profile_id uuid,variant_group_id uuid,current_version int not null default 1,status text not null default 'draft' check(status in ('draft','in_review','approved')),created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,brand_profile_id) references public.brand_profiles(workspace_id,id)
);
create table public.content_versions (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),content_item_id uuid not null,version int not null,body text not null check(length(body) between 1 and 30000),source_ids uuid[] not null default '{}',checksum text not null,model text,prompt_version text,created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,content_item_id,version),foreign key(workspace_id,content_item_id) references public.content_items(workspace_id,id)
);
create table public.jobs (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,actor_type text not null check(actor_type in ('user','bot')),key_id uuid,type text not null,schema_version int not null default 1,input jsonb not null,connection_id uuid,reservation_id uuid,
 status text not null default 'queued' check(status in ('queued','running','waiting_approval','retry_scheduled','succeeded','failed','cancelled','reconciliation_required')),attempt int not null default 0,max_attempts int not null default 3,lease_token uuid,lease_until timestamptz,assigned_bot_id uuid,next_attempt_at timestamptz not null default now(),started_at timestamptz,finished_at timestamptz,result jsonb,error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,connection_id) references public.provider_connections(workspace_id,id),foreign key(workspace_id,reservation_id) references public.budget_reservations(workspace_id,id),foreign key(workspace_id,key_id) references public.api_keys(workspace_id,id)
);
alter table public.budget_reservations add column job_id uuid;
alter table public.budget_reservations add foreign key(workspace_id,job_id) references public.jobs(workspace_id,id);
create table public.job_steps (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),job_id uuid not null,step_key text not null,status text not null,attempt int not null,duration_ms int,error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(job_id,step_key,attempt),foreign key(workspace_id,job_id) references public.jobs(workspace_id,id)
);
create table public.outbox_events (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),job_id uuid not null unique,payload_version int not null default 1,dispatched_at timestamptz,lease_until timestamptz,lease_token uuid,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,job_id) references public.jobs(workspace_id,id)
);
create index outbox_pending on public.outbox_events(created_at) where dispatched_at is null;
create table public.idempotency_records (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,action text not null,key text not null,request_hash text not null,response jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,actor_id,action,key)
);
do $$ declare t text; begin
 foreach t in array array['api_keys','brand_profiles','content_items','content_versions','jobs','job_steps','outbox_events','idempotency_records'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
 foreach t in array array['brand_profiles','content_items','content_versions'] loop
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy tenant_read on public.%I for select to authenticated using(private.member_role(workspace_id) is not null)',t);
 end loop;
end $$;
grant select(id,workspace_id,bot_account_id,prefix,scopes,expires_at,revoked_at,last_used_at,created_by,created_at,updated_at) on public.api_keys to authenticated;
create policy api_key_owner on public.api_keys for select to authenticated using(private.member_role(workspace_id) in ('owner','admin') or (private.member_role(workspace_id) is not null and created_by=auth.uid()));
grant select on public.jobs,public.job_steps to authenticated;
create policy job_owner on public.jobs for select to authenticated using(private.member_role(workspace_id) is not null and actor_type='user' and actor_id=auth.uid());
create policy step_owner on public.job_steps for select to authenticated using(exists(select 1 from public.jobs j where j.id=job_id and j.workspace_id=workspace_id and j.actor_id=auth.uid()));
