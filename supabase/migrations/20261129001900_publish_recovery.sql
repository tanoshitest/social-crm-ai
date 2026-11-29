-- Recover an editable plan after a safely stopped publication; never retry an unknown external action.
create function private.marketing_job_transition() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.type like 'marketing.%' and new.status='failed' and new.external_id is not null
 and coalesce(new.error_code,'')<>'human_reconciled' then
  new.status='reconciliation_required';new.finished_at=null;
  update public.budget_reservations set state='reconciliation_required',updated_at=now()
   where id=new.reservation_id and workspace_id=new.workspace_id and state='reserved';
 end if;
 if new.type='marketing.publish' and new.status in ('failed','cancelled') and old.status is distinct from new.status then
  update public.marketing_plans set status='review',quality=null,version=version+1,updated_at=now()
   where workspace_id=new.workspace_id and id=(new.input->>'plan_id')::uuid and status='scheduled';
 end if;
 return new;
end $$;
revoke all on function private.marketing_job_transition() from public,anon,authenticated;
create trigger marketing_job_transition before update of status on public.jobs
for each row execute function private.marketing_job_transition();
