import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
let db: PGlite;
const a = '10000000-0000-4000-8000-000000000001',
  b = '10000000-0000-4000-8000-000000000002',
  admin = '10000000-0000-4000-8000-000000000003';
const wa = '20000000-0000-4000-8000-000000000001',
  wb = '20000000-0000-4000-8000-000000000002';
async function identity(user: string, aal = 'aal1') {
  await db.exec(
    `reset role;select set_config('request.jwt.claims','${JSON.stringify({ sub: user, role: 'authenticated', aal })}',false);set role authenticated;`,
  );
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);grant usage on schema auth to authenticated,service_role;create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;create function auth.role() returns text language sql stable as $$select auth.jwt()->>'role'$$;`,
  );
  for (const file of (await readdir('supabase/migrations')).sort())
    await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  await db.exec(
    `insert into auth.users(id,email) values('${a}','a@example.test'),('${b}','b@example.test'),('${admin}','admin@example.test');insert into public.workspaces(id,name,pack_key) values('${wa}','A','sales'),('${wb}','B','recruitment');insert into public.memberships(workspace_id,user_id,role) values('${wa}','${a}','operator'),('${wb}','${b}','owner');insert into public.platform_admins values('${admin}',now());insert into public.contacts(workspace_id,name) values('${wa}','Contact A'),('${wb}','Contact B');`,
  );
}, 60000);
afterAll(async () => {
  await db.close();
});
describe('PostgreSQL migrations + RLS (local PGlite; not live Supabase)', () => {
  it('new provisioning RPCs require platform role and current AAL2', async () => {
    await identity(a, 'aal2');
    for (const sql of [
      "select admin_create_workspace('{}')",
      "select admin_workspace_detail('" + wa + "')",
      "select admin_set_membership('" + wa + "','{}')",
      "select admin_workspace_limits('" + wa + "','{}')",
      "select admin_invitation_begin('" + wa + "','{}','test-key-1')",
    ]) {
      await expect(db.exec(sql)).rejects.toThrow('permission_denied');
    }
    await identity(admin, 'aal1');
    await expect(db.exec("select admin_workspace_detail('" + wa + "')")).rejects.toThrow(
      'permission_denied',
    );
  });
  it('isolates direct Data API-equivalent reads', async () => {
    await identity(a);
    const result = await db.query('select name from public.contacts');
    expect(result.rows).toEqual([{ name: 'Contact A' }]);
  });
  it('rejects direct self elevation, approval, budget and job writes', async () => {
    await identity(a);
    for (const sql of [
      `update public.memberships set role='owner'`,
      `insert into public.platform_admins(user_id) values('${a}')`,
      `update public.jobs set status='succeeded'`,
      `update public.budget_reservations set units=0`,
      `update public.content_items set status='approved'`,
    ])
      await expect(db.exec(sql)).rejects.toThrow(/permission denied/);
  });
  it('rejects actor spoofing and cross tenant RPC', async () => {
    await identity(a);
    await expect(
      db.query(
        "select crm_mutate($1,$2,'user',null,'case.create','{}','test-key-1',repeat('a',64))",
        [wb, a],
      ),
    ).rejects.toThrow('permission_denied');
    await expect(
      db.query(
        "select crm_mutate($1,$2,'user',null,'case.create','{}','test-key-1',repeat('a',64))",
        [wa, b],
      ),
    ).rejects.toThrow('unauthorized');
  });
  it('enforces composite tenant foreign keys', async () => {
    await db.exec('reset role');
    const contact = await db.query<{ id: string }>(
      'select id from public.contacts where workspace_id=$1',
      [wb],
    );
    await identity(a);
    await expect(
      db.query(
        "insert into public.contact_methods(workspace_id,contact_id,kind,value) values($1,$2,'email','x')",
        [wa, contact.rows[0].id],
      ),
    ).rejects.toThrow(/foreign key/);
  });
  it('blocks platform administration without MFA', async () => {
    await identity(admin);
    await expect(db.query('select admin_workspaces()')).rejects.toThrow('permission_denied');
    await identity(admin, 'aal2');
    expect((await db.query('select * from admin_workspaces()')).rows).toHaveLength(2);
  });
  it('creates all three industry pipelines through the same admin RPC', async () => {
    await identity(admin, 'aal2');
    for (const pack of ['education', 'recruitment', 'sales']) {
      const r = await db.query<{ result: { id: string } }>(
        "select admin_action('workspace.create',$1) as result",
        [JSON.stringify({ name: pack, pack_key: pack, timezone: 'Asia/Ho_Chi_Minh' })],
      );
      expect(r.rows[0].result.id).toBeTruthy();
    }
  });
  it('suspend blocks existing session immediately', async () => {
    await db.exec(
      `reset role;update public.memberships set status='suspended' where user_id='${a}'`,
    );
    await identity(a);
    expect((await db.query('select * from public.contacts')).rows).toHaveLength(0);
    await db.exec(`reset role;update public.memberships set status='active' where user_id='${a}'`);
  });
  it('replays imports once and rejects mismatched payload hash', async () => {
    await identity(a);
    const payload = JSON.stringify({
      items: [
        {
          connector_key: 'bot',
          external_namespace: 'account-stable',
          external_id: '1',
          text: 'Need a course',
          observed_at: '2026-11-29T00:00:00Z',
        },
      ],
    });
    const sql =
      "select crm_mutate($1,$2,'user',null,'signals.import',$3,'import-key-1',repeat($4,64)) as result";
    const r = await db.query<{ result: { received: number } }>(sql, [wa, a, payload, 'a']);
    expect(r.rows[0].result.received).toBe(1);
    expect((await db.query(sql, [wa, a, payload, 'a'])).rows).toEqual(r.rows);
    await expect(
      db.query(sql, [wa, a, payload.replace('Need a course', 'Different content'), 'a']),
    ).rejects.toThrow('idempotency_conflict');
    const r2 = await db.query<{ result: { duplicates: number } }>(
      sql.replace('import-key-1', 'import-key-2'),
      [wa, a, payload, 'a'],
    );
    expect(r2.rows[0].result.duplicates).toBe(1);
  });
  it('blocks stale case edits and retains stage history', async () => {
    await db.exec(
      `reset role;insert into public.pipelines(id,workspace_id,name,case_type) values('30000000-0000-4000-8000-000000000001','${wa}','Sales','sales');insert into public.stages(id,workspace_id,pipeline_id,name,position) values('40000000-0000-4000-8000-000000000001','${wa}','30000000-0000-4000-8000-000000000001','New',0),('40000000-0000-4000-8000-000000000002','${wa}','30000000-0000-4000-8000-000000000001','Qualified',1)`,
    );
    await identity(a);
    const p = {
      title: 'Opportunity',
      case_type: 'sales',
      pipeline_id: '30000000-0000-4000-8000-000000000001',
      stage_id: '40000000-0000-4000-8000-000000000001',
    };
    const r = await db.query<{ result: { id: string } }>(
      "select crm_mutate($1,$2,'user',null,'case.create',$3,'create-key-1',repeat('a',64)) as result",
      [wa, a, JSON.stringify(p)],
    );
    const id = r.rows[0].result.id;
    await db.query(
      "select crm_mutate($1,$2,'user',null,'case.patch',$3,'patch-key-1',repeat('a',64))",
      [wa, a, JSON.stringify({ id, version: 1, stage_id: '40000000-0000-4000-8000-000000000002' })],
    );
    await expect(
      db.query(
        "select crm_mutate($1,$2,'user',null,'case.patch',$3,'patch-key-2',repeat('a',64))",
        [wa, a, JSON.stringify({ id, version: 1, title: 'Stale' })],
      ),
    ).rejects.toThrow('version_conflict');
    expect((await db.query('select * from public.stage_history')).rows).toHaveLength(1);
  });
  it('approval binds the database-computed digest and is invalidated by an edit', async () => {
    await identity(b);
    async function act(action: string, payload: unknown, key: string) {
      return (
        await db.query<{ result: { id: string; current_version: number } }>(
          "select crm_mutate($1,$2,'user',null,$3,$4,$5,repeat('a',64)) as result",
          [wb, b, action, JSON.stringify(payload), key],
        )
      ).rows[0].result;
    }
    const item = await act(
      'draft.create',
      { title: 'Test', body: 'Approved content', checksum: 'forged-client-checksum' },
      'draft-create-1',
    );
    const stored = await db.query<{ checksum: string }>(
      'select checksum from public.content_versions where content_item_id=$1',
      [item.id],
    );
    expect(stored.rows[0].checksum).not.toBe('forged-client-checksum');
    await act('draft.review', { id: item.id, version: 1 }, 'draft-review-1');
    await act('draft.approve', { id: item.id, version: 1 }, 'draft-approve-1');
    expect(
      (
        await db.query<{ status: string }>(
          'select status from public.approvals where content_item_id=$1',
          [item.id],
        )
      ).rows[0].status,
    ).toBe('approved');
    await act(
      'draft.edit',
      { id: item.id, version: 1, body: 'New content', checksum: 'forged' },
      'draft-edit-1',
    );
    expect(
      (
        await db.query<{ status: string }>(
          'select status from public.approvals where content_item_id=$1',
          [item.id],
        )
      ).rows[0].status,
    ).toBe('invalidated');
    await expect(
      act('draft.approve', { id: item.id, version: 1 }, 'draft-approve-2'),
    ).rejects.toThrow('version_conflict');
  });
  it('rolls back job, idempotency and reservation when runtime is disabled', async () => {
    await db.exec(
      `reset role;insert into public.provider_connections(id,workspace_id,owner_user_id,label,provider,model,masked_key,status) values('50000000-0000-4000-8000-000000000001','${wa}','${a}','Fixture','openai','fixture','masked','VERIFIED');insert into public.brand_profiles(id,workspace_id,name) values('60000000-0000-4000-8000-000000000001','${wa}','Fixture')`,
    );
    await identity(a);
    const payload = {
      type: 'content.generate',
      provider_connection_id: '50000000-0000-4000-8000-000000000001',
      input: { brand_profile_id: '60000000-0000-4000-8000-000000000001', source_ids: [] },
    };
    await expect(
      db.query(
        "select crm_mutate($1,$2,'user',null,'job.create',$3,'guarded-job-1',repeat('a',64))",
        [wa, a, JSON.stringify(payload)],
      ),
    ).rejects.toThrow('capability_unavailable');
    await db.exec('reset role');
    expect((await db.query('select * from public.budget_reservations')).rows).toHaveLength(0);
    expect((await db.query('select * from public.jobs')).rows).toHaveLength(0);
    expect((await db.query('select * from public.outbox_events')).rows).toHaveLength(0);
    expect(
      (await db.query("select * from public.idempotency_records where key='guarded-job-1'")).rows,
    ).toHaveLength(0);
  });
  it('budget reservations reject overdraft inside the locked transaction', async () => {
    await db.exec(
      `reset role;update public.workspaces set monthly_budget_units=10 where id='${wa}'`,
    );
    await db.query('select private.reserve_budget($1,$2,7)', [wa, a]);
    await expect(db.query('select private.reserve_budget($1,$2,7)', [wa, a])).rejects.toThrow(
      'budget_exceeded',
    );
    expect((await db.query('select * from public.budget_reservations')).rows).toHaveLength(1);
  });
  it('workspace creator becomes owner only with explicit self membership', async () => {
    await identity(admin, 'aal2');
    const without = (
      await db.query<{ result: { id: string } }>('select admin_create_workspace($1) as result', [
        JSON.stringify({
          name: 'External customer',
          pack_key: 'sales',
          timezone: 'Asia/Ho_Chi_Minh',
          self_member: false,
        }),
      ])
    ).rows[0].result;
    const own = (
      await db.query<{ result: { id: string } }>('select admin_create_workspace($1) as result', [
        JSON.stringify({
          name: 'My workspace',
          pack_key: 'education',
          timezone: 'Asia/Ho_Chi_Minh',
          self_member: true,
        }),
      ])
    ).rows[0].result;
    expect(
      (await db.query('select * from public.memberships where workspace_id=$1', [without.id])).rows,
    ).toHaveLength(0);
    const members = await db.query<{ role: string; user_id: string }>(
      'select role,user_id from public.memberships where workspace_id=$1',
      [own.id],
    );
    expect(members.rows).toEqual([{ role: 'owner', user_id: admin }]);
    expect(
      (await db.query('select * from public.stages where workspace_id=$1', [own.id])).rows,
    ).toHaveLength(6);
  });
  it('member assignment, quota and suspension changes are atomic and audited', async () => {
    await identity(admin, 'aal2');
    const ws = (
      await db.query<{ result: { id: string } }>('select admin_create_workspace($1) as result', [
        JSON.stringify({ name: 'Provisioned', pack_key: 'sales', timezone: 'Asia/Ho_Chi_Minh' }),
      ])
    ).rows[0].result;
    await db.query('select admin_set_membership($1,$2)', [
      ws.id,
      JSON.stringify({ email: 'A@EXAMPLE.TEST', role: 'viewer' }),
    ]);
    await db.query('select admin_workspace_limits($1,$2)', [
      ws.id,
      JSON.stringify({ monthly_budget_units: 500, max_concurrent_jobs: 2 }),
    ]);
    let detail = (
      await db.query<{
        result: {
          workspace: { monthly_budget_units: number };
          members: { user_id: string; role: string; status: string }[];
          audit: { action: string }[];
        };
      }>('select admin_workspace_detail($1) as result', [ws.id])
    ).rows[0].result;
    expect(detail.workspace.monthly_budget_units).toBe(500);
    expect(detail.members[0].role).toBe('viewer');
    expect(detail.audit.some((e) => e.action === 'admin.membership.update')).toBe(true);
    await db.query('select admin_set_membership($1,$2)', [
      ws.id,
      JSON.stringify({ user_id: a, status: 'suspended' }),
    ]);
    detail = (
      await db.query<{ result: typeof detail }>('select admin_workspace_detail($1) as result', [
        ws.id,
      ])
    ).rows[0].result;
    expect(detail.members[0].status).toBe('suspended');
    await identity(a);
    expect(
      (await db.query('select * from public.workspaces where id=$1', [ws.id])).rows,
    ).toHaveLength(0);
  });
  it('invitation replay and identity mismatch cannot grant access twice or to another account', async () => {
    await identity(admin, 'aal2');
    const ws = (
      await db.query<{ result: { id: string } }>('select admin_create_workspace($1) as result', [
        JSON.stringify({ name: 'Invite fixture', pack_key: 'sales', timezone: 'Asia/Ho_Chi_Minh' }),
      ])
    ).rows[0].result;
    const payload = { email: 'b@example.test', role: 'operator', delivery: 'manual' };
    const begin = async (p = payload, key = 'invitation-key-1') =>
      (
        await db.query<{
          result: { id: string; created: boolean; target_user_id: string; status: string };
        }>('select admin_invitation_begin($1,$2,$3) as result', [ws.id, JSON.stringify(p), key])
      ).rows[0].result;
    const invite = await begin();
    expect(invite.created).toBe(true);
    expect(invite.target_user_id).toBe(b);
    expect((await begin()).created).toBe(false);
    await expect(begin({ ...payload, role: 'owner' })).rejects.toThrow('idempotency_conflict');
    await expect(begin(payload, 'invitation-key-2')).rejects.toThrow('invitation_pending');
    await expect(
      db.query("select admin_invitation_finish($1,$2,'ready')", [invite.id, a]),
    ).rejects.toThrow('permission_denied');
    await db.query("select admin_invitation_finish($1,$2,'ready')", [invite.id, b]);
    expect((await begin()).status).toBe('ready');
    await db.query("select admin_invitation_finish($1,$2,'ready')", [invite.id, b]);
    const detail = (
      await db.query<{
        result: {
          members: { role: string }[];
          invitations: unknown[];
          audit: { action: string }[];
        };
      }>('select admin_workspace_detail($1) as result', [ws.id])
    ).rows[0].result;
    expect(detail.members).toHaveLength(1);
    expect(detail.members[0].role).toBe('operator');
    expect(detail.invitations).toHaveLength(1);
    expect(detail.audit.filter((e) => e.action === 'admin.invitation.complete')).toHaveLength(1);
  });
});
