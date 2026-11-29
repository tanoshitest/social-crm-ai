create table public.bot_accounts (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,created_by uuid not null,status text not null default 'active' check(status in ('active','suspended')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.provider_connections (
 id uuid primary key,workspace_id uuid not null references public.workspaces(id),owner_user_id uuid not null references auth.users(id),label text not null,provider text not null check(provider='openai'),model text not null,
 status text not null default 'UNVERIFIED' check(status in ('UNVERIFIED','VERIFIED','DISABLED','ERROR')),masked_key text not null,last_tested_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table private.credentials (
 connection_id uuid primary key,workspace_id uuid not null,ciphertext text not null,nonce text not null,key_version text not null,
 foreign key(workspace_id,connection_id) references public.provider_connections(workspace_id,id) on delete cascade
);
create table public.connection_grants (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),connection_id uuid not null,grantee_type text not null check(grantee_type in ('user','bot')),grantee_id uuid not null,capabilities text[] not null default '{generate}',expires_at timestamptz,revoked_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,connection_id) references public.provider_connections(workspace_id,id)
);
create table public.budget_reservations (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,units bigint not null check(units>0),actual_units bigint check(actual_units>=0),state text not null default 'reserved' check(state in ('reserved','settled','released','reconciliation_required')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.usage_events (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,connection_id uuid not null,reservation_id uuid not null,input_tokens int,output_tokens int,model text not null,estimated boolean not null default false,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(reservation_id),foreign key(workspace_id,connection_id) references public.provider_connections(workspace_id,id),foreign key(workspace_id,reservation_id) references public.budget_reservations(workspace_id,id)
);
do $$ declare t text; begin
 foreach t in array array['bot_accounts','provider_connections','connection_grants','budget_reservations','usage_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create policy bots_admin on public.bot_accounts for select to authenticated using(private.member_role(workspace_id) in ('owner','admin') or created_by=auth.uid());
create policy connection_owner on public.provider_connections for select to authenticated using(private.member_role(workspace_id) is not null and owner_user_id=auth.uid());
create policy grant_owner on public.connection_grants for select to authenticated using(private.member_role(workspace_id) is not null and (grantee_type='user' and grantee_id=auth.uid() or exists(select 1 from public.provider_connections c where c.id=connection_id and c.owner_user_id=auth.uid())));
create policy reservation_owner on public.budget_reservations for select to authenticated using(private.member_role(workspace_id) is not null and actor_id=auth.uid());
create policy usage_owner on public.usage_events for select to authenticated using(private.member_role(workspace_id) is not null and actor_id=auth.uid());

create function private.reserve_budget(w uuid,actor uuid,units bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare lim bigint;used bigint;reservation uuid;
begin
 if units<=0 then raise exception 'invalid_budget'; end if;
 select monthly_budget_units into lim from public.workspaces where id=w and status='active' for update;
 if lim is null then raise exception 'workspace_unavailable'; end if;
 select coalesce(sum(case when state='settled' then actual_units else units end),0) into used from public.budget_reservations where workspace_id=w and state in ('reserved','settled','reconciliation_required') and created_at>=date_trunc('month',now());
 if used+units>lim then raise exception 'budget_exceeded'; end if;
 insert into public.budget_reservations(workspace_id,actor_id,units) values(w,actor,units) returning id into reservation;
 return reservation;
end $$;
revoke all on function private.reserve_budget(uuid,uuid,bigint) from public,anon,authenticated;
