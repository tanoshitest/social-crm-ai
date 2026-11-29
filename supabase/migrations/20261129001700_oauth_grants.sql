-- OAuth tokens remain in environment-specific KV. Domain access uses revocable BOT context.
create table private.oauth_requests (
 digest text primary key, request jsonb not null, client_name text not null, ip_digest text not null,
 expires_at timestamptz not null default now()+interval '10 minutes', consumed_at timestamptz,
 created_at timestamptz not null default now()
);
create index oauth_requests_rate on private.oauth_requests(ip_digest,created_at);
create table public.oauth_grants (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),
 user_id uuid not null references auth.users(id),client_id text not null,client_name text not null,
 resource text not null,scopes text[] not null,bot_account_id uuid not null,key_id uuid not null,
 status text not null default 'pending' check(status in ('pending','active','revoked')),
 expires_at timestamptz not null default now()+interval '7 days',revoked_at timestamptz,last_used_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(workspace_id,bot_account_id) references public.bot_accounts(workspace_id,id),
 foreign key(workspace_id,key_id) references public.api_keys(workspace_id,id)
);
alter table public.oauth_grants enable row level security;
revoke all on public.oauth_grants from public,anon,authenticated;
grant select on public.oauth_grants to authenticated;
grant all on public.oauth_grants to service_role;
create policy oauth_grants_owner on public.oauth_grants for select to authenticated
 using(user_id=auth.uid() and private.member_role(workspace_id) is not null);

create function public.oauth_consent(p_digest text,p_workspace uuid,p_scopes text[],p_approve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare req private.oauth_requests;a uuid:=auth.uid();r text;b uuid;k uuid;g public.oauth_grants;begin
 if auth.role()<>'authenticated' or a is null then raise exception 'unauthorized';end if;
 r=private.context(p_workspace,a,'user',null);
 if r not in ('owner','admin','operator') then raise exception 'permission_denied';end if;
 select * into req from private.oauth_requests where digest=p_digest and expires_at>now() and consumed_at is null for update;
 if req.digest is null then raise exception 'not_found';end if;
 update private.oauth_requests set consumed_at=now() where digest=req.digest;
 if not p_approve then return jsonb_build_object('denied',true);end if;
 if cardinality(p_scopes) not between 1 and 6 or not p_scopes<@array['cases:read','cases:write','signals:write','content:draft','jobs:create','jobs:read']::text[]
 or exists(select 1 from unnest(p_scopes) s where not req.request->'scope' ? s) then raise exception 'permission_denied';end if;
 insert into public.bot_accounts(workspace_id,name,created_by) values(p_workspace,left('OAuth: '||req.client_name,100),a) returning id into b;
 insert into public.api_keys(workspace_id,bot_account_id,created_by,prefix,digest,scopes,expires_at)
 values(p_workspace,b,a,'oauth',encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),p_scopes,now()+interval '7 days') returning id into k;
 insert into public.oauth_grants(workspace_id,user_id,client_id,client_name,resource,scopes,bot_account_id,key_id)
 values(p_workspace,a,req.request->>'clientId',req.client_name,req.request->>'resource',p_scopes,b,k) returning * into g;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(p_workspace,a,'user','oauth.consent',g.id);
 return jsonb_build_object('grant',to_jsonb(g),'request',req.request);
end $$;
revoke all on function public.oauth_consent(text,uuid,text[],boolean) from public,anon;
grant execute on function public.oauth_consent(text,uuid,text[],boolean) to authenticated;

create function public.oauth_revoke(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare g public.oauth_grants;begin
 select * into g from public.oauth_grants where id=p_id and user_id=auth.uid() for update;
 if g.id is null or private.member_role(g.workspace_id) is null then raise exception 'permission_denied';end if;
 update public.oauth_grants set status='revoked',revoked_at=coalesce(revoked_at,now()),updated_at=now() where id=g.id;
 update public.api_keys set revoked_at=coalesce(revoked_at,now()),updated_at=now() where workspace_id=g.workspace_id and id=g.key_id;
 update public.connection_grants set revoked_at=coalesce(revoked_at,now()),updated_at=now() where workspace_id=g.workspace_id and grantee_type='bot' and grantee_id=g.bot_account_id;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(g.workspace_id,auth.uid(),'user','oauth.revoke',g.id);
end $$;
revoke all on function public.oauth_revoke(uuid) from public,anon;
grant execute on function public.oauth_revoke(uuid) to authenticated;

create function public.trusted_oauth(p_action text,p_id text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare req private.oauth_requests;g public.oauth_grants;begin
 if auth.role()<>'service_role' then raise exception 'unauthorized';end if;
 if p_action='request.create' then
  if (select count(*) from private.oauth_requests where ip_digest=p_payload->>'ip_digest' and created_at>now()-interval '10 minutes')>=20 then raise exception 'rate_limited';end if;
  if octet_length((p_payload->'request')::text)>12000 then raise exception 'invalid_changes';end if;
  delete from private.oauth_requests where expires_at<now()-interval '1 day';
  insert into private.oauth_requests(digest,request,client_name,ip_digest) values(p_id,p_payload->'request',left(p_payload->>'client_name',200),p_payload->>'ip_digest');return '{}';
 elsif p_action='request.read' then
  select * into req from private.oauth_requests where digest=p_id and expires_at>now() and consumed_at is null;
  if req.digest is null then raise exception 'not_found';end if;
  return jsonb_build_object('client_name',req.client_name,'client_id',req.request->>'clientId','redirect_uri',req.request->>'redirectUri','resource',req.request->>'resource','scopes',req.request->'scope','expires_at',req.expires_at);
 elsif p_action='activate' then
  update public.oauth_grants set status='active',updated_at=now() where id=p_id::uuid and status='pending';return '{}';
 elsif p_action='access' then
  select * into g from public.oauth_grants where id=p_id::uuid and status='active' and revoked_at is null and expires_at>now() for update;
  if g.id is null or g.resource<>p_payload->>'resource' or g.client_id<>p_payload->>'client_id' or g.user_id::text<>p_payload->>'user_id' then raise exception 'unauthorized';end if;
  perform private.context(g.workspace_id,g.bot_account_id,'bot',g.key_id);
  update public.oauth_grants set last_used_at=now(),updated_at=now() where id=g.id;return to_jsonb(g);
 end if;
 raise exception 'invalid_changes';
end $$;
revoke all on function public.trusted_oauth(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.trusted_oauth(text,text,jsonb) to service_role;
