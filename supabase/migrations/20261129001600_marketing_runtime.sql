create function public.trusted_marketing(p_action text,p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.jobs;c public.channel_connections;plan public.marketing_plans;s public.marketing_schedules;w uuid;a uuid;r text;lease uuid;v jsonb;v_result jsonb;budget bigint;rec record;err text;owner uuid;rate int;begin
 if auth.role()<>'service_role' then raise exception 'unauthorized';end if;
 if p_action in ('channel.save','asset.save') then
  w=(p_payload->>'workspace_id')::uuid;a=(p_payload->>'actor_id')::uuid;r=private.context(w,a,'user',null);
  if p_action='channel.save' then
   if r not in ('owner','admin') then raise exception 'permission_denied';end if;
   select * into c from public.channel_connections where id=p_id for update;
   if c.id is not null and (c.workspace_id<>w or c.owner_user_id<>a) then raise exception 'permission_denied';end if;
   if c.id is not null and c.kind<>p_payload->>'kind' then raise exception 'invalid_changes';end if;
   insert into public.channel_connections(id,workspace_id,owner_user_id,kind,label,config,masked_key) values(p_id,w,a,p_payload->>'kind',p_payload->>'label',p_payload->'config',p_payload->>'masked_key')
   on conflict(id) do update set kind=excluded.kind,label=excluded.label,config=excluded.config,masked_key=excluded.masked_key,status='UNVERIFIED',version=channel_connections.version+1,updated_at=now() returning * into c;
   insert into private.channel_credentials(connection_id,workspace_id,ciphertext,nonce,key_version) values(c.id,w,p_payload->>'ciphertext',p_payload->>'nonce',p_payload->>'key_version') on conflict(connection_id) do update set ciphertext=excluded.ciphertext,nonce=excluded.nonce,key_version=excluded.key_version;
   v_result=to_jsonb(c);
  else
   perform private.check_scope(w,a,'user',null,'content:draft');
   if p_payload->>'object_key' not like w::text||'/%' then raise exception 'invalid_changes';end if;
   insert into public.media_assets(id,workspace_id,kind,name,mime_type,size,object_key,checksum,created_by) values(p_id,w,'upload',p_payload->>'name',p_payload->>'mime_type',(p_payload->>'size')::bigint,p_payload->>'object_key',p_payload->>'checksum',a) returning to_jsonb(media_assets.*) into v_result;
  end if;
  insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,a,'user',p_action,p_id);return v_result;
 end if;
 if p_action in ('channel.test','channel.disable') then
  w=(p_payload->>'workspace_id')::uuid;a=(p_payload->>'actor_id')::uuid;perform private.check_scope(w,a,'user',null,'settings:write');
  select * into c from public.channel_connections where workspace_id=w and id=p_id and owner_user_id=a for update;
  if c.id is null then raise exception 'permission_denied';end if;
  if p_action='channel.disable' then update public.channel_connections set status='DISABLED',version=version+1,updated_at=now() where id=c.id;return jsonb_build_object('status','DISABLED');end if;
  return private.marketing_enqueue(w,a,'marketing.connection_test',jsonb_build_object('channel_id',c.id),p_payload->>'request_key');
 end if;
 if p_action='webhook.context' then
  select * into c from public.channel_connections where id=p_id and kind='webhook' and status<>'DISABLED';
  if c.id is null then raise exception 'not_found';end if;perform private.check_scope(c.workspace_id,c.owner_user_id,'user',null,'signals:write');
  select to_jsonb(c)||jsonb_build_object('envelope',to_jsonb(k)) into v_result from private.channel_credentials k where k.connection_id=c.id;return v_result;
 end if;
 if p_action='webhook.ingest' then
  select * into c from public.channel_connections where id=p_id and kind='webhook' and status<>'DISABLED' for update;
  if c.id is null then raise exception 'not_found';end if;
  if (select count(*) from private.webhook_receipts where connection_id=c.id and created_at>now()-interval '1 minute')>=60 then raise exception 'rate_limited';end if;
  insert into private.webhook_receipts(connection_id,event_id) values(c.id,p_payload->>'event_id') on conflict do nothing;
  if not found then return jsonb_build_object('duplicate',true);end if;
  v_result=public.crm_mutate(c.workspace_id,c.owner_user_id,'user',null,'signals.import',p_payload->'batch','webhook:'||c.id||':'||(p_payload->>'event_id'),repeat('a',64));
  update public.channel_connections set status='VERIFIED',error_code=null,updated_at=now() where id=c.id;return v_result;
 end if;
 if p_action='schedule.claim' then
  v_result='[]';
  for s in select * from public.marketing_schedules where enabled and next_run_at<=now() and (lease_until is null or lease_until<now()) order by next_run_at limit 10 for update skip locked loop
   lease=gen_random_uuid();update public.marketing_schedules set lease_token=lease,lease_until=now()+interval '60 seconds' where id=s.id;
   v_result=v_result||jsonb_build_array(to_jsonb(s)||jsonb_build_object('lease',lease));end loop;return v_result;
 end if;
 if p_action='schedule.enqueue' then
  select * into s from public.marketing_schedules where id=p_id and enabled and lease_token=(p_payload->>'lease')::uuid and lease_until>now() for update;
  if s.id is null then return jsonb_build_object('skip',true);end if;
  begin
   v_result=private.marketing_enqueue(s.workspace_id,s.actor_id,'marketing.automation',jsonb_build_object('schedule_id',s.id,'template',s.template,'config',s.config),'schedule:'||s.id||':'||extract(epoch from s.next_run_at)::bigint);
   update public.marketing_schedules set next_run_at=(p_payload->>'next_run_at')::timestamptz,last_run_at=now(),lease_until=null,error_code=null,updated_at=now() where id=s.id;
  exception when others then update public.marketing_schedules set enabled=false,lease_until=null,error_code='schedule_blocked',updated_at=now() where id=s.id;v_result=jsonb_build_object('blocked',true);end;return v_result;
 end if;
 if p_action='peek' then select jsonb_build_object('type',type) into v_result from public.jobs where id=p_id and type like 'marketing.%';return v_result;end if;
 select * into j from public.jobs where id=p_id and type like 'marketing.%' for update;
 if j.id is null then return jsonb_build_object('skip',true);end if;
 if p_action='acquire' then
  if j.status not in ('queued','running','retry_scheduled') then return jsonb_build_object('skip',true);end if;
  if j.status='running' and j.lease_until>now() then return jsonb_build_object('retry_after',30);end if;
  if j.provider_started_at is not null and j.external_id is null then
   update public.jobs set status='reconciliation_required',error_code='external_outcome_unknown',lease_until=null,updated_at=now() where id=j.id;
   update public.budget_reservations set state='reconciliation_required' where id=j.reservation_id;return jsonb_build_object('skip',true);
  end if;
  if not public.job_runtime_available() then return jsonb_build_object('retry_after',60);end if;
  if j.next_attempt_at>now() then return jsonb_build_object('retry_after',30);end if;
  begin
   perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'jobs:create');
   if j.type='marketing.publish' then perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'content:approve');end if;
   if j.type='marketing.automation' then
    perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'settings:write');
    if j.input?'schedule_id' and coalesce(j.input->>'manual','false')<>'true' and not exists(select 1 from public.marketing_schedules where workspace_id=j.workspace_id and id=(j.input->>'schedule_id')::uuid and enabled) then raise exception 'permission_denied';end if;
   end if;
   if j.connection_id is not null and (not private.connection_allowed(j.workspace_id,j.actor_id,j.actor_type,j.connection_id) or not exists(select 1 from public.provider_connections where workspace_id=j.workspace_id and id=j.connection_id and status='VERIFIED')) then raise exception 'permission_denied';end if;
   if j.input?'reference_id' and not exists(select 1 from public.media_assets where workspace_id=j.workspace_id and id=(j.input->>'reference_id')::uuid and approved) then raise exception 'permission_denied';end if;
   if j.input?'channel_id' then
    select * into c from public.channel_connections where workspace_id=j.workspace_id and id=(j.input->>'channel_id')::uuid and owner_user_id=j.actor_id and status<>'DISABLED';
    if c.id is null or (c.status<>'VERIFIED' and j.type<>'marketing.connection_test') then raise exception 'permission_denied';end if;
   end if;
   if j.input?'plan_id' then
    select * into plan from public.marketing_plans where workspace_id=j.workspace_id and id=(j.input->>'plan_id')::uuid;
    if plan.id is null or plan.status='cancelled' then raise exception 'permission_denied';end if;
    if j.type='marketing.plan' and plan.version<>(j.input->>'plan_version')::int then raise exception 'version_conflict';end if;
    if j.type='marketing.publish' and (plan.status<>'scheduled' or private.plan_checksum(plan)<>j.input->>'checksum' or not exists(select 1 from public.marketing_approvals where workspace_id=j.workspace_id and plan_id=plan.id and phase='publish' and target=c.id::text and checksum=private.plan_checksum(plan) and expires_at>now())) then raise exception 'permission_denied';end if;
   end if;
  exception when others then
   update public.jobs set status=case when external_id is not null then 'reconciliation_required' else 'cancelled' end,error_code='authority_revoked',lease_until=null,updated_at=now() where id=j.id;
   update public.budget_reservations set state=case when j.external_id is not null then 'reconciliation_required' else 'released' end where id=j.reservation_id and state='reserved';return jsonb_build_object('skip',true);
  end;
  perform 1 from public.workspaces where id=j.workspace_id for update;
  if coalesce(c.id,j.connection_id) is not null then
   insert into private.marketing_rate_windows(connection_id,window_start,used) values(coalesce(c.id,j.connection_id),date_trunc('minute',now()),1)
   on conflict(connection_id,window_start) do update set used=marketing_rate_windows.used+1 where marketing_rate_windows.used<30 returning used into rate;
   if rate is null then return jsonb_build_object('retry_after',60);end if;
  end if;
  if (select count(*) from public.jobs where workspace_id=j.workspace_id and status='running' and lease_until>now())>=(select max_concurrent_jobs from public.workspaces where id=j.workspace_id) then return jsonb_build_object('retry_after',30);end if;
  lease=gen_random_uuid();update public.jobs set status='running',attempt=attempt+1,lease_token=lease,lease_until=now()+interval '180 seconds',started_at=coalesce(started_at,now()),updated_at=now() where id=j.id returning * into j;
  insert into public.job_steps(workspace_id,job_id,step_key,status,attempt) values(j.workspace_id,j.id,j.type,'running',j.attempt);
  v_result=to_jsonb(j)||jsonb_build_object('channel',to_jsonb(c),'plan',to_jsonb(plan));
  if c.id is not null then select v_result||jsonb_build_object('channel_envelope',to_jsonb(k)) into v_result from private.channel_credentials k where k.connection_id=c.id;end if;
  if j.connection_id is not null then select v_result||jsonb_build_object('provider',to_jsonb(pc),'provider_envelope',to_jsonb(k)) into v_result from public.provider_connections pc join private.credentials k on k.connection_id=pc.id where pc.id=j.connection_id and pc.workspace_id=j.workspace_id;end if;
  if plan.id is not null then
   select v_result||jsonb_build_object('brand',to_jsonb(b)) into v_result from public.brand_profiles b where b.workspace_id=j.workspace_id and b.id=plan.brand_profile_id;
   select v_result||jsonb_build_object('sources',coalesce(jsonb_agg(jsonb_build_object('id',id,'text',left(text,1500),'source_url',source_url)),'[]')) into v_result from public.source_items where workspace_id=j.workspace_id and id=any(plan.source_ids);
   select v_result||jsonb_build_object('content',to_jsonb(vv)) into v_result from (select 1) x left join public.content_items cc on cc.workspace_id=j.workspace_id and cc.id=plan.content_item_id left join public.content_versions vv on vv.workspace_id=cc.workspace_id and vv.content_item_id=cc.id and vv.version=cc.current_version;
   select v_result||jsonb_build_object('assets',coalesce(jsonb_agg(to_jsonb(aa)),'[]')) into v_result from public.media_assets aa where aa.workspace_id=j.workspace_id and aa.plan_id=plan.id;
  end if;
  if j.input?'reference_id' then select v_result||jsonb_build_object('reference',to_jsonb(rr)) into v_result from public.media_assets rr where rr.workspace_id=j.workspace_id and rr.id=(j.input->>'reference_id')::uuid and approved;end if;
  if j.input?'watch_id' then select v_result||jsonb_build_object('watch',to_jsonb(ss)) into v_result from public.source_watches ss where ss.workspace_id=j.workspace_id and ss.id=(j.input->>'watch_id')::uuid;end if;
  return v_result;
 end if;
 if j.status<>'running' or j.lease_token is distinct from (p_payload->>'lease')::uuid or j.lease_until<now() then raise exception 'lease_conflict';end if;
 if p_action='start' then
  perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'jobs:create');
  if j.type='marketing.publish' then
   perform private.check_scope(j.workspace_id,j.actor_id,j.actor_type,j.key_id,'content:approve');
   select * into plan from public.marketing_plans where workspace_id=j.workspace_id and id=(j.input->>'plan_id')::uuid for update;
   if plan.status<>'scheduled' or private.plan_checksum(plan)<>j.input->>'checksum' or not exists(select 1 from public.marketing_approvals where workspace_id=j.workspace_id and plan_id=plan.id and phase='publish' and target=j.input->>'channel_id' and checksum=private.plan_checksum(plan) and expires_at>now()) then raise exception 'permission_denied';end if;
  end if;
  if j.connection_id is not null and not private.connection_allowed(j.workspace_id,j.actor_id,j.actor_type,j.connection_id) then raise exception 'permission_denied';end if;
  if j.input?'reference_id' and not exists(select 1 from public.media_assets where workspace_id=j.workspace_id and id=(j.input->>'reference_id')::uuid and approved) then raise exception 'permission_denied';end if;
  if j.input?'channel_id' and not exists(select 1 from public.channel_connections where workspace_id=j.workspace_id and id=(j.input->>'channel_id')::uuid and owner_user_id=j.actor_id and status='VERIFIED') then raise exception 'permission_denied';end if;
  update public.jobs set provider_started_at=now(),updated_at=now() where id=j.id;return '{}';
 end if;
 if p_action='external' then
  update public.jobs set external_id=p_payload->>'external_id',status='retry_scheduled',next_attempt_at=now()+interval '20 seconds',lease_until=null,updated_at=now() where id=j.id;
  update public.outbox_events set dispatched_at=null,lease_until=null where job_id=j.id;return '{}';
 end if;
 if p_action='finish' then
  if j.type='marketing.connection_test' then update public.channel_connections set status='VERIFIED',error_code=null,updated_at=now() where workspace_id=j.workspace_id and id=(j.input->>'channel_id')::uuid;
  elsif j.type='marketing.source' then
   if jsonb_array_length(p_payload->'batch'->'items')>0 then v_result=public.crm_mutate(j.workspace_id,j.actor_id,'user',null,'signals.import',p_payload->'batch','job:'||j.id,repeat('a',64));else v_result=jsonb_build_object('received',0);end if;
   update public.source_watches set cursor=p_payload->>'cursor',last_sync_at=now(),error_code=null,updated_at=now() where workspace_id=j.workspace_id and id=(j.input->>'watch_id')::uuid;
   for v in select * from jsonb_array_elements(coalesce(p_payload->'snapshots','[]')) loop
    insert into public.metric_snapshots(workspace_id,source_item_id,observed_at,engagement,reach,raw_metrics)
    select j.workspace_id,ss.id,(v->>'observed_at')::timestamptz,(v->>'engagement')::bigint,(v->>'reach')::bigint,v->'raw_metrics' from public.source_items ss where ss.workspace_id=j.workspace_id and ss.connector_key='bot' and ss.external_namespace=v->>'external_namespace' and ss.external_id=v->>'external_id' and ss.item_type='post';
   end loop;
  elsif j.type='marketing.trends' then
   v=p_payload->'output';insert into public.trend_evaluations(workspace_id,topic,score,score_version,window_start,window_end,source_ids,completeness,reasons) values(j.workspace_id,j.input->>'topic',(v->>'score')::numeric,'engagement-velocity-v1',(v->>'window_start')::timestamptz,(v->>'window_end')::timestamptz,array(select jsonb_array_elements_text(j.input->'source_ids'))::uuid[],(v->>'completeness')::numeric,v->'reasons');
  elsif j.type='marketing.plan' then
   select * into plan from public.marketing_plans where workspace_id=j.workspace_id and id=(j.input->>'plan_id')::uuid for update;
   if plan.version<>(j.input->>'plan_version')::int or plan.status='cancelled' then raise exception 'version_conflict';end if;
   if j.input->>'task'='plan.research' then update public.marketing_plans set topic=p_payload->'output',status='awaiting_topic',version=version+1,quality=null,updated_at=now() where id=plan.id;
   elsif j.input->>'task'='plan.write' then
    v_result=public.crm_mutate(j.workspace_id,j.actor_id,'user',null,'draft.create',jsonb_build_object('title',p_payload->'output'->>'title','body',p_payload->'output'->>'body','brand_profile_id',plan.brand_profile_id,'source_ids',to_jsonb(plan.source_ids)),'job:'||j.id,repeat('a',64));
    update public.marketing_plans set content_item_id=(v_result->>'id')::uuid,status='review',quality=null,version=version+1,updated_at=now() where id=plan.id;
   elsif j.input->>'task'='plan.check' then update public.marketing_plans set quality=p_payload->'output',updated_at=now() where id=plan.id;
   elsif j.input->>'task'='plan.media' then
    v=p_payload->'asset';insert into public.media_assets(id,workspace_id,plan_id,job_id,kind,name,mime_type,size,object_key,checksum,created_by) values((v->>'id')::uuid,j.workspace_id,plan.id,j.id,j.input->>'kind',v->>'name',v->>'mime_type',(v->>'size')::bigint,v->>'object_key',v->>'checksum',j.actor_id);
    update public.marketing_plans set quality=null,status='review',version=version+1,updated_at=now() where id=plan.id;
   end if;
  elsif j.type='marketing.publish' then
   select * into plan from public.marketing_plans where workspace_id=j.workspace_id and id=(j.input->>'plan_id')::uuid for update;
   update public.marketing_plans set status='published',remote_id=p_payload->>'remote_id',remote_url=p_payload->>'remote_url',updated_at=now() where id=plan.id;
  elsif j.type='marketing.metrics' then
   insert into public.content_measurements(workspace_id,content_item_id,source_url,observed_at,window_hours,engagement,reach,provenance,raw_metrics)
   select j.workspace_id,pp.content_item_id,pp.remote_url,now(),extract(epoch from(now()-pp.created_at))/3600,(p_payload->>'engagement')::bigint,(p_payload->>'reach')::bigint,'meta_page',p_payload->'raw_metrics' from public.marketing_plans pp where pp.workspace_id=j.workspace_id and pp.id=(j.input->>'plan_id')::uuid;
  end if;
  if j.reservation_id is not null then
   select coalesce((p_payload->>'input_tokens')::bigint+(p_payload->>'output_tokens')::bigint,units) into budget from public.budget_reservations where id=j.reservation_id;
   update public.budget_reservations set state='settled',actual_units=budget,updated_at=now() where id=j.reservation_id;
   if j.connection_id is not null then insert into public.usage_events(workspace_id,actor_id,connection_id,reservation_id,input_tokens,output_tokens,model,estimated) select j.workspace_id,j.actor_id,j.connection_id,j.reservation_id,(p_payload->>'input_tokens')::int,(p_payload->>'output_tokens')::int,coalesce(p_payload->>'model',model),(p_payload->>'input_tokens') is null or (p_payload->>'output_tokens') is null from public.provider_connections where id=j.connection_id;end if;
  end if;
  update public.jobs set status='succeeded',result=coalesce(v_result,p_payload->'output',p_payload-'lease'),finished_at=now(),lease_until=null,updated_at=now() where id=j.id;
  update public.job_steps set status='succeeded',duration_ms=(extract(epoch from(now()-created_at))*1000)::int,updated_at=now() where job_id=j.id and attempt=j.attempt;return coalesce(v_result,'{}');
 end if;
 if p_action='error' then
  err=case when p_payload->>'code' in ('provider_unauthorized','provider_rate_limited','provider_timeout','provider_unavailable','provider_invalid_output','invalid_evidence','version_conflict','connection_unverified','missing_media','unsupported_media','invalid_facts') then p_payload->>'code' else 'execution_failed' end;
  if j.input?'channel_id' then update public.channel_connections set error_code=err,status=case when err='provider_unauthorized' and status<>'DISABLED' then 'ERROR' else status end,updated_at=now() where workspace_id=j.workspace_id and id=(j.input->>'channel_id')::uuid;end if;
  if j.input?'watch_id' then update public.source_watches set error_code=err,updated_at=now() where workspace_id=j.workspace_id and id=(j.input->>'watch_id')::uuid;end if;
  if (j.provider_started_at is not null and (coalesce((p_payload->>'unknown')::boolean,false) or err='execution_failed')) or (j.external_id is not null and not coalesce((p_payload->>'retryable')::boolean,false)) then
   update public.jobs set status='reconciliation_required',error_code=err,lease_until=null,updated_at=now() where id=j.id;update public.budget_reservations set state='reconciliation_required' where id=j.reservation_id;
  elsif coalesce((p_payload->>'retryable')::boolean,false) and j.attempt<(case when j.external_id is not null then 120 else 3 end) then
   update public.jobs set status='retry_scheduled',provider_started_at=null,next_attempt_at=now()+interval '60 seconds',error_code=err,lease_until=null,updated_at=now() where id=j.id;update public.outbox_events set dispatched_at=null,lease_until=null where job_id=j.id;
  else
   update public.jobs set status='failed',error_code=err,lease_until=null,finished_at=now(),updated_at=now() where id=j.id;update public.budget_reservations set state=case when j.external_id is not null then 'reconciliation_required' else 'released' end where id=j.reservation_id and state='reserved';
  end if;
  if j.input->>'task'='plan.write' then update public.marketing_plans set status='topic_approved',updated_at=now() where workspace_id=j.workspace_id and id=(j.input->>'plan_id')::uuid and status='writing';end if;
  update public.job_steps set status=(select status from public.jobs where id=j.id),error_code=err,updated_at=now() where job_id=j.id and attempt=j.attempt;return '{}';
 end if;
 raise exception 'invalid_changes';end $$;
revoke all on function public.trusted_marketing(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.trusted_marketing(text,uuid,jsonb) to service_role;
