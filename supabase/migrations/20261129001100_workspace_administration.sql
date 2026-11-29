-- P02 provisioning. Human RPCs recheck platform role + AAL2 in PostgreSQL.
create table public.admin_invitations (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),
 email text not null check(length(email) between 3 and 254),role text not null check(role in ('owner','admin','operator','viewer')),
 delivery text not null check(delivery in ('manual','email')),status text not null default 'pending' check(status in ('pending','ready','sent','failed')),
 created_by uuid not null references auth.users(id),target_user_id uuid references auth.users(id),request_key text not null check(length(request_key) between 8 and 200),error_code text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,created_by,request_key)
);
alter table public.admin_invitations enable row level security;
revoke all on public.admin_invitations from anon,authenticated;
grant all on public.admin_invitations to service_role;

create function public.admin_create_workspace(p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;w uuid;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 result=public.admin_action('workspace.create',p_payload);w=(result->>'id')::uuid;
 if coalesce((p_payload->>'self_member')::boolean,false) then
  insert into public.memberships(workspace_id,user_id,role) values(w,auth.uid(),'owner');
  insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,auth.uid(),'user','admin.membership.assign_self',auth.uid());
 end if;
 return result||jsonb_build_object('self_member',coalesce((p_payload->>'self_member')::boolean,false));
end $$;

create function public.admin_workspace_detail(p_workspace uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare ws public.workspaces;members jsonb;events jsonb;invites jsonb;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 select * into ws from public.workspaces where id=p_workspace;
 if ws.id is null then raise exception 'not_found';end if;
 select coalesce(jsonb_agg(x order by x.created_at),'[]'::jsonb) into members from (
  select m.id,m.user_id,m.role,m.status,m.created_at,u.email from public.memberships m join auth.users u on u.id=m.user_id where m.workspace_id=p_workspace limit 200
 ) x;
 select coalesce(jsonb_agg(x),'[]'::jsonb) into events from (
  select id,actor_id,action,object_id,outcome,created_at from public.audit_events where workspace_id=p_workspace order by created_at desc limit 50
 ) x;
 select coalesce(jsonb_agg(x),'[]'::jsonb) into invites from (
  select id,email,role,delivery,status,error_code,created_at from public.admin_invitations where workspace_id=p_workspace order by created_at desc limit 50
 ) x;
 return jsonb_build_object('workspace',to_jsonb(ws),'members',members,'audit',events,'invitations',invites);
end $$;

create function public.admin_set_membership(p_workspace uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare member public.memberships;target uuid;desired_role text;desired_status text;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 if not exists(select 1 from public.workspaces where id=p_workspace) then raise exception 'not_found';end if;
 if p_payload?'user_id' then target=(p_payload->>'user_id')::uuid;
 else select id into target from auth.users where lower(email)=lower(trim(p_payload->>'email'));end if;
 if target is null or not exists(select 1 from auth.users where id=target) then raise exception 'account_not_found';end if;
 select * into member from public.memberships where workspace_id=p_workspace and user_id=target for update;
 desired_role=coalesce(p_payload->>'role',member.role);desired_status=coalesce(p_payload->>'status',member.status,'active');
 if desired_role is null then raise exception 'role_required';end if;
 if member.id is null and not exists(select 1 from public.workspaces where id=p_workspace and status='active') then raise exception 'workspace_unavailable';end if;
 insert into public.memberships(workspace_id,user_id,role,status) values(p_workspace,target,desired_role,desired_status)
 on conflict(workspace_id,user_id) do update set role=excluded.role,status=excluded.status,updated_at=now() returning * into member;
 update public.admin_invitations set status='ready',target_user_id=target,error_code=null,updated_at=now()
 where workspace_id=p_workspace and email=(select lower(email) from auth.users where id=target) and status in ('pending','failed');
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user','admin.membership.update',target);
 return to_jsonb(member);
end $$;

create function public.admin_workspace_limits(p_workspace uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.workspaces;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 update public.workspaces set status=coalesce(p_payload->>'status',status),monthly_budget_units=coalesce((p_payload->>'monthly_budget_units')::bigint,monthly_budget_units),
 max_concurrent_jobs=coalesce((p_payload->>'max_concurrent_jobs')::int,max_concurrent_jobs),updated_at=now()
 where id=p_workspace returning * into result;
 if result.id is null then raise exception 'not_found';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user','admin.workspace.update',p_workspace);
 return to_jsonb(result);
end $$;

create function public.admin_invitation_begin(p_workspace uuid,p_payload jsonb,p_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare invitation public.admin_invitations;target uuid;normalized_email text:=lower(trim(p_payload->>'email'));
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 if not exists(select 1 from public.workspaces where id=p_workspace and status='active') then raise exception 'workspace_unavailable';end if;
 if normalized_email is null or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_email';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||':'||normalized_email,0));
 select * into invitation from public.admin_invitations where workspace_id=p_workspace and created_by=auth.uid() and request_key=p_key for update;
 if invitation.id is not null then
  if invitation.email<>normalized_email or invitation.role<>p_payload->>'role' or invitation.delivery<>p_payload->>'delivery' then raise exception 'idempotency_conflict';end if;
  return jsonb_build_object('id',invitation.id,'status',invitation.status,'created',false,'target_user_id',invitation.target_user_id);
 end if;
 if exists(select 1 from public.admin_invitations where workspace_id=p_workspace and email=normalized_email and status='pending' and created_at>now()-interval '10 minutes') then raise exception 'invitation_pending';end if;
 select id into target from auth.users where lower(email)=normalized_email;
 if exists(select 1 from public.memberships where workspace_id=p_workspace and user_id=target) then raise exception 'membership_exists';end if;
 insert into public.admin_invitations(workspace_id,email,role,delivery,created_by,request_key,target_user_id) values(p_workspace,normalized_email,p_payload->>'role',p_payload->>'delivery',auth.uid(),p_key,target) returning * into invitation;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id,outcome) values(p_workspace,auth.uid(),'user','admin.invitation.begin',invitation.id,'pending');
 return jsonb_build_object('id',invitation.id,'status','pending','created',true,'target_user_id',target);
end $$;

create function public.admin_invitation_finish(p_id uuid,p_user_id uuid,p_status text) returns jsonb language plpgsql security definer set search_path='' as $$
declare invitation public.admin_invitations;member public.memberships;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 select * into invitation from public.admin_invitations where id=p_id and created_by=auth.uid() for update;
 if invitation.id is null then raise exception 'not_found';end if;
 if invitation.status in ('ready','sent') then return jsonb_build_object('id',invitation.id,'status',invitation.status);end if;
 if invitation.status<>'pending' or p_status not in ('ready','sent') then raise exception 'invalid_invitation_state';end if;
 if not exists(select 1 from public.workspaces where id=invitation.workspace_id and status='active') then raise exception 'workspace_unavailable';end if;
 if not exists(select 1 from auth.users where id=p_user_id and lower(email)=invitation.email) then raise exception 'permission_denied';end if;
 insert into public.memberships(workspace_id,user_id,role) values(invitation.workspace_id,p_user_id,invitation.role)
 on conflict(workspace_id,user_id) do nothing returning * into member;
 update public.admin_invitations set target_user_id=p_user_id,status=p_status,updated_at=now() where id=invitation.id;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id,outcome) values(invitation.workspace_id,auth.uid(),'user','admin.invitation.complete',p_user_id,p_status);
 return jsonb_build_object('id',invitation.id,'status',p_status,'user_id',p_user_id);
end $$;

create function public.admin_invitation_fail(p_id uuid,p_code text) returns void language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 if p_code not in ('auth_invite_failed','membership_reconciliation_required') then raise exception 'invalid_error_code';end if;
 update public.admin_invitations set status='failed',error_code=p_code,updated_at=now() where id=p_id and created_by=auth.uid() and status='pending' returning workspace_id into w;
 if w is not null then insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id,outcome) values(w,auth.uid(),'user','admin.invitation.failed',p_id,p_code);end if;
end $$;

create function public.admin_activation_audit(p_workspace uuid,p_user_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare target_email text;
begin
 if not private.is_platform_admin() then raise exception 'permission_denied';end if;
 select u.email into target_email from public.memberships m join auth.users u on u.id=m.user_id where m.workspace_id=p_workspace and m.user_id=p_user_id;
 if target_email is null then raise exception 'not_found';end if;
 if not exists(select 1 from public.workspaces where id=p_workspace and status='active') then raise exception 'workspace_unavailable';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,auth.uid(),'user','admin.activation.issue',p_user_id);
 return target_email;
end $$;

revoke all on function public.admin_create_workspace(jsonb),public.admin_workspace_detail(uuid),public.admin_set_membership(uuid,jsonb),public.admin_workspace_limits(uuid,jsonb),public.admin_invitation_begin(uuid,jsonb,text),public.admin_invitation_finish(uuid,uuid,text),public.admin_invitation_fail(uuid,text),public.admin_activation_audit(uuid,uuid) from public,anon;
grant execute on function public.admin_create_workspace(jsonb),public.admin_workspace_detail(uuid),public.admin_set_membership(uuid,jsonb),public.admin_workspace_limits(uuid,jsonb),public.admin_invitation_begin(uuid,jsonb,text),public.admin_invitation_finish(uuid,uuid,text),public.admin_invitation_fail(uuid,text),public.admin_activation_audit(uuid,uuid) to authenticated;
