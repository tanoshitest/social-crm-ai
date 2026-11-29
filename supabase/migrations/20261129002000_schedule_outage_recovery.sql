-- Runtime outages defer schedules; permission/configuration failures still require owner intervention.
create function private.marketing_schedule_outage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.enabled and not new.enabled and new.error_code='schedule_blocked' and new.error_code is distinct from old.error_code and not public.job_runtime_available() then
  new.enabled=true;new.error_code='runtime_unavailable';
 end if;
 return new;
end $$;
revoke all on function private.marketing_schedule_outage() from public,anon,authenticated;
create trigger marketing_schedule_outage before update of enabled on public.marketing_schedules
for each row execute function private.marketing_schedule_outage();
