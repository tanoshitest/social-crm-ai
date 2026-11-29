-- P03 human CRM workbench. Existing sensitive case writes remain in crm_mutate.
create function public.workspace_team(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if private.member_role(p_workspace) is null then raise exception 'permission_denied';end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'email',u.email,'role',m.role) order by u.email),'[]'::jsonb)
 into result from public.memberships m join auth.users u on u.id=m.user_id where m.workspace_id=p_workspace and m.status='active';
 return result;
end $$;
revoke all on function public.workspace_team(uuid) from public,anon;
grant execute on function public.workspace_team(uuid) to authenticated;

create function private.validate_assignee() returns trigger language plpgsql set search_path='' as $$
declare target uuid;
begin
 if TG_TABLE_NAME='crm_cases' then
  if TG_OP='UPDATE' and new.owner_id is not distinct from old.owner_id then return new;end if;
  target=new.owner_id;
 else
  if TG_OP='UPDATE' and new.assigned_to is not distinct from old.assigned_to then return new;end if;
  target=new.assigned_to;
 end if;
 if target is not null and not exists(select 1 from public.memberships where workspace_id=new.workspace_id and user_id=target and status='active') then raise exception 'invalid_assignee';end if;
 return new;
end $$;
create trigger validate_case_assignee before insert or update on public.crm_cases for each row execute function private.validate_assignee();
create trigger validate_activity_assignee before insert or update on public.activities for each row execute function private.validate_assignee();

create function private.contact_version() returns trigger language plpgsql set search_path='' as $$
begin
 if new.workspace_id<>old.workspace_id or new.id<>old.id then raise exception 'permission_denied';end if;
 new.version=old.version+1;new.updated_at=now();return new;
end $$;
create trigger contact_version before update on public.contacts for each row execute function private.contact_version();
create function private.guard_case_guardian() returns trigger language plpgsql set search_path='' as $$
begin
 if new.contact_id is distinct from old.contact_id and exists(select 1 from public.enrollment_details e join public.learners l on l.workspace_id=e.workspace_id and l.id=e.learner_id where e.workspace_id=new.workspace_id and e.case_id=new.id and l.guardian_contact_id is distinct from new.contact_id) then raise exception 'invalid_guardian';end if;
 return new;
end $$;
create trigger guard_case_guardian before update on public.crm_cases for each row execute function private.guard_case_guardian();
revoke all on function private.contact_version(),private.validate_assignee(),private.guard_case_guardian() from public,anon,authenticated;

-- Personal view definitions are private to the creator even inside a workspace.
-- own_saved_view_read was added in migration 009.
create policy own_saved_view_delete on public.saved_views for delete to authenticated using(user_id=auth.uid() and private.member_role(workspace_id) is not null);
grant delete on public.saved_views to authenticated;
alter table public.saved_views add constraint saved_view_name_length check(length(name) between 1 and 100);

create function public.complete_activity(p_workspace uuid,p_id uuid,p_completed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.activities;
begin
 if private.member_role(p_workspace) not in ('owner','admin','operator') or private.member_role(p_workspace) is null then raise exception 'permission_denied';end if;
 if p_completed is null then raise exception 'invalid_completion';end if;
 select * into result from public.activities where workspace_id=p_workspace and id=p_id for update;
 if result.id is null then raise exception 'not_found';end if;
 if (result.completed_at is not null)=p_completed then return to_jsonb(result);end if;
 update public.activities set completed_at=case when p_completed then now() else null end,updated_at=now() where id=p_id and workspace_id=p_workspace returning * into result;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user',case when p_completed then 'activity.complete' else 'activity.reopen' end,p_id);
 return to_jsonb(result);
end $$;
revoke all on function public.complete_activity(uuid,uuid,boolean) from public,anon;
grant execute on function public.complete_activity(uuid,uuid,boolean) to authenticated;

create function public.bulk_update_cases(p_workspace uuid,p_records jsonb,p_changes jsonb,p_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.idempotency_records;entry jsonb;result jsonb:='[]';changed jsonb;payload_hash text;
begin
 perform private.check_scope(p_workspace,auth.uid(),'user',null,'cases:write');
 if length(p_key) not between 8 and 200 or p_key is null then raise exception 'invalid_idempotency';end if;
 if p_records is null or jsonb_typeof(p_records)<>'array' then raise exception 'invalid_batch';end if;
 if jsonb_array_length(p_records) not between 1 and 50 then raise exception 'invalid_batch';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'object' then raise exception 'invalid_changes';end if;
 if p_changes='{}' or exists(select 1 from jsonb_object_keys(p_changes) x where x not in ('stage_id','owner_id','tags')) then raise exception 'invalid_changes';end if;
 if (select count(distinct x->>'id') from jsonb_array_elements(p_records) x)<>jsonb_array_length(p_records) then raise exception 'invalid_batch';end if;
 payload_hash=encode(sha256(convert_to(jsonb_build_object('records',p_records,'changes',p_changes)::text,'UTF8')),'hex');
 insert into public.idempotency_records(workspace_id,actor_id,action,key,request_hash) values(p_workspace,auth.uid(),'case.bulk',p_key,payload_hash) on conflict do nothing;
 select * into prior from public.idempotency_records where workspace_id=p_workspace and actor_id=auth.uid() and action='case.bulk' and key=p_key for update;
 if prior.request_hash<>payload_hash then raise exception 'idempotency_conflict';end if;
 if prior.response is not null then return prior.response;end if;
 -- Stable lock ordering avoids deadlocks between overlapping selections.
 for entry in select x from jsonb_array_elements(p_records) x order by x->>'id' loop
  if not (entry?'id' and entry?'version') then raise exception 'invalid_batch';end if;
  changed=public.crm_mutate(p_workspace,auth.uid(),'user',null,'case.patch',p_changes||jsonb_build_object('id',entry->'id','version',entry->'version'),md5(p_key||':'||(entry->>'id')),repeat('a',64));
  result=result||jsonb_build_array(changed);
 end loop;
 result=jsonb_build_object('data',result);
 update public.idempotency_records set response=result where id=prior.id;
 return result;
end $$;
revoke all on function public.bulk_update_cases(uuid,jsonb,jsonb,text) from public,anon;
grant execute on function public.bulk_update_cases(uuid,jsonb,jsonb,text) to authenticated;

-- Keep one mutation implementation and add validation at the public RPC boundary.
-- The original implementation becomes unreachable to user/service API callers.
alter function public.crm_mutate(uuid,uuid,text,uuid,text,jsonb,text,text) rename to crm_mutate_core;
alter function public.crm_mutate_core(uuid,uuid,text,uuid,text,jsonb,text,text) set schema private;
revoke all on function private.crm_mutate_core(uuid,uuid,text,uuid,text,jsonb,text,text) from public,anon,authenticated,service_role;
create function public.crm_mutate(p_workspace uuid,p_actor uuid,p_actor_type text,p_key_id uuid,p_action text,p_payload jsonb,p_idempotency_key text,p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_action in ('case.patch','draft.edit','draft.review','draft.approve') then
  if jsonb_typeof(p_payload->'version') is distinct from 'number' or coalesce(p_payload->>'version','') !~ '^[1-9][0-9]*$' then raise exception 'version_required';end if;
 end if;
 if p_action='case.patch' and p_payload?'case_type' then
  perform private.check_scope(p_workspace,p_actor,p_actor_type,p_key_id,'cases:write');
  if not exists(select 1 from public.crm_cases where workspace_id=p_workspace and id=(p_payload->>'id')::uuid and case_type=p_payload->>'case_type') then raise exception 'invalid_pack';end if;
 end if;
 return private.crm_mutate_core(p_workspace,p_actor,p_actor_type,p_key_id,p_action,p_payload,p_idempotency_key,p_hash);
end $$;
revoke all on function public.crm_mutate(uuid,uuid,text,uuid,text,jsonb,text,text) from public,anon;
grant execute on function public.crm_mutate(uuid,uuid,text,uuid,text,jsonb,text,text) to authenticated,service_role;

-- Ordered keyset pagination applies search/filter/sort to the entire tenant dataset.
create index cases_title_page on public.crm_cases(workspace_id,title,id) where deleted_at is null;
create index cases_updated_page on public.crm_cases(workspace_id,updated_at desc,id) where deleted_at is null;
create function public.list_crm_cases(p_workspace uuid,p_filters jsonb,p_limit int,p_sort text,p_after jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare rows jsonb;last_row jsonb;next_page jsonb;
begin
 if private.member_role(p_workspace) is null then raise exception 'permission_denied';end if;
 if p_sort not in ('id','title','updated_at') or p_sort is null or p_limit not between 1 and 100 or p_limit is null then raise exception 'invalid_pagination';end if;
 if p_after is not null and (p_after->>'sort' is distinct from p_sort or p_after->>'id' is null) then raise exception 'invalid_pagination';end if;
 select coalesce(jsonb_agg(x.row),'[]'::jsonb) into rows from (
  select to_jsonb(c) as row from public.crm_cases c where c.workspace_id=p_workspace and c.deleted_at is null
  and (coalesce(p_filters->>'q','')='' or c.title ilike '%'||replace(replace(replace(p_filters->>'q',E'\\',E'\\\\'),'%',E'\\%'),'_',E'\\_')||'%')
  and (coalesce(p_filters->>'stage','')='' or c.stage_id=(p_filters->>'stage')::uuid)
  and (coalesce(p_filters->>'owner','')='' or case when p_filters->>'owner'='unassigned' then c.owner_id is null else c.owner_id=(p_filters->>'owner')::uuid end)
  and (coalesce(p_filters->>'tag','')='' or c.tags @> array[p_filters->>'tag'])
  and (coalesce(p_filters->>'outcome','')='' or case when p_filters->>'outcome'='open' then c.outcome is null else c.outcome=p_filters->>'outcome' end)
  and (p_after is null or case p_sort
   when 'id' then c.id>(p_after->>'id')::uuid
   when 'title' then c.title>p_after->>'value' or (c.title=p_after->>'value' and c.id>(p_after->>'id')::uuid)
   else c.updated_at<(p_after->>'value')::timestamptz or (c.updated_at=(p_after->>'value')::timestamptz and c.id>(p_after->>'id')::uuid) end)
  order by case when p_sort='title' then c.title end asc,case when p_sort='updated_at' then c.updated_at end desc,c.id asc limit p_limit+1
 ) x;
 if jsonb_array_length(rows)>p_limit then
  last_row=rows->(p_limit-1);next_page=jsonb_build_object('sort',p_sort,'id',last_row->>'id','value',case p_sort when 'title' then last_row->>'title' when 'updated_at' then last_row->>'updated_at' else last_row->>'id' end);
  rows=rows-(jsonb_array_length(rows)-1);
 end if;
 return jsonb_build_object('data',rows,'next_cursor',next_page);
end $$;
revoke all on function public.list_crm_cases(uuid,jsonb,int,text,jsonb) from public,anon;
grant execute on function public.list_crm_cases(uuid,jsonb,int,text,jsonb) to authenticated;
create function public.audit_contact_export(p_workspace uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(private.member_role(p_workspace),'') not in ('owner','admin') then raise exception 'permission_denied';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user','contacts.export',p_workspace);
end $$;
revoke all on function public.audit_contact_export(uuid) from public,anon;
grant execute on function public.audit_contact_export(uuid) to authenticated;
