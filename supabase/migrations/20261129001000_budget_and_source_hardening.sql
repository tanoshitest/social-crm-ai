-- Additive fix after the original migrations were applied; never edit applied history.
create or replace function private.reserve_budget(w uuid,actor uuid,units bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare lim bigint;used bigint;reservation uuid;
begin
 if units<=0 then raise exception 'invalid_budget'; end if;
 select monthly_budget_units into lim from public.workspaces where id=w and status='active' for update;
 if lim is null then raise exception 'workspace_unavailable'; end if;
 select coalesce(sum(case when r.state='settled' then r.actual_units else r.units end),0) into used
 from public.budget_reservations r where r.workspace_id=w and r.state in ('reserved','settled','reconciliation_required') and r.created_at>=date_trunc('month',now());
 if used+units>lim then raise exception 'budget_exceeded'; end if;
 insert into public.budget_reservations(workspace_id,actor_id,units) values(w,actor,units) returning id into reservation;
 return reservation;
end $$;
revoke all on function private.reserve_budget(uuid,uuid,bigint) from public,anon,authenticated;
alter table public.source_items add constraint source_http_url check(source_url is null or source_url ~* '^https?://');
