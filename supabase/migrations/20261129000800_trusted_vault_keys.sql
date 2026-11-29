create function public.trusted_integration(p_workspace uuid,p_actor uuid,p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid:=p_workspace;a uuid:=p_actor;r text;c public.provider_connections;cid uuid;bid uuid;reservation uuid;response jsonb;
begin
 if auth.role()<>'service_role' then raise exception 'unauthorized';end if;
 r=private.context(w,a,'user',null);
 if r='viewer' then raise exception 'permission_denied';end if;
 cid=(p_payload->>'connection_id')::uuid;
 if p_action='provider.create' then
  insert into public.provider_connections(id,workspace_id,owner_user_id,label,provider,model,masked_key) values(cid,w,a,p_payload->>'label','openai',p_payload->>'model',p_payload->>'masked_key') returning * into c;
  insert into private.credentials(connection_id,workspace_id,ciphertext,nonce,key_version) values(cid,w,p_payload->>'ciphertext',p_payload->>'nonce',p_payload->>'key_version');response=to_jsonb(c);
 elsif p_action in ('provider.disable','provider.test','provider.settle') then
  select * into c from public.provider_connections where workspace_id=w and id=cid and owner_user_id=a for update;
  if c.id is null then raise exception 'permission_denied';end if;
  if p_action='provider.disable' then
   update public.provider_connections set status='DISABLED',updated_at=now() where workspace_id=w and id=cid;
   update public.connection_grants set revoked_at=now() where workspace_id=w and connection_id=cid and revoked_at is null;response=jsonb_build_object('status','DISABLED');
  elsif p_action='provider.test' then
   if c.status='DISABLED' then raise exception 'permission_denied';end if;
   reservation=private.reserve_budget(w,a,8000);
   select to_jsonb(cr)||jsonb_build_object('reservation_id',reservation,'model',c.model) into response from private.credentials cr where workspace_id=w and connection_id=cid;
  else
   reservation=(p_payload->>'reservation_id')::uuid;
   if not exists(select 1 from public.budget_reservations where workspace_id=w and id=reservation and actor_id=a and job_id is null and state='reserved') then raise exception 'permission_denied';end if;
   if p_payload->>'outcome'='success' then
    update public.provider_connections set status='VERIFIED',last_tested_at=now(),updated_at=now() where workspace_id=w and id=cid;
    update public.budget_reservations set state='settled',actual_units=coalesce((p_payload->>'input_tokens')::bigint,8000)+coalesce((p_payload->>'output_tokens')::bigint,0),updated_at=now() where workspace_id=w and id=reservation;
    insert into public.usage_events(workspace_id,actor_id,connection_id,reservation_id,input_tokens,output_tokens,model,estimated) values(w,a,cid,reservation,(p_payload->>'input_tokens')::int,(p_payload->>'output_tokens')::int,c.model,p_payload->>'input_tokens' is null);
   else
    update public.provider_connections set status='ERROR',last_tested_at=now(),updated_at=now() where workspace_id=w and id=cid;
    update public.budget_reservations set state=case when p_payload->>'outcome'='unknown' then 'reconciliation_required' else 'released' end,updated_at=now() where workspace_id=w and id=reservation;
   end if;response=jsonb_build_object('status',case when p_payload->>'outcome'='success' then 'VERIFIED' else 'ERROR' end);
  end if;
 elsif p_action='key.create' then
  if r not in ('owner','admin') then raise exception 'permission_denied';end if;
  if exists(select 1 from jsonb_array_elements_text(p_payload->'scopes') s where s in ('content:approve','settings:write')) then raise exception 'permission_denied';end if;
  if (p_payload->>'expires_at')::timestamptz<=now() or (p_payload->>'expires_at')::timestamptz>now()+interval '366 days' then raise exception 'invalid_expiry';end if;
  insert into public.bot_accounts(workspace_id,name,created_by) values(w,p_payload->>'name',a) returning id into bid;
  insert into public.api_keys(workspace_id,bot_account_id,prefix,digest,scopes,expires_at,created_by) values(w,bid,p_payload->>'prefix',p_payload->>'digest',array(select jsonb_array_elements_text(p_payload->'scopes')),(p_payload->>'expires_at')::timestamptz,a) returning jsonb_build_object('id',id,'prefix',prefix,'bot_account_id',bid) into response;
 elsif p_action='key.revoke' then
  if r not in ('owner','admin') then raise exception 'permission_denied';end if;
  update public.api_keys set revoked_at=now(),updated_at=now() where workspace_id=w and id=(p_payload->>'id')::uuid returning jsonb_build_object('id',id,'revoked',true) into response;
  if response is null then raise exception 'not_found';end if;
 else raise exception 'capability_unavailable';end if;
 insert into public.audit_events(workspace_id,actor_id,actor_type,action,object_id) values(w,a,'user',p_action,cid);
 return response;
end $$;
revoke all on function public.trusted_integration(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.trusted_integration(uuid,uuid,text,jsonb) to service_role;
