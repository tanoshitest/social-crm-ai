-- Every mutation runs in one transaction. Public callers cannot choose an identity.
create function private.context(w uuid,a uuid,t text,k uuid) returns text language plpgsql security definer set search_path='' as $$
declare r text;
begin
 if not exists(select 1 from public.workspaces where id=w and status='active') then raise exception 'permission_denied'; end if;
 if auth.role()='service_role' then
  if t='bot' then
   if not exists(select 1 from public.api_keys x join public.bot_accounts b on b.id=x.bot_account_id and b.workspace_id=x.workspace_id join public.memberships m on m.workspace_id=x.workspace_id and m.user_id=x.created_by
     where x.id=k and x.workspace_id=w and x.bot_account_id=a and x.revoked_at is null and x.expires_at>now() and b.status='active' and m.status='active' and m.role in ('owner','admin','operator')) then raise exception 'unauthorized'; end if;
   return 'bot';
  elsif t='user' then
   select role into r from public.memberships where workspace_id=w and user_id=a and status='active';
   if r is null then raise exception 'permission_denied'; end if;return r;
  end if;
  raise exception 'unauthorized';
 end if;
 if a is distinct from auth.uid() or t<>'user' or k is not null then raise exception 'unauthorized'; end if;
 r=private.member_role(w);if r is null then raise exception 'permission_denied';end if;return r;
end $$;
create function private.check_scope(w uuid,a uuid,t text,k uuid,s text) returns void language plpgsql security definer set search_path='' as $$
declare r text;
begin
 r=private.context(w,a,t,k);
 if r='bot' then
  if not exists(select 1 from public.api_keys where id=k and s=any(scopes)) then raise exception 'permission_denied';end if;
 elsif r='viewer' and s not in ('cases:read','content:read','jobs:read') then raise exception 'permission_denied';
 elsif r='operator' and s in ('content:approve','contacts:export','settings:write') then raise exception 'permission_denied';end if;
end $$;
create function private.connection_allowed(w uuid,a uuid,t text,connection uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.provider_connections c where c.workspace_id=w and c.id=connection and c.status not in ('DISABLED','ERROR') and
 ((t='user' and c.owner_user_id=a) or exists(select 1 from public.connection_grants g where g.workspace_id=w and g.connection_id=c.id and g.grantee_type=t and g.grantee_id=a and 'generate'=any(g.capabilities) and g.revoked_at is null and (g.expires_at is null or g.expires_at>now()))))
$$;
revoke all on function private.context(uuid,uuid,text,uuid),private.check_scope(uuid,uuid,text,uuid,text),private.connection_allowed(uuid,uuid,text,uuid) from public,anon,authenticated;

create function public.crm_mutate(p_workspace uuid,p_actor uuid,p_actor_type text,p_key_id uuid,p_action text,p_payload jsonb,p_idempotency_key text,p_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w uuid:=p_workspace;a uuid:=p_actor;t text:=p_actor_type;k uuid:=p_key_id;r text;scope text;resp jsonb;prior public.idempotency_records;rec public.crm_cases;item public.content_items;sid uuid;cid uuid;vid uuid;rid uuid;jobid uuid;v jsonb;n int:=0;duplicates int:=0;old_stage uuid;recordid uuid;payload_hash text:=encode(sha256(convert_to(p_payload::text,'UTF8')),'hex');
begin
 r=private.context(w,a,t,k);
 scope=case
 when p_action in ('case.create','case.patch','signal.convert','note.create','activity.create','domain.create') then 'cases:write'
 when p_action='signals.import' then 'signals:write'
 when p_action in ('draft.create','draft.edit','draft.review','brand.create') then 'content:draft'
 when p_action='draft.approve' then 'content:approve'
 when p_action='job.create' then 'jobs:create'
 else 'settings:write' end;
 perform private.check_scope(w,a,t,k,scope);
 if length(p_idempotency_key) not between 8 and 200 or length(p_hash)<>64 then raise exception 'invalid_idempotency';end if;
 insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash) values(w,a,p_action,p_idempotency_key,payload_hash) on conflict do nothing;
 select * into prior from public.idempotency_records where workspace_id=w and actor_id=a and action=p_action and key=p_idempotency_key for update;
 if prior.request_hash<>payload_hash then raise exception 'idempotency_conflict';end if;
 if prior.response is not null then return prior.response;end if;

 if p_action='case.create' or p_action='signal.convert' then
  if p_action='signal.convert' then
   select id,case_id into sid,cid from public.signals where workspace_id=w and id=(p_payload->>'signal_id')::uuid for update;
   if sid is null then raise exception 'not_found';end if;
   if cid is not null then select to_jsonb(c) into resp from public.crm_cases c where c.id=cid and c.workspace_id=w;
   end if;
  end if;
  if resp is null then
   insert into public.crm_cases(workspace_id,title,contact_id,pipeline_id,stage_id,case_type,owner_id,tags,custom_fields)
   values(w,p_payload->>'title',(p_payload->>'contact_id')::uuid,(p_payload->>'pipeline_id')::uuid,(p_payload->>'stage_id')::uuid,p_payload->>'case_type',(p_payload->>'owner_id')::uuid,array(select jsonb_array_elements_text(coalesce(p_payload->'tags','[]'))),coalesce(p_payload->'custom_fields','{}')) returning * into rec;
   if sid is not null then update public.signals set case_id=rec.id,status='converted',updated_at=now() where workspace_id=w and id=sid;end if;
   resp=to_jsonb(rec);
  end if;
 elsif p_action='case.patch' then
  select * into rec from public.crm_cases where workspace_id=w and id=(p_payload->>'id')::uuid for update;
  if rec.id is null then raise exception 'not_found';end if;
  if rec.version<>(p_payload->>'version')::int then raise exception 'version_conflict';end if;
  old_stage=rec.stage_id;
  update public.crm_cases set title=coalesce(p_payload->>'title',title),contact_id=case when p_payload?'contact_id' then (p_payload->>'contact_id')::uuid else contact_id end,
   owner_id=case when p_payload?'owner_id' then (p_payload->>'owner_id')::uuid else owner_id end,
   stage_id=coalesce((p_payload->>'stage_id')::uuid,stage_id),pipeline_id=coalesce((p_payload->>'pipeline_id')::uuid,pipeline_id),
   custom_fields=coalesce(p_payload->'custom_fields',custom_fields),tags=case when p_payload?'tags' then array(select jsonb_array_elements_text(p_payload->'tags')) else tags end,
   outcome=case when p_payload?'outcome' then p_payload->>'outcome' else outcome end,reason=case when p_payload?'reason' then p_payload->>'reason' else reason end
   where id=rec.id and workspace_id=w returning * into rec;
  if old_stage<>rec.stage_id then insert into public.stage_history(workspace_id,case_id,from_stage_id,to_stage_id,actor_id) values(w,rec.id,old_stage,rec.stage_id,a);end if;
  resp=to_jsonb(rec);
 elsif p_action='signals.import' then
  if jsonb_array_length(p_payload->'items') not between 1 and 100 then raise exception 'invalid_batch';end if;
  for v in select jsonb_array_elements(p_payload->'items') loop
   if v->>'connector_key' not in ('csv','bot','manual','webhook') or length(v->>'text') not between 1 and 20000 or coalesce(v->>'external_id','')='' or coalesce(v->>'external_namespace','')='' then raise exception 'invalid_signal';end if;
   sid=null;
   insert into public.source_items(workspace_id,connector_key,external_namespace,item_type,external_id,text,source_url,observed_at,declared_source,verification_status)
   values(w,v->>'connector_key',v->>'external_namespace',coalesce(v->>'item_type','record'),v->>'external_id',v->>'text',v->>'source_url',(v->>'observed_at')::timestamptz,v->>'declared_source','declared')
   on conflict(workspace_id,connector_key,external_namespace,item_type,external_id) do nothing returning id into sid;
   if sid is null then duplicates=duplicates+1;else insert into public.signals(workspace_id,source_item_id) values(w,sid);n=n+1;end if;
  end loop;
  insert into public.ingestion_runs(workspace_id,status,received,duplicates) values(w,'succeeded',n,duplicates);
  resp=jsonb_build_object('received',n,'duplicates',duplicates);
 elsif p_action='note.create' then
  insert into public.notes(workspace_id,case_id,body,created_by) values(w,(p_payload->>'case_id')::uuid,p_payload->>'body',a) returning to_jsonb(notes.*) into resp;
 elsif p_action='activity.create' then
  insert into public.activities(workspace_id,case_id,title,due_at,assigned_to) values(w,(p_payload->>'case_id')::uuid,p_payload->>'title',(p_payload->>'due_at')::timestamptz,(p_payload->>'assigned_to')::uuid) returning to_jsonb(activities.*) into resp;
 elsif p_action='domain.create' then
  select * into rec from public.crm_cases where workspace_id=w and id=(p_payload->>'case_id')::uuid for update;
  if rec.id is null then raise exception 'not_found';end if;
  if p_payload->>'kind'='application' and rec.case_type='recruitment' then
   insert into public.applications(workspace_id,case_id,contact_id,vacancy_id) values(w,rec.id,rec.contact_id,(p_payload->>'vacancy_id')::uuid) returning to_jsonb(applications.*) into resp;
  elsif p_payload->>'kind'='enrollment' and rec.case_type='education' then
   if not exists(select 1 from public.learners where workspace_id=w and id=(p_payload->>'learner_id')::uuid and guardian_contact_id=rec.contact_id) then raise exception 'invalid_guardian';end if;
   insert into public.enrollment_details(workspace_id,case_id,learner_id,course_id,cohort_id) values(w,rec.id,(p_payload->>'learner_id')::uuid,(p_payload->>'course_id')::uuid,(p_payload->>'cohort_id')::uuid) returning to_jsonb(enrollment_details.*) into resp;
  elsif p_payload->>'kind'='opportunity' and rec.case_type='sales' then
   insert into public.opportunity_details(workspace_id,case_id,product,value,currency) values(w,rec.id,p_payload->>'product',(p_payload->>'value')::numeric,coalesce(p_payload->>'currency','VND')) returning to_jsonb(opportunity_details.*) into resp;
  else raise exception 'invalid_domain_relation';end if;
 elsif p_action='brand.create' then
  insert into public.brand_profiles(workspace_id,name,audience,voice,approved_facts,avoid) values(w,p_payload->>'name',p_payload->>'audience',p_payload->>'voice',p_payload->'approved_facts',p_payload->'avoid') returning to_jsonb(brand_profiles.*) into resp;
 elsif p_action='draft.create' then
  if exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'source_ids','[]')) x where not exists(select 1 from public.source_items where workspace_id=w and id=x::uuid)) then raise exception 'invalid_evidence';end if;
  insert into public.content_items(workspace_id,title,brand_profile_id,variant_group_id,created_by) values(w,p_payload->>'title',(p_payload->>'brand_profile_id')::uuid,(p_payload->>'variant_group_id')::uuid,a) returning * into item;
  insert into public.content_versions(workspace_id,content_item_id,version,body,source_ids,checksum,created_by) values(w,item.id,1,p_payload->>'body',array(select jsonb_array_elements_text(coalesce(p_payload->'source_ids','[]')))::uuid[],encode(sha256(convert_to(p_payload->>'body','UTF8')),'hex'),a);
  resp=to_jsonb(item);
 elsif p_action in ('draft.edit','draft.review','draft.approve') then
  select * into item from public.content_items where workspace_id=w and id=(p_payload->>'id')::uuid for update;
  if item.id is null then raise exception 'not_found';end if;
  if item.current_version<>(p_payload->>'version')::int then raise exception 'version_conflict';end if;
  if p_action='draft.edit' then
   update public.approvals set status='invalidated',updated_at=now() where workspace_id=w and content_item_id=item.id and status='approved';
   insert into public.content_versions(workspace_id,content_item_id,version,body,source_ids,checksum,created_by)
    select w,item.id,item.current_version+1,p_payload->>'body',source_ids,encode(sha256(convert_to(p_payload->>'body','UTF8')),'hex'),a from public.content_versions where workspace_id=w and content_item_id=item.id and version=item.current_version;
   update public.content_items set current_version=current_version+1,status='draft',updated_at=now() where workspace_id=w and id=item.id returning * into item;
  elsif p_action='draft.review' then
   update public.content_items set status='in_review',updated_at=now() where workspace_id=w and id=item.id returning * into item;
  else
   if t<>'user' or item.status<>'in_review' then raise exception 'permission_denied';end if;
   insert into public.approvals(workspace_id,content_item_id,content_version,checksum,action,target,status,reviewer_id,expires_at)
    select w,item.id,item.current_version,checksum,'export','manual','approved',a,now()+interval '7 days' from public.content_versions where workspace_id=w and content_item_id=item.id and version=item.current_version;
   update public.content_items set status='approved',updated_at=now() where workspace_id=w and id=item.id returning * into item;
  end if;
  resp=to_jsonb(item);
 elsif p_action='job.create' then
  if p_payload->>'type'='content.generate' then
   perform private.check_scope(w,a,t,k,'content:draft');
   cid=(p_payload->>'provider_connection_id')::uuid;
   if not private.connection_allowed(w,a,t,cid) then raise exception 'permission_denied';end if;
   if not exists(select 1 from public.provider_connections where workspace_id=w and id=cid and status='VERIFIED') then raise exception 'connection_unverified';end if;
   if not exists(select 1 from public.brand_profiles where workspace_id=w and id=(p_payload->'input'->>'brand_profile_id')::uuid) then raise exception 'not_found';end if;
   if exists(select 1 from jsonb_array_elements_text(p_payload->'input'->'source_ids') x where not exists(select 1 from public.source_items where workspace_id=w and id=x::uuid)) then raise exception 'invalid_evidence';end if;
   rid=private.reserve_budget(w,a,16000);
  elsif p_payload->>'type'='crm.create_activity' then
   perform private.check_scope(w,a,t,k,'cases:write');
   if not exists(select 1 from public.crm_cases where workspace_id=w and id=(p_payload->'input'->>'case_id')::uuid) then raise exception 'not_found';end if;
  else raise exception 'capability_unavailable';end if;
  insert into public.jobs(workspace_id,actor_id,actor_type,key_id,type,input,connection_id,reservation_id) values(w,a,t,k,p_payload->>'type',p_payload->'input',cid,rid) returning id into jobid;
  if rid is not null then update public.budget_reservations set job_id=jobid where id=rid and workspace_id=w;end if;
  insert into public.outbox_events(workspace_id,job_id) values(w,jobid);
  resp=jsonb_build_object('job_id',jobid,'status','queued','status_url','/api/v1/jobs/'||jobid);
 elsif p_action='workflow.create' then
  if t<>'user' or r not in ('owner','admin') then raise exception 'permission_denied';end if;
  if p_payload->>'template' not in ('source_to_case','daily_content','stale_followup') then raise exception 'capability_unavailable';end if;
  if p_payload->'config'?'provider_connection_id' and not private.connection_allowed(w,a,t,(p_payload->'config'->>'provider_connection_id')::uuid) then raise exception 'permission_denied';end if;
  insert into public.workflow_versions(workspace_id,name,template,config,actor_id) values(w,p_payload->>'name',p_payload->>'template',p_payload->'config',a) returning id into vid;
  -- Keep execution disabled until P08 runtime gates pass; never pretend an active schedule.
  insert into public.schedules(workspace_id,workflow_version_id,enabled,timezone,interval_minutes,next_run_at) values(w,vid,false,p_payload->>'timezone',(p_payload->>'interval_minutes')::int,now()+interval '1 hour') returning to_jsonb(schedules.*) into resp;
 else raise exception 'capability_unavailable';end if;
 update public.idempotency_records set response=resp,updated_at=now() where id=prior.id;
 recordid=coalesce((resp->>'id')::uuid,(resp->>'job_id')::uuid);
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,a,t,p_action,recordid);
 return resp;
end $$;
revoke all on function public.crm_mutate(uuid,uuid,text,uuid,text,jsonb,text,text) from public,anon;
grant execute on function public.crm_mutate(uuid,uuid,text,uuid,text,jsonb,text,text) to authenticated,service_role;

create function public.admin_action(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid;pid uuid;pack jsonb;stage text;pos int:=0;result jsonb;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 if p_action='workspace.create' then
  if not exists(select 1 from pg_timezone_names where name=p_payload->>'timezone') then raise exception 'invalid_timezone';end if;
  select definition into pack from public.industry_packs where pack_key=p_payload->>'pack_key' and pack_version=1;
  if pack is null then raise exception 'invalid_pack';end if;
  insert into public.workspaces(name,pack_key,timezone) values(p_payload->>'name',p_payload->>'pack_key',p_payload->>'timezone') returning id into w;
  insert into public.pipelines(workspace_id,name,case_type) values(w,'Pipeline chính',p_payload->>'pack_key') returning id into pid;
  for stage in select jsonb_array_elements_text(pack->'stages') loop
   insert into public.stages(workspace_id,pipeline_id,name,position) values(w,pid,stage,pos);pos=pos+1;
  end loop;
  result=jsonb_build_object('id',w);
 elsif p_action='workspace.update' then
  w=(p_payload->>'id')::uuid;
  update public.workspaces set status=coalesce(p_payload->>'status',status),monthly_budget_units=coalesce((p_payload->>'monthly_budget_units')::bigint,monthly_budget_units),updated_at=now() where id=w returning to_jsonb(workspaces.*) into result;
 elsif p_action='membership.update' then
  w=(p_payload->>'workspace_id')::uuid;
  update public.memberships set role=coalesce(p_payload->>'role',role),status=coalesce(p_payload->>'status',status),updated_at=now() where workspace_id=w and user_id=(p_payload->>'user_id')::uuid returning to_jsonb(memberships.*) into result;
 else raise exception 'capability_unavailable';end if;
 if result is null then raise exception 'not_found';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,auth.uid(),'user','admin.'||p_action,w);
 return result;
end $$;
revoke all on function public.admin_action(text,jsonb) from public,anon;
grant execute on function public.admin_action(text,jsonb) to authenticated;

create function public.admin_workspaces() returns setof public.workspaces language plpgsql security definer set search_path='' as $$
begin if not private.is_platform_admin() then raise exception 'permission_denied';end if;return query select * from public.workspaces order by created_at desc limit 100;end $$;
revoke all on function public.admin_workspaces() from public,anon;
grant execute on function public.admin_workspaces() to authenticated;
