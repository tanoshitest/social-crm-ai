create table public.industry_packs (
 pack_key text not null,pack_version integer not null,definition jsonb not null,primary key(pack_key,pack_version)
);
insert into public.industry_packs values
 ('education',1,'{"fields":{"learning_goal":"string","budget":"number"},"stages":["Mới","Xác minh","Tư vấn","Học thử","Đăng ký","Đóng"],"outcomes":["enrolled","lost","postponed"]}'),
 ('recruitment',1,'{"fields":{"skills":"string","experience_years":"number"},"stages":["Tiềm năng","Xác minh","Ứng tuyển","Phỏng vấn","Đề nghị","Nhận việc"],"outcomes":["hired","rejected","withdrawn","vacancy_cancelled"]}'),
 ('sales',1,'{"fields":{"product":"string","budget":"number"},"stages":["Mới","Đủ điều kiện","Tư vấn","Báo giá","Đóng"],"outcomes":["won","lost","abandoned"]}');
alter table public.industry_packs enable row level security;
create policy read_packs on public.industry_packs for select to authenticated using(true);
revoke all on public.industry_packs from anon,authenticated;
grant select on public.industry_packs to authenticated;

create table public.organizations (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.contacts (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null check(length(name) between 1 and 200),
 email text,phone text,organization_id uuid,version int not null default 1,deleted_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,organization_id) references public.organizations(workspace_id,id)
);
create index contacts_email on public.contacts(workspace_id,lower(email)) where email is not null;
create table public.contact_methods (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),contact_id uuid not null,kind text not null,value text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,contact_id) references public.contacts(workspace_id,id)
);
create table public.pipelines (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,case_type text not null check(case_type in ('education','recruitment','sales')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,id,case_type)
);
create table public.stages (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),pipeline_id uuid not null,name text not null,position int not null,required_fields jsonb not null default '[]',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,pipeline_id,id),
 foreign key(workspace_id,pipeline_id) references public.pipelines(workspace_id,id)
);
create table public.crm_cases (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),title text not null check(length(title) between 1 and 300),contact_id uuid,pipeline_id uuid not null,stage_id uuid not null,
 case_type text not null check(case_type in ('education','recruitment','sales')),owner_id uuid,tags text[] not null default '{}',custom_fields jsonb not null default '{}',
 outcome text,reason text,closed_at timestamptz,version int not null default 1,deleted_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,id,contact_id),
 foreign key(workspace_id,contact_id) references public.contacts(workspace_id,id),
 foreign key(workspace_id,pipeline_id,case_type) references public.pipelines(workspace_id,id,case_type),
 foreign key(workspace_id,pipeline_id,stage_id) references public.stages(workspace_id,pipeline_id,id),
 foreign key(workspace_id,owner_id) references public.memberships(workspace_id,user_id)
);
create index cases_pagination on public.crm_cases(workspace_id,id) where deleted_at is null;
create index cases_pipeline on public.crm_cases(workspace_id,pipeline_id,stage_id);
create table public.activities (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,title text not null,due_at timestamptz not null,assigned_to uuid,completed_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id),foreign key(workspace_id,assigned_to) references public.memberships(workspace_id,user_id)
);
create index activities_due on public.activities(workspace_id,due_at) where completed_at is null;
create table public.notes (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,body text not null check(length(body) between 1 and 10000),created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id)
);
create table public.stage_history (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,from_stage_id uuid,to_stage_id uuid not null,actor_id uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),
 foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id)
);
create table public.source_items (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),connector_key text not null,external_namespace text not null,item_type text not null,external_id text not null,
 text text not null check(length(text) between 1 and 20000),source_url text,observed_at timestamptz not null,collected_at timestamptz not null default now(),declared_source text,verification_status text not null default 'declared' check(verification_status in ('manual','declared','verified')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,connector_key,external_namespace,item_type,external_id)
);
create table public.signals (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),source_item_id uuid not null,case_id uuid,status text not null default 'new',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,source_item_id),
 foreign key(workspace_id,source_item_id) references public.source_items(workspace_id,id),foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id)
);
create table public.files (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid,object_key text not null unique,name text not null,mime_type text not null,size bigint not null check(size>=0),created_by uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id)
);
create table public.vacancies (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),title text not null,requirements text,status text not null default 'open',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.applications (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,contact_id uuid not null,vacancy_id uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,case_id),
 foreign key(workspace_id,case_id,contact_id) references public.crm_cases(workspace_id,id,contact_id),foreign key(workspace_id,vacancy_id) references public.vacancies(workspace_id,id)
);
create table public.courses (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),name text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);
create table public.cohorts (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),course_id uuid not null,name text not null,starts_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,course_id,id),foreign key(workspace_id,course_id) references public.courses(workspace_id,id)
);
create table public.learners (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),guardian_contact_id uuid not null,name text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),foreign key(workspace_id,guardian_contact_id) references public.contacts(workspace_id,id)
);
create table public.enrollment_details (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,learner_id uuid not null,course_id uuid not null,cohort_id uuid,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,case_id),
 foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id),foreign key(workspace_id,learner_id) references public.learners(workspace_id,id),
 foreign key(workspace_id,course_id) references public.courses(workspace_id,id),foreign key(workspace_id,course_id,cohort_id) references public.cohorts(workspace_id,course_id,id)
);
create table public.opportunity_details (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),case_id uuid not null,product text,value numeric check(value>=0),currency text not null default 'VND',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id),unique(workspace_id,case_id),foreign key(workspace_id,case_id) references public.crm_cases(workspace_id,id)
);
create table public.saved_views (
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id),user_id uuid not null,name text not null,filters jsonb not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(workspace_id,id)
);

do $$ declare t text; begin
 foreach t in array array['organizations','contacts','contact_methods','pipelines','stages','crm_cases','activities','notes','stage_history','source_items','signals','files','vacancies','applications','courses','cohorts','learners','enrollment_details','opportunity_details','saved_views'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(private.member_role(workspace_id) is not null)',t);
 end loop;
end $$;
-- Only safe tables permit direct human writes. Sensitive state is changed through checked RPCs.
do $$ declare t text; begin
 foreach t in array array['organizations','contacts','contact_methods','vacancies','courses','cohorts','learners'] loop
  execute format('grant insert,update on public.%I to authenticated',t);
  execute format('create policy tenant_write on public.%I for all to authenticated using(private.member_role(workspace_id) in (''owner'',''admin'',''operator'')) with check(private.member_role(workspace_id) in (''owner'',''admin'',''operator''))',t);
 end loop;
end $$;
create policy own_saved_view on public.saved_views for insert to authenticated with check(user_id=auth.uid() and private.member_role(workspace_id) is not null);
grant insert on public.saved_views to authenticated;

create function private.validate_case() returns trigger language plpgsql set search_path='' as $$
declare pack jsonb; k text; v jsonb; required text; pos int;
begin
 select definition into pack from public.industry_packs where pack_key=new.case_type and pack_version=1;
 if pack is null then raise exception 'invalid_pack'; end if;
 for k,v in select * from jsonb_each(new.custom_fields) loop
  if not (pack->'fields' ? k) or (v<>'null'::jsonb and jsonb_typeof(v)<>pack->'fields'->>k) then raise exception 'invalid_custom_field'; end if;
 end loop;
 if new.outcome is not null and not (pack->'outcomes' ? new.outcome) then raise exception 'invalid_outcome'; end if;
 select position into pos from public.stages where workspace_id=new.workspace_id and id=new.stage_id;
 if new.case_type='recruitment' and pos>=2 and not exists(select 1 from public.applications where workspace_id=new.workspace_id and case_id=new.id) then raise exception 'application_required'; end if;
 if new.case_type='education' and pos>=4 and not exists(select 1 from public.enrollment_details where workspace_id=new.workspace_id and case_id=new.id) then raise exception 'enrollment_required'; end if;
 for required in select jsonb_array_elements_text(required_fields) from public.stages where workspace_id=new.workspace_id and id=new.stage_id loop
  if not (new.custom_fields ? required) or new.custom_fields->required='null'::jsonb or new.custom_fields->>required='' then raise exception 'required_field_missing'; end if;
 end loop;
 new.closed_at=case when new.outcome is not null then coalesce(new.closed_at,now()) else null end;
 new.updated_at=now();
 if TG_OP='UPDATE' then new.version=old.version+1; end if;
 return new;
end $$;
create trigger validate_case before insert or update on public.crm_cases for each row execute function private.validate_case();
