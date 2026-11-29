-- Durable Muse ingestion -> analysis. Raw provider credentials stay private.
create table private.job_runtime(id boolean primary key default true check(id),enabled boolean not null default false,heartbeat timestamptz,release_sha text);
insert into private.job_runtime(id) values(true);
create function public.job_runtime_available() returns boolean language sql stable security definer set search_path='' as $$select coalesce(enabled and heartbeat>now()-interval '5 minutes',false) from private.job_runtime where id$$;
revoke all on function public.job_runtime_available() from public,anon;
grant execute on function public.job_runtime_available() to authenticated,service_role;
create or replace function private.guard_job_runtime() returns trigger language plpgsql set search_path='' as $$
begin
 if not public.job_runtime_available() or not exists(select 1 from public.workspaces where id=new.workspace_id and status='active' and jobs_enabled) then raise exception 'capability_unavailable';end if;
 return new;
end $$;
alter table public.jobs add column provider_started_at timestamptz;
create table public.processing_policies(
 workspace_id uuid not null references public.workspaces(id),bot_account_id uuid primary key,connection_id uuid not null,owner_user_id uuid not null,enabled boolean not null default false,
 goal text not null check(length(goal) between 1 and 2000),brand_profile_id uuid,version int not null default 1,last_error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,bot_account_id),
 foreign key(workspace_id,bot_account_id) references public.bot_accounts(workspace_id,id),foreign key(workspace_id,connection_id) references public.provider_connections(workspace_id,id),
 foreign key(workspace_id,owner_user_id) references public.memberships(workspace_id,user_id),foreign key(workspace_id,brand_profile_id) references public.brand_profiles(workspace_id,id)
);
create table public.source_analyses(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),job_id uuid not null unique,actor_id uuid not null,actor_type text not null,
 source_ids uuid[] not null,result jsonb not null,model text not null,brand_profile_id uuid,prompt_version text not null default 'source-analysis-v1',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(workspace_id,id),foreign key(workspace_id,job_id) references public.jobs(workspace_id,id),foreign key(workspace_id,brand_profile_id) references public.brand_profiles(workspace_id,id)
);
alter table public.processing_policies enable row level security;
alter table public.source_analyses enable row level security;
revoke all on public.processing_policies,public.source_analyses from public,anon,authenticated;
grant select on public.processing_policies,public.source_analyses to authenticated;
grant all on public.processing_policies,public.source_analyses to service_role;
create policy policy_admin_read on public.processing_policies for select to authenticated using(private.member_role(workspace_id) in ('owner','admin'));
create policy analysis_tenant_read on public.source_analyses for select to authenticated using(private.member_role(workspace_id) is not null);
drop policy job_owner on public.jobs;
create policy job_owner on public.jobs for select to authenticated using(private.member_role(workspace_id) is not null and ((actor_type='user' and actor_id=auth.uid()) or (actor_type='bot' and private.member_role(workspace_id) in ('owner','admin'))));
drop policy step_owner on public.job_steps;
create policy step_owner on public.job_steps for select to authenticated using(exists(select 1 from public.jobs j where j.id=job_steps.job_id and j.workspace_id=job_steps.workspace_id));
drop policy usage_owner on public.usage_events;
create policy usage_owner on public.usage_events for select to authenticated using(private.member_role(workspace_id) is not null and (actor_id=auth.uid() or exists(select 1 from public.provider_connections c where c.workspace_id=usage_events.workspace_id and c.id=usage_events.connection_id and c.owner_user_id=auth.uid())));

create function public.set_processing_policy(p_workspace uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare conn public.provider_connections;bid uuid:=(p_payload->>'bot_account_id')::uuid;enabled boolean:=(p_payload->>'enabled')::boolean;result public.processing_policies;
begin
 if coalesce(private.member_role(p_workspace),'') not in ('owner','admin') then raise exception 'permission_denied';end if;
 select * into conn from public.provider_connections where workspace_id=p_workspace and id=(p_payload->>'provider_connection_id')::uuid and owner_user_id=auth.uid() for update;
 if conn.id is null then raise exception 'permission_denied';end if;
 if enabled and (conn.status<>'VERIFIED' or not public.job_runtime_available()) then raise exception 'connection_unverified';end if;
 if not exists(select 1 from public.bot_accounts where workspace_id=p_workspace and id=bid and status='active') then raise exception 'not_found';end if;
 if enabled and not exists(select 1 from public.api_keys where workspace_id=p_workspace and bot_account_id=bid and revoked_at is null and expires_at>now() and scopes @> array['signals:write','jobs:create','jobs:read']) then raise exception 'invalid_bot_scopes';end if;
 if (p_payload->>'brand_profile_id') is not null and not exists(select 1 from public.brand_profiles where workspace_id=p_workspace and id=(p_payload->>'brand_profile_id')::uuid) then raise exception 'invalid_evidence';end if;
 update public.connection_grants set revoked_at=now() where workspace_id=p_workspace and grantee_type='bot' and grantee_id=bid and connection_id in(select connection_id from public.processing_policies where workspace_id=p_workspace and bot_account_id=bid) and revoked_at is null;
 if enabled then insert into public.connection_grants(workspace_id,connection_id,grantee_type,grantee_id,capabilities) values(p_workspace,conn.id,'bot',bid,array['generate']);end if;
 insert into public.processing_policies(workspace_id,bot_account_id,connection_id,owner_user_id,enabled,goal,brand_profile_id)
 values(p_workspace,bid,conn.id,auth.uid(),enabled,p_payload->>'goal',(p_payload->>'brand_profile_id')::uuid)
 on conflict(bot_account_id) do update set connection_id=excluded.connection_id,owner_user_id=excluded.owner_user_id,enabled=excluded.enabled,goal=excluded.goal,brand_profile_id=excluded.brand_profile_id,version=processing_policies.version+1,last_error_code=null,updated_at=now() returning * into result;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user','processing.configure',bid);
 return to_jsonb(result);
end $$;
revoke all on function public.set_processing_policy(uuid,jsonb) from public,anon;
grant execute on function public.set_processing_policy(uuid,jsonb) to authenticated;

create function private.admit_analysis(w uuid,a uuid,t text,k uuid,p jsonb,request_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare conn public.provider_connections;snapshot jsonb;brand jsonb:='{}';ids uuid[];reservation uuid;job uuid;prior public.idempotency_records;payload_hash text;result jsonb;
begin
 perform private.check_scope(w,a,t,k,'jobs:create');
 if not public.job_runtime_available() then raise exception 'capability_unavailable';end if;
 if request_key is null or length(request_key) not between 8 and 200 then raise exception 'invalid_idempotency';end if;
 if jsonb_typeof(p->'source_ids') is distinct from 'array' then raise exception 'invalid_batch';end if;
 if jsonb_array_length(p->'source_ids') not between 1 and 10 then raise exception 'invalid_batch';end if;
 if length(coalesce(p->>'goal','')) not between 1 and 2000 then raise exception 'invalid_changes';end if;
 ids=array(select jsonb_array_elements_text(p->'source_ids'))::uuid[];
 if (select count(distinct x) from unnest(ids) x)<>cardinality(ids) then raise exception 'invalid_batch';end if;
 if not private.connection_allowed(w,a,t,(p->>'provider_connection_id')::uuid) then raise exception 'permission_denied';end if;
 select * into conn from public.provider_connections where workspace_id=w and id=(p->>'provider_connection_id')::uuid and status='VERIFIED';
 if conn.id is null then raise exception 'connection_unverified';end if;
 payload_hash=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash) values(w,a,'source.analyze',request_key,payload_hash) on conflict do nothing;
 select * into prior from public.idempotency_records where workspace_id=w and actor_id=a and action='source.analyze' and key=request_key for update;
 if prior.request_hash<>payload_hash then raise exception 'idempotency_conflict';end if;
 if prior.response is not null then return prior.response;end if;
 select jsonb_agg(jsonb_build_object('id',id,'text',left(text,1500),'source_url',source_url,'observed_at',observed_at,'verification_status',verification_status) order by id) into snapshot from public.source_items where workspace_id=w and id=any(ids);
 if coalesce(jsonb_array_length(snapshot),0)<>cardinality(ids) then raise exception 'invalid_evidence';end if;
 if p->>'brand_profile_id' is not null then
  select jsonb_build_object('name',name,'audience',left(audience,2000),'voice',left(voice,2000),'approved_facts',approved_facts,'avoid',avoid) into brand from public.brand_profiles where workspace_id=w and id=(p->>'brand_profile_id')::uuid;
  if brand is null then raise exception 'invalid_evidence';end if;
 end if;
 if octet_length(brand::text)>20000 then raise exception 'invalid_changes';end if;
 reservation=private.reserve_budget(w,a,octet_length(snapshot::text)+octet_length(brand::text)+octet_length(p->>'goal')+16384);
 update public.workspaces set jobs_enabled=true where id=w;
 insert into public.jobs(workspace_id,actor_id,actor_type,key_id,type,input,connection_id,reservation_id)
 values(w,a,t,k,'source.analyze',jsonb_build_object('source_ids',to_jsonb(ids),'sources',snapshot,'goal',p->>'goal','brand',brand,'brand_profile_id',p->'brand_profile_id','pack',(select pack_key from public.workspaces where id=w)),conn.id,reservation) returning id into job;
 update public.budget_reservations set job_id=job where workspace_id=w and id=reservation;
 insert into public.outbox_events(workspace_id,job_id) values(w,job);
 result=jsonb_build_object('job_id',job,'status','queued','status_url','/api/v1/jobs/'||job);
 update public.idempotency_records set response=result where id=prior.id;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,a,t,'source.analyze',job);
 return result;
end $$;
revoke all on function private.admit_analysis(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;

create or replace function public.crm_mutate(p_workspace uuid,p_actor uuid,p_actor_type text,p_key_id uuid,p_action text,p_payload jsonb,p_idempotency_key text,p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;cached jsonb;policy public.processing_policies;ids jsonb;entry jsonb;chunks jsonb;batch_number int:=0;job_results jsonb:='[]';code text;
begin
 perform private.context(p_workspace,p_actor,p_actor_type,p_key_id);
 if p_action in ('case.patch','draft.edit','draft.review','draft.approve') and (jsonb_typeof(p_payload->'version') is distinct from 'number' or coalesce(p_payload->>'version','') !~ '^[1-9][0-9]*$') then raise exception 'version_required';end if;
 if p_action='case.patch' and p_payload?'case_type' and not exists(select 1 from public.crm_cases where workspace_id=p_workspace and id=(p_payload->>'id')::uuid and case_type=p_payload->>'case_type') then raise exception 'invalid_pack';end if;
 if p_action='source.analyze' then return private.admit_analysis(p_workspace,p_actor,p_actor_type,p_key_id,p_payload,p_idempotency_key);end if;
 if p_action='job.create' then
  if p_payload->>'type'<>'crm.create_activity' or not public.job_runtime_available() then raise exception 'capability_unavailable';end if;
  update public.workspaces set jobs_enabled=true where id=p_workspace;
 end if;
 if p_action='signals.import' then
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||':'||p_actor||':'||p_idempotency_key,0));
  select response into cached from public.idempotency_records where workspace_id=p_workspace and actor_id=p_actor and action=p_action and key=p_idempotency_key;
 end if;
 result=private.crm_mutate_core(p_workspace,p_actor,p_actor_type,p_key_id,p_action,p_payload,p_idempotency_key,p_hash);
 if p_action='signals.import' and cached is null and p_actor_type='bot' then
  select * into policy from public.processing_policies where workspace_id=p_workspace and bot_account_id=p_actor and enabled;
  if policy.bot_account_id is not null then
   begin
    select jsonb_agg(s.id order by s.id) into ids from public.source_items s where s.workspace_id=p_workspace and exists(select 1 from jsonb_array_elements(p_payload->'items') x where s.connector_key=x->>'connector_key' and s.external_namespace=x->>'external_namespace' and s.external_id=x->>'external_id' and s.item_type=coalesce(x->>'item_type','record'))
    and not exists(select 1 from public.jobs j where j.workspace_id=p_workspace and j.actor_id=p_actor and j.type='source.analyze' and j.input->'source_ids' ? s.id::text);
    for chunks in select jsonb_agg(value) from jsonb_array_elements(coalesce(ids,'[]')) with ordinality x(value,n) group by (n-1)/10 order by (n-1)/10 loop
     entry=private.admit_analysis(p_workspace,p_actor,'bot',p_key_id,jsonb_build_object('provider_connection_id',policy.connection_id,'source_ids',chunks,'goal',policy.goal,'brand_profile_id',policy.brand_profile_id),'auto:'||md5(p_idempotency_key||':'||batch_number));
     job_results=job_results||jsonb_build_array(entry);batch_number=batch_number+1;
    end loop;
    result=result||jsonb_build_object('processing',jsonb_build_object('status','queued','jobs',job_results));
    update public.processing_policies set last_error_code=null where workspace_id=p_workspace and bot_account_id=p_actor;
   exception when others then
    code=case when sqlerrm in ('budget_exceeded','permission_denied','unauthorized','connection_unverified','capability_unavailable') then sqlerrm else 'processing_failed' end;
    result=result||jsonb_build_object('processing',jsonb_build_object('status','blocked','error_code',code,'jobs','[]'::jsonb));
    update public.processing_policies set last_error_code=code,updated_at=now() where workspace_id=p_workspace and bot_account_id=p_actor;
   end;
  else result=result||jsonb_build_object('processing',jsonb_build_object('status','disabled','jobs','[]'::jsonb));end if;
  update public.idempotency_records set response=result where workspace_id=p_workspace and actor_id=p_actor and action=p_action and key=p_idempotency_key;
 end if;
 return result;
end $$;

-- Only the isolated jobs repository may use these methods. Every job reloads current authority.
create function public.trusted_jobs(p_action text,p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.jobs;o public.outbox_events;c public.provider_connections;lease uuid;v_result jsonb;rec record;rows jsonb:='[]';actual bigint;code text;w uuid;safe boolean;
begin
 if auth.role()<>'service_role' then raise exception 'unauthorized';end if;
 if p_action='heartbeat' then update private.job_runtime set heartbeat=now(),release_sha=p_payload->>'sha';return jsonb_build_object('enabled',(select enabled from private.job_runtime));end if;
 if p_action='activate' then update private.job_runtime set enabled=(p_payload->>'enabled')::boolean;return '{}'::jsonb;end if;
 if p_action='outbox.claim' then
  -- Recover committed jobs after producer crashes or a lost dispatch. Unknown provider outcomes are never rerun.
  update public.outbox_events e set dispatched_at=null,lease_until=null where e.job_id in(select id from public.jobs where status in ('queued','retry_scheduled','running') and updated_at<now()-interval '2 minutes' and (lease_until is null or lease_until<now())) and e.dispatched_at<now()-interval '2 minutes';
  for o in select e.* from public.outbox_events e join public.jobs q on q.id=e.job_id where (p_id is null or q.id=p_id) and e.dispatched_at is null and (e.lease_until is null or e.lease_until<now()) and q.status in ('queued','retry_scheduled','running') and q.next_attempt_at<=now() order by e.created_at limit 20 for update of e skip locked loop
   lease=gen_random_uuid();update public.outbox_events set lease_token=lease,lease_until=now()+interval '60 seconds' where id=o.id;
   rows=rows||jsonb_build_array(jsonb_build_object('id',o.id,'job_id',o.job_id,'lease',lease));
  end loop;return rows;
 end if;
 if p_action='outbox.sent' then update public.outbox_events set dispatched_at=now(),lease_until=null where id=p_id and lease_token=(p_payload->>'lease')::uuid;return '{}'::jsonb;end if;
 select * into j from public.jobs where id=p_id for update;
 if j.id is null then return jsonb_build_object('skip',true);end if;
 if p_action='acquire' then
  if j.status not in ('queued','retry_scheduled','running') then return jsonb_build_object('skip',true);end if;
  if j.status='running' and j.lease_until>now() then return jsonb_build_object('retry_after',30);end if;
  if j.status='running' and j.provider_started_at is not null then
   update public.jobs set status='reconciliation_required',error_code='provider_outcome_unknown',lease_until=null,updated_at=now() where id=j.id;
   update public.job_steps set status='reconciliation_required',error_code='provider_outcome_unknown',updated_at=now() where job_id=j.id and attempt=j.attempt;
   update public.budget_reservations set state='reconciliation_required' where id=j.reservation_id;return jsonb_build_object('skip',true);
  end if;
  if j.next_attempt_at>now() then return jsonb_build_object('retry_after',30);end if;
  -- A runtime outage defers queued work; it does not revoke the actor's authority.
  if not public.job_runtime_available() then return jsonb_build_object('retry_after',60);end if;
  begin
   perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'jobs:create');
   if j.type='crm.create_activity' then perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'cases:write');
   elsif j.type='source.analyze' then
    if not private.connection_allowed(j.workspace_id,j.actor_id,j.actor_type,j.connection_id) then raise exception 'permission_denied';end if;
    select * into c from public.provider_connections where workspace_id=j.workspace_id and id=j.connection_id and status='VERIFIED';
    if c.id is null or not exists(select 1 from private.credentials where workspace_id=j.workspace_id and connection_id=c.id) or not exists(select 1 from public.memberships where workspace_id=j.workspace_id and user_id=c.owner_user_id and status='active' and role in ('owner','admin','operator')) then raise exception 'permission_denied';end if;
   else raise exception 'capability_unavailable';end if;
  exception when others then
   update public.jobs set status='cancelled',error_code='authority_revoked',finished_at=now(),updated_at=now(),lease_until=null where id=j.id;
   update public.budget_reservations set state='released' where id=j.reservation_id and state='reserved';return jsonb_build_object('skip',true);
  end;
  perform 1 from public.workspaces where id=j.workspace_id for update;
  if (select count(*) from public.jobs where workspace_id=j.workspace_id and status='running' and lease_until>now()) >= (select max_concurrent_jobs from public.workspaces where id=j.workspace_id) then return jsonb_build_object('retry_after',20);end if;
  lease=gen_random_uuid();update public.jobs set status='running',attempt=attempt+1,lease_token=lease,lease_until=now()+interval '90 seconds',started_at=coalesce(started_at,now()),provider_started_at=null,updated_at=now() where id=j.id returning * into j;
  insert into public.job_steps(workspace_id,job_id,step_key,status,attempt) values(j.workspace_id,j.id,j.type,'running',j.attempt);
  v_result=to_jsonb(j);
  if j.type='source.analyze' then select v_result||jsonb_build_object('model',c.model,'owner_user_id',c.owner_user_id,'envelope',to_jsonb(cr)) into v_result from private.credentials cr where workspace_id=j.workspace_id and connection_id=c.id;end if;
  return v_result;
 end if;
 if j.status<>'running' or j.lease_token is distinct from (p_payload->>'lease')::uuid or j.lease_until<now() then raise exception 'lease_conflict';end if;
 if p_action='provider.start' then
  perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'jobs:create');
  if not private.connection_allowed(j.workspace_id,j.actor_id,j.actor_type,j.connection_id) then raise exception 'permission_denied';end if;
  if not exists(select 1 from public.provider_connections pc join public.memberships m on m.workspace_id=pc.workspace_id and m.user_id=pc.owner_user_id where pc.workspace_id=j.workspace_id and pc.id=j.connection_id and pc.status='VERIFIED' and m.status='active' and m.role in ('owner','admin','operator')) then raise exception 'permission_denied';end if;
  update public.jobs set provider_started_at=now(),updated_at=now() where id=j.id;return '{}'::jsonb;
 end if;
 if p_action='finish' then
  if j.type='crm.create_activity' then
   v_result=public.crm_mutate(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'activity.create',j.input,'job:'||j.id,repeat('a',64));
  else
   if jsonb_typeof(p_payload->'analysis')<>'object' then raise exception 'invalid_output';end if;
   insert into public.source_analyses(workspace_id,job_id,actor_id,actor_type,source_ids,result,model,brand_profile_id) values(j.workspace_id,j.id,j.actor_id,j.actor_type,array(select jsonb_array_elements_text(j.input->'source_ids'))::uuid[],p_payload->'analysis',(select model from public.provider_connections where workspace_id=j.workspace_id and id=j.connection_id),(j.input->>'brand_profile_id')::uuid) returning jsonb_build_object('analysis_id',id) into v_result;
   select coalesce((p_payload->>'input_tokens')::bigint+(p_payload->>'output_tokens')::bigint,units) into actual from public.budget_reservations where id=j.reservation_id;
   update public.budget_reservations set state='settled',actual_units=actual,updated_at=now() where id=j.reservation_id;
   insert into public.usage_events(workspace_id,actor_id,connection_id,reservation_id,input_tokens,output_tokens,model,estimated) values(j.workspace_id,j.actor_id,j.connection_id,j.reservation_id,(p_payload->>'input_tokens')::int,(p_payload->>'output_tokens')::int,(select model from public.provider_connections where workspace_id=j.workspace_id and id=j.connection_id),p_payload->>'input_tokens' is null or p_payload->>'output_tokens' is null);
  end if;
  update public.jobs set status='succeeded',result=v_result,lease_until=null,finished_at=now(),updated_at=now() where id=j.id;
  update public.job_steps set status='succeeded',duration_ms=(extract(epoch from(now()-created_at))*1000)::int,updated_at=now() where job_id=j.id and attempt=j.attempt;
  insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(j.workspace_id,j.actor_id,j.actor_type,'job.succeeded',j.id);
  return v_result;
 end if;
 if p_action='error' then
  code=case when p_payload->>'code' in ('provider_timeout','provider_invalid_output','provider_unauthorized','provider_rate_limited','provider_unavailable','invalid_evidence','invalid_facts') then p_payload->>'code' else 'execution_failed' end;
  if coalesce((p_payload->>'unknown')::boolean,false) or (j.provider_started_at is not null and code='execution_failed') then
   update public.jobs set status='reconciliation_required',error_code=code,lease_until=null,updated_at=now() where id=j.id;
   update public.budget_reservations set state='reconciliation_required',updated_at=now() where id=j.reservation_id;
  elsif coalesce((p_payload->>'retryable')::boolean,false) and j.attempt<j.max_attempts then
   update public.jobs set status='retry_scheduled',error_code=code,next_attempt_at=now()+make_interval(secs=>least(300,5*power(2,j.attempt))::int),provider_started_at=null,lease_until=null,updated_at=now() where id=j.id;
   update public.outbox_events set dispatched_at=null,lease_until=null where job_id=j.id;
  else
   update public.jobs set status='failed',error_code=code,lease_until=null,finished_at=now(),updated_at=now() where id=j.id;
   update public.budget_reservations set state='released',updated_at=now() where id=j.reservation_id and state='reserved';
  end if;
  update public.job_steps set status=(select status from public.jobs where id=j.id),error_code=code,duration_ms=(extract(epoch from(now()-created_at))*1000)::int,updated_at=now() where job_id=j.id and attempt=j.attempt;
  return '{}'::jsonb;
 end if;
 raise exception 'capability_unavailable';
end $$;
revoke all on function public.trusted_jobs(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.trusted_jobs(text,uuid,jsonb) to service_role;
