-- Customer-installable marketing workflow. Existing CRM and applied migrations remain intact.
create table public.channel_connections(
 id uuid primary key,workspace_id uuid not null references public.workspaces(id),owner_user_id uuid not null,
 kind text not null check(kind in ('meta_page','google_sheets','replicate','webhook')),label text not null,config jsonb not null,
 status text not null default 'UNVERIFIED' check(status in ('UNVERIFIED','VERIFIED','ERROR','DISABLED')),masked_key text not null,error_code text,
 next_sheet_row int not null default 2 check(next_sheet_row>=2),version int not null default 1,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,owner_user_id) references public.memberships(workspace_id,user_id)
);
create table private.channel_credentials(connection_id uuid primary key,workspace_id uuid not null,ciphertext text not null,nonce text not null,key_version text not null,foreign key(workspace_id,connection_id) references public.channel_connections(workspace_id,id));
create table public.marketing_plans(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,title text not null check(length(title) between 1 and 300),goal text not null check(length(goal) between 1 and 2000),
 brand_profile_id uuid not null,provider_connection_id uuid not null,source_ids uuid[] not null,
 status text not null default 'draft' check(status in ('draft','awaiting_topic','topic_approved','writing','review','approved','scheduled','published','cancelled')),
 topic jsonb,quality jsonb,content_item_id uuid,version int not null default 1,target_connection_id uuid,remote_id text,remote_url text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,actor_id) references public.memberships(workspace_id,user_id),foreign key(workspace_id,brand_profile_id) references public.brand_profiles(workspace_id,id),
 foreign key(workspace_id,provider_connection_id) references public.provider_connections(workspace_id,id),foreign key(workspace_id,content_item_id) references public.content_items(workspace_id,id),foreign key(workspace_id,target_connection_id) references public.channel_connections(workspace_id,id)
);
create table public.media_assets(
 id uuid primary key,workspace_id uuid not null references public.workspaces(id),plan_id uuid,job_id uuid unique,kind text not null check(kind in ('upload','image','video')),
 name text not null,mime_type text not null,size bigint not null check(size between 1 and 104857600),object_key text not null unique,checksum text not null,
 approved boolean not null default false,reviewed_by uuid,created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,plan_id) references public.marketing_plans(workspace_id,id),foreign key(workspace_id,job_id) references public.jobs(workspace_id,id)
);
create table public.marketing_approvals(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,plan_id uuid not null,phase text not null check(phase in ('topic','publish','handoff')),
 plan_version int not null,checksum text not null,target text not null,reviewer_id uuid not null,expires_at timestamptz not null default now()+interval '7 days',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,plan_id) references public.marketing_plans(workspace_id,id)
);
create table public.source_watches(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,channel_id uuid not null,label text not null,
 keywords text[] not null,match text not null check(match in ('any','all')),cursor text,last_sync_at timestamptz,error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,channel_id) references public.channel_connections(workspace_id,id)
);
create table public.marketing_schedules(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),actor_id uuid not null,name text not null,
 template text not null check(template in ('source_sync','daily_content','source_to_case','stale_followup')),config jsonb not null,timezone text not null,
 interval_minutes int not null check(interval_minutes between 60 and 43200),daily_at text,enabled boolean not null default false,next_run_at timestamptz not null,
 lease_token uuid,lease_until timestamptz,last_run_at timestamptz,error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
alter table public.jobs add column external_id text;
alter table public.content_measurements add column raw_metrics jsonb not null default '{}';
alter table public.metric_snapshots add column raw_metrics jsonb not null default '{}';
create table private.webhook_receipts(connection_id uuid not null,event_id text not null,created_at timestamptz not null default now(),primary key(connection_id,event_id));
create index webhook_receipts_recent on private.webhook_receipts(connection_id,created_at);
create table private.marketing_rate_windows(connection_id uuid not null,window_start timestamptz not null,used int not null,primary key(connection_id,window_start));
create table public.marketing_reconciliations(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),job_id uuid not null,actor_id uuid not null,resolution text not null,actual_units bigint not null,note text not null,remote_id text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(workspace_id,job_id) references public.jobs(workspace_id,id));
alter table public.marketing_reconciliations enable row level security;
revoke all on public.marketing_reconciliations from public,anon,authenticated;
grant select on public.marketing_reconciliations to authenticated;grant all on public.marketing_reconciliations to service_role;
create policy admin_read on public.marketing_reconciliations for select to authenticated using(private.member_role(workspace_id) in ('owner','admin'));
do $$declare t text;begin
 foreach t in array array['channel_connections','marketing_plans','media_assets','marketing_approvals','source_watches','marketing_schedules'] loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant select on public.%I to authenticated',t);execute format('grant all on public.%I to service_role',t);
 if t='channel_connections' then execute format('create policy owner_read on public.%I for select to authenticated using(private.member_role(workspace_id) is not null and owner_user_id=auth.uid())',t);
 else execute format('create policy tenant_read on public.%I for select to authenticated using(private.member_role(workspace_id) is not null)',t);end if;
 end loop;
end $$;
create index marketing_schedules_due on public.marketing_schedules(next_run_at) where enabled;
create function private.plan_checksum(p public.marketing_plans) returns text language sql stable security definer set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_object('version',p.version,'topic',p.topic,'content_version',c.current_version,'body',v.body,'media',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'checksum',a.checksum,'approved',a.approved) order by a.id) from public.media_assets a where a.workspace_id=p.workspace_id and a.plan_id=p.id),'[]'))::text,'UTF8')),'hex')
 from (select 1) x left join public.content_items c on c.workspace_id=p.workspace_id and c.id=p.content_item_id left join public.content_versions v on v.workspace_id=c.workspace_id and v.content_item_id=c.id and v.version=c.current_version
$$;
revoke all on function private.plan_checksum(public.marketing_plans) from public,anon,authenticated;
create function private.marketing_enqueue(w uuid,a uuid,kind text,p jsonb,request_key text,units bigint default 0,due timestamptz default now()) returns jsonb language plpgsql security definer set search_path='' as $$
declare j uuid;r uuid;prior public.idempotency_records;h text:=encode(sha256(convert_to(p::text,'UTF8')),'hex');begin
 perform private.check_scope(w,a,'user',null,'jobs:create');
 if not public.job_runtime_available() then raise exception 'capability_unavailable';end if;
 insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash) values(w,a,kind,request_key,h) on conflict do nothing;
 select * into prior from public.idempotency_records where workspace_id=w and actor_id=a and action=kind and key=request_key for update;
 if prior.request_hash<>h then raise exception 'idempotency_conflict';end if;if prior.response is not null then return prior.response;end if;
 if units>0 then r=private.reserve_budget(w,a,units);end if;
 update public.workspaces set jobs_enabled=true where id=w;
 insert into public.jobs(workspace_id,actor_id,actor_type,type,input,connection_id,reservation_id,next_attempt_at)
 values(w,a,'user',kind,p,(p->>'provider_connection_id')::uuid,r,due) returning id into j;
 if r is not null then update public.budget_reservations set job_id=j where id=r;end if;
 insert into public.outbox_events(workspace_id,job_id) values(w,j);
 update public.idempotency_records set response=jsonb_build_object('job_id',j,'status','queued') where id=prior.id;
 return jsonb_build_object('job_id',j,'status','queued');end $$;
revoke all on function private.marketing_enqueue(uuid,uuid,text,jsonb,text,bigint,timestamptz) from public,anon,authenticated;

create function public.marketing_mutate(p_workspace uuid,p_action text,p_payload jsonb,p_key text,p_actor uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid:=p_workspace;a uuid:=coalesce(auth.uid(),p_actor);role text;plan public.marketing_plans;ch public.channel_connections;result jsonb;obj uuid;task text;units bigint:=0;cfg jsonb;p jsonb;ids uuid[];content public.content_items;cv public.content_versions;row_start int;rows jsonb;prior public.idempotency_records;j public.jobs;asset public.media_assets;snapshot jsonb;brand jsonb;h text:=encode(sha256(convert_to(p_payload::text,'UTF8')),'hex');begin
 if auth.role()<>'service_role' and p_actor is not null and p_actor is distinct from auth.uid() then raise exception 'unauthorized';end if;
 role=private.context(w,a,'user',null);if role='viewer' then raise exception 'permission_denied';end if;
 if length(coalesce(p_key,'')) not between 8 and 200 then raise exception 'invalid_idempotency';end if;
 if octet_length(p_payload::text)>65536 then raise exception 'invalid_changes';end if;
 insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash) values(w,a,'marketing.command.'||p_action,p_key,h) on conflict do nothing;
 select * into prior from public.idempotency_records where workspace_id=w and actor_id=a and action='marketing.command.'||p_action and key=p_key for update;
 if prior.request_hash<>h then raise exception 'idempotency_conflict';end if;if prior.response is not null then return prior.response;end if;
 if p_action='plan.create' then
  if not private.connection_allowed(w,a,'user',(p_payload->>'provider_connection_id')::uuid) or not exists(select 1 from public.provider_connections where workspace_id=w and id=(p_payload->>'provider_connection_id')::uuid and status='VERIFIED') then raise exception 'connection_unverified';end if;
  if not exists(select 1 from public.brand_profiles where workspace_id=w and id=(p_payload->>'brand_profile_id')::uuid) then raise exception 'invalid_evidence';end if;
  ids=array(select jsonb_array_elements_text(p_payload->'source_ids'))::uuid[];
  if cardinality(ids) not between 1 and 10 or exists(select 1 from unnest(ids) x where not exists(select 1 from public.source_items where workspace_id=w and id=x)) then raise exception 'invalid_evidence';end if;
  perform pg_advisory_xact_lock(hashtextextended(w::text||a::text||p_key,0));
  select response into result from public.idempotency_records where workspace_id=w and actor_id=a and action=p_action and key=p_key;
  if result is not null then return result;end if;
  insert into public.marketing_plans(workspace_id,actor_id,title,goal,brand_profile_id,provider_connection_id,source_ids) values(w,a,p_payload->>'title',p_payload->>'goal',(p_payload->>'brand_profile_id')::uuid,(p_payload->>'provider_connection_id')::uuid,ids) returning to_jsonb(marketing_plans.*) into result;
  insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash,response) values(w,a,p_action,p_key,encode(sha256(convert_to(p_payload::text,'UTF8')),'hex'),result);
 elsif p_action='watch.create' then
  select * into ch from public.channel_connections where workspace_id=w and id=(p_payload->>'channel_id')::uuid and owner_user_id=a and kind='meta_page' and status='VERIFIED';if ch.id is null then raise exception 'connection_unverified';end if;
  insert into public.source_watches(workspace_id,actor_id,channel_id,label,keywords,match) values(w,a,ch.id,p_payload->>'label',array(select jsonb_array_elements_text(p_payload->'keywords')),p_payload->>'match') returning to_jsonb(source_watches.*) into result;
 elsif p_action='watch.sync' then
  select jsonb_build_object('watch_id',s.id,'channel_id',s.channel_id) into p from public.source_watches s join public.channel_connections c on c.workspace_id=s.workspace_id and c.id=s.channel_id where s.workspace_id=w and s.id=(p_payload->>'id')::uuid and c.owner_user_id=a and c.status='VERIFIED';
  if p is null then raise exception 'permission_denied';end if;result=private.marketing_enqueue(w,a,'marketing.source',p,p_key);
 elsif p_action='sheets.export' then
  select * into ch from public.channel_connections where workspace_id=w and id=(p_payload->>'channel_id')::uuid and owner_user_id=a and kind='google_sheets' and status='VERIFIED' for update;
  if ch.id is null then raise exception 'connection_unverified';end if;
  select response into result from public.idempotency_records where workspace_id=w and actor_id=a and action='marketing.sheets' and key=p_key;if result is not null then return result;end if;
  ids=array(select jsonb_array_elements_text(p_payload->'source_ids'))::uuid[];
  select jsonb_agg(jsonb_build_array(id::text,source_url,text,observed_at::text,connector_key,verification_status) order by id) into rows from public.source_items where workspace_id=w and id=any(ids);
  if coalesce(jsonb_array_length(rows),0)<>cardinality(ids) or cardinality(ids) not between 1 and 100 then raise exception 'invalid_evidence';end if;
  row_start=ch.next_sheet_row;update public.channel_connections set next_sheet_row=next_sheet_row+cardinality(ids) where id=ch.id;
  result=private.marketing_enqueue(w,a,'marketing.sheets',jsonb_build_object('channel_id',ch.id,'rows',rows,'row_start',row_start),p_key);
 elsif p_action='job.reconcile' then
  if role not in ('owner','admin') or not private.is_platform_admin() then raise exception 'permission_denied';end if;
  select * into j from public.jobs where workspace_id=w and id=(p_payload->>'id')::uuid and type like 'marketing.%' and status='reconciliation_required' for update;
  if j.id is null then raise exception 'invalid_changes';end if;
  if length(coalesce(p_payload->>'note','')) not between 10 and 1000 or coalesce(p_payload->>'actual_units','')!~ '^[0-9]{1,10}$' or (p_payload->>'actual_units')::bigint>1000000000 or coalesce(p_payload->>'resolution','') not in ('confirmed_succeeded','confirmed_failed') then raise exception 'invalid_changes';end if;
  if p_payload->>'resolution'='confirmed_succeeded' then
   if j.type<>'marketing.publish' or coalesce(p_payload->>'remote_id','')!~ '^[0-9_]{1,150}$' then raise exception 'invalid_changes';end if;
   update public.marketing_plans set status='published',remote_id=p_payload->>'remote_id',remote_url='https://www.facebook.com/'||(p_payload->>'remote_id'),updated_at=now() where workspace_id=w and id=(j.input->>'plan_id')::uuid;
  end if;
  update public.budget_reservations set state='settled',actual_units=(p_payload->>'actual_units')::bigint,updated_at=now() where workspace_id=w and id=j.reservation_id;
  update public.jobs set status=case when p_payload->>'resolution'='confirmed_succeeded' then 'succeeded' else 'failed' end,finished_at=now(),error_code='human_reconciled',result=jsonb_build_object('provenance','human_reconciled','resolution',p_payload->>'resolution','remote_id',p_payload->>'remote_id'),updated_at=now() where id=j.id returning to_jsonb(jobs.*) into result;
  insert into public.marketing_reconciliations(workspace_id,job_id,actor_id,resolution,actual_units,note,remote_id) values(w,j.id,a,p_payload->>'resolution',(p_payload->>'actual_units')::bigint,p_payload->>'note',p_payload->>'remote_id');
 elsif p_action='media.detach' then
  if role not in ('owner','admin') then raise exception 'permission_denied';end if;
  select * into asset from public.media_assets where workspace_id=w and id=(p_payload->>'id')::uuid for update;
  select * into plan from public.marketing_plans where workspace_id=w and id=asset.plan_id for update;
  if plan.id is null or plan.status in ('scheduled','published','cancelled') then raise exception 'invalid_changes';end if;
  update public.media_assets set plan_id=null,updated_at=now() where id=asset.id returning to_jsonb(media_assets.*) into result;
  update public.marketing_plans set version=version+1,quality=null,status='review',updated_at=now() where id=plan.id;
 elsif p_action='trend.evaluate' then
  ids=array(select jsonb_array_elements_text(p_payload->'source_ids'))::uuid[];
  if cardinality(ids) not between 1 and 20 or exists(select 1 from unnest(ids) x where not exists(select 1 from public.source_items where workspace_id=w and id=x)) then raise exception 'invalid_evidence';end if;
  result=private.marketing_enqueue(w,a,'marketing.trends',p_payload,p_key);
 elsif p_action='media.review' then
  if role not in ('owner','admin') then raise exception 'permission_denied';end if;
  update public.media_assets set approved=(p_payload->>'approved')::boolean,reviewed_by=a,updated_at=now() where workspace_id=w and id=(p_payload->>'id')::uuid returning to_jsonb(media_assets.*) into result;
 elsif p_action='schedule.create' then
  if role not in ('owner','admin') then raise exception 'permission_denied';end if;
  cfg=p_payload->'config';
  if not exists(select 1 from pg_timezone_names where name=p_payload->>'timezone') then raise exception 'invalid_changes';end if;
  if cfg?'provider_connection_id' and not private.connection_allowed(w,a,'user',(cfg->>'provider_connection_id')::uuid) then raise exception 'permission_denied';end if;
  if cfg?'watch_id' and not exists(select 1 from public.source_watches where workspace_id=w and id=(cfg->>'watch_id')::uuid and actor_id=a) then raise exception 'permission_denied';end if;
  insert into public.marketing_schedules(workspace_id,actor_id,name,template,config,timezone,interval_minutes,daily_at,enabled,next_run_at) values(w,a,p_payload->>'name',p_payload->>'template',cfg,p_payload->>'timezone',(p_payload->>'interval_minutes')::int,p_payload->>'daily_at',(p_payload->>'enabled')::boolean,(p_payload->>'next_run_at')::timestamptz) returning to_jsonb(marketing_schedules.*) into result;
 elsif p_action in ('schedule.pause','schedule.resume','schedule.run') then
  if role not in ('owner','admin') then raise exception 'permission_denied';end if;
  if p_action='schedule.run' then
   select jsonb_build_object('schedule_id',id,'template',template,'config',config,'manual',true) into p from public.marketing_schedules where workspace_id=w and id=(p_payload->>'id')::uuid and actor_id=a;
   if p is null then raise exception 'permission_denied';end if;result=private.marketing_enqueue(w,a,'marketing.automation',p,p_key);
  else update public.marketing_schedules set enabled=(p_action='schedule.resume'),updated_at=now() where workspace_id=w and id=(p_payload->>'id')::uuid and actor_id=a returning to_jsonb(marketing_schedules.*) into result;end if;
 else
  select * into plan from public.marketing_plans where workspace_id=w and id=(p_payload->>'id')::uuid for update;
  if plan.id is null then raise exception 'not_found';end if;
  if p_action not in ('plan.metrics') and plan.version is distinct from (p_payload->>'version')::int then raise exception 'version_conflict';end if;
  if p_action in ('plan.approve_topic','plan.approve_publish','plan.handoff','plan.record_handoff') and role not in ('owner','admin') then raise exception 'permission_denied';end if;
  if plan.status='cancelled' then raise exception 'invalid_changes';end if;
  if p_action='plan.cancel' then
   update public.marketing_plans set status='cancelled',version=version+1,updated_at=now() where id=plan.id returning * into plan;
  elsif p_action='plan.approve_topic' then
   if plan.status not in ('awaiting_topic','topic_approved') or plan.topic is null then raise exception 'invalid_changes';end if;
   insert into public.marketing_approvals(workspace_id,plan_id,phase,plan_version,checksum,target,reviewer_id) values(w,plan.id,'topic',plan.version,private.plan_checksum(plan),'research',a);
   update public.marketing_plans set status='topic_approved',updated_at=now() where id=plan.id returning * into plan;
  elsif p_action='plan.edit' then
   if plan.content_item_id is null or plan.status in ('scheduled','published','writing') then raise exception 'invalid_changes';end if;
   select * into content from public.content_items where workspace_id=w and id=plan.content_item_id;
   perform public.crm_mutate(w,a,'user',null,'draft.edit',jsonb_build_object('id',content.id,'version',content.current_version,'body',p_payload->>'body'),'marketing:'||p_key,repeat('a',64));
   update public.marketing_plans set status='review',quality=null,version=version+1,updated_at=now() where id=plan.id returning * into plan;
  elsif p_action in ('plan.approve_publish','plan.handoff') then
   if plan.content_item_id is null or plan.status not in ('review','approved') or plan.quality is null then raise exception 'invalid_changes';end if;
   if not exists(select 1 from public.content_items ci join public.content_versions vv on vv.workspace_id=ci.workspace_id and vv.content_item_id=ci.id and vv.version=ci.current_version where ci.workspace_id=w and ci.id=plan.content_item_id and vv.checksum=plan.quality->>'body_checksum') then raise exception 'version_conflict';end if;
   if exists(select 1 from public.media_assets where workspace_id=w and plan_id=plan.id and not approved) then raise exception 'invalid_changes';end if;
   if (select count(*) from public.media_assets where workspace_id=w and plan_id=plan.id)>1 then raise exception 'invalid_changes';end if;
   if p_action='plan.approve_publish' then
    select * into ch from public.channel_connections where workspace_id=w and id=(p_payload->>'channel_id')::uuid and owner_user_id=a and kind='meta_page' and status='VERIFIED';
    if ch.id is null then raise exception 'connection_unverified';end if;
   end if;
   insert into public.marketing_approvals(workspace_id,plan_id,phase,plan_version,checksum,target,reviewer_id) values(w,plan.id,case when p_action='plan.handoff' then 'handoff' else 'publish' end,plan.version,private.plan_checksum(plan),coalesce(ch.id::text,'manual'),a);
   update public.marketing_plans set status='approved',target_connection_id=ch.id,updated_at=now() where id=plan.id returning * into plan;
  elsif p_action='plan.record_handoff' then
   if not exists(select 1 from public.marketing_approvals where workspace_id=w and plan_id=plan.id and phase='handoff' and checksum=private.plan_checksum(plan) and expires_at>now()) then raise exception 'permission_denied';end if;
   update public.marketing_plans set status='published',remote_url=p_payload->>'source_url',updated_at=now() where id=plan.id returning * into plan;
  elsif p_action='plan.schedule' then
   if role not in ('owner','admin') or plan.status<>'approved' then raise exception 'permission_denied';end if;
   if not exists(select 1 from public.marketing_approvals where workspace_id=w and plan_id=plan.id and phase='publish' and target=p_payload->>'channel_id' and checksum=private.plan_checksum(plan) and expires_at>greatest(now(),(p_payload->>'run_at')::timestamptz)) then raise exception 'permission_denied';end if;
   if (p_payload->>'run_at')::timestamptz<now()-interval '1 minute' or (p_payload->>'run_at')::timestamptz>now()+interval '7 days' then raise exception 'invalid_changes';end if;
   result=private.marketing_enqueue(w,a,'marketing.publish',jsonb_build_object('plan_id',plan.id,'channel_id',p_payload->>'channel_id','checksum',private.plan_checksum(plan)),p_key,0,(p_payload->>'run_at')::timestamptz);
   update public.marketing_plans set status='scheduled',updated_at=now() where id=plan.id;
  elsif p_action='plan.metrics' then
   if plan.status<>'published' or plan.remote_id is null then raise exception 'invalid_changes';end if;
   result=private.marketing_enqueue(w,a,'marketing.metrics',jsonb_build_object('plan_id',plan.id,'channel_id',p_payload->>'channel_id'),p_key);
  elsif p_action in ('plan.research','plan.write','plan.check','plan.media') then
   if plan.actor_id<>a then raise exception 'permission_denied';end if;
   if not private.connection_allowed(w,a,'user',plan.provider_connection_id) then raise exception 'permission_denied';end if;
   if plan.status in ('scheduled','published','writing') then raise exception 'invalid_changes';end if;
   if exists(select 1 from public.jobs where workspace_id=w and input->>'plan_id'=plan.id::text and status in ('queued','running','retry_scheduled','reconciliation_required')) then raise exception 'invalid_changes';end if;
   if p_action='plan.write' and (plan.status<>'topic_approved' or not exists(select 1 from public.marketing_approvals where workspace_id=w and plan_id=plan.id and phase='topic' and plan_version=plan.version and expires_at>now())) then raise exception 'permission_denied';end if;
   if p_action in ('plan.check','plan.media') and plan.content_item_id is null then raise exception 'invalid_changes';end if;
   if p_action='plan.media' and not exists(select 1 from public.media_assets where workspace_id=w and id=(p_payload->>'reference_id')::uuid and kind='upload' and approved) then raise exception 'invalid_evidence';end if;
   if p_action='plan.media' and length(coalesce(p_payload->>'prompt','')) not between 1 and 4000 then raise exception 'invalid_changes';end if;
   if p_action='plan.media' and p_payload->>'kind'='video' and not exists(select 1 from public.channel_connections where workspace_id=w and id=(p_payload->>'channel_id')::uuid and owner_user_id=a and kind='replicate' and status='VERIFIED') then raise exception 'connection_unverified';end if;
   select to_jsonb(b) into brand from public.brand_profiles b where b.workspace_id=w and b.id=plan.brand_profile_id;
   if octet_length(brand::text)>20000 then raise exception 'invalid_changes';end if;
   select jsonb_build_object('brand',brand,'sources',jsonb_agg(jsonb_build_object('id',id,'text',left(text,1500),'source_url',source_url)),'goal',plan.goal,'topic',plan.topic,'body',(select vv.body from public.content_items ci join public.content_versions vv on vv.workspace_id=ci.workspace_id and vv.content_item_id=ci.id and vv.version=ci.current_version where ci.workspace_id=w and ci.id=plan.content_item_id)) into snapshot from public.source_items where workspace_id=w and id=any(plan.source_ids);
   units=case when p_action='plan.media' then 50000 else greatest(40000,octet_length(snapshot::text)+20000) end;
   p=p_payload||jsonb_build_object('plan_id',plan.id,'plan_version',plan.version,'provider_connection_id',case when p_action='plan.media' and p_payload->>'kind'='video' then null else plan.provider_connection_id end,'task',p_action,'_snapshot',snapshot);
   result=private.marketing_enqueue(w,a,'marketing.plan',p,p_key,units);
   if p_action='plan.write' then update public.marketing_plans set status='writing',updated_at=now() where id=plan.id;end if;
  else raise exception 'invalid_changes';end if;
  if result is null then result=to_jsonb(plan);end if;
 end if;
 if result is null then raise exception 'not_found';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,a,'user',p_action,coalesce(plan.id,(result->>'id')::uuid));
 update public.idempotency_records set response=result where id=prior.id;
 return result;end $$;
revoke all on function public.marketing_mutate(uuid,text,jsonb,text,uuid) from public,anon;
grant execute on function public.marketing_mutate(uuid,text,jsonb,text,uuid) to authenticated,service_role;
