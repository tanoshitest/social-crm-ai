-- Fail closed until the P05 runtime has passed its live delivery/recovery gates.
alter table public.workspaces add column jobs_enabled boolean not null default false;
create function private.guard_job_runtime() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from public.workspaces where id=new.workspace_id and status='active' and jobs_enabled=true) then raise exception 'capability_unavailable';end if;
 return new;
end $$;
create trigger guard_job_runtime before insert on public.jobs for each row execute function private.guard_job_runtime();
revoke all on function private.guard_job_runtime() from public,anon,authenticated;
-- Personal saved searches are visible only to their creator.
drop policy tenant_read on public.saved_views;
create policy own_saved_view_read on public.saved_views for select to authenticated using(user_id=auth.uid() and private.member_role(workspace_id) is not null);
-- Direct RPC callers cannot forge the content digest or the idempotency payload hash:
-- both are computed by PostgreSQL in crm_mutate rather than trusted from arguments.
