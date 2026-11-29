-- Supabase safeupdate requires a WHERE clause even for the singleton runtime row.
-- Migration 013 is already applied on staging; keep its history immutable.
create or replace function public.trusted_jobs(p_action text,p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.jobs;o public.outbox_events;c public.provider_connections;lease uuid;v_result jsonb;rec record;rows jsonb:='[]';actual bigint;code text;w uuid;safe boolean;
begin
 if auth.role()<>'service_role' then raise exception 'unauthorized';end if;
 if p_action='heartbeat' then update private.job_runtime set heartbeat=now(),release_sha=p_payload->>'sha' where id=true;return jsonb_build_object('enabled',(select enabled from private.job_runtime));end if;
 if p_action='activate' then update private.job_runtime set enabled=(p_payload->>'enabled')::boolean where id=true;return '{}'::jsonb;end if;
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
