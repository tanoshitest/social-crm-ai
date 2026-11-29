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
  for (const file of (await readdir('supabase/migrations')).sort()) {
    try {
      await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
    } catch (error) {
      throw new Error('Migration ' + file + ': ' + (error as Error).message, { cause: error });
    }
  }
  await db.exec(
    `insert into auth.users(id,email) values('${a}','a@example.test'),('${b}','b@example.test'),('${admin}','admin@example.test');insert into public.workspaces(id,name,pack_key) values('${wa}','A','sales'),('${wb}','B','recruitment');insert into public.memberships(workspace_id,user_id,role) values('${wa}','${a}','operator'),('${wb}','${b}','owner');insert into public.platform_admins values('${admin}',now());insert into public.contacts(workspace_id,name) values('${wa}','Contact A'),('${wb}','Contact B');`,
  );
}, 60000);
afterAll(async () => {
  await db.close();
});
async function serviceIdentity() {
  await db.exec(
    'reset role;select set_config(\'request.jwt.claims\',\'{"role":"service_role"}\',false);set role service_role',
  );
}
async function jobAction(action: string, id: string | null = null, payload: unknown = {}) {
  await serviceIdentity();
  return (
    await db.query<{ result: RowResult }>('select trusted_jobs($1,$2,$3) as result', [
      action,
      id,
      JSON.stringify(payload),
    ])
  ).rows[0].result;
}
async function analysisFixture() {
  const f = await provision();
  await f.act('signals.import', {
    items: [
      {
        connector_key: 'bot',
        external_namespace: 'muse-fixture',
        external_id: 'one',
        text: 'Need a CRM',
        observed_at: new Date().toISOString(),
      },
    ],
  });
  const source = (
    await db.query<{ id: string }>('select id from source_items where workspace_id=$1', [
      f.workspace,
    ])
  ).rows[0].id;
  await db.exec('reset role');
  const connection = (
    await db.query<{ id: string }>(
      "insert into provider_connections(id,workspace_id,owner_user_id,label,provider,model,masked_key,status) values(gen_random_uuid(),$1,$2,'Mock only','openai','mock','masked','VERIFIED') returning id",
      [f.workspace, admin],
    )
  ).rows[0].id;
  await db.query(
    "insert into private.credentials(workspace_id,connection_id,ciphertext,nonce,key_version) values($1,$2,'mock','mock','1')",
    [f.workspace, connection],
  );
  await jobAction('heartbeat', null, { sha: 'test' });
  await jobAction('activate', null, { enabled: true });
  const key = (
    await db.query<{ result: { id: string; bot_account_id: string } }>(
      "select trusted_integration($1,$2,'key.create',$3) as result",
      [
        f.workspace,
        admin,
        JSON.stringify({
          name: 'Muse fixture',
          prefix: 'fixture',
          digest: crypto.randomUUID(),
          scopes: ['signals:write', 'jobs:create', 'jobs:read'],
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        }),
      ],
    )
  ).rows[0].result;
  const payload = {
    provider_connection_id: connection,
    source_ids: [source],
    goal: 'Both CRM and content',
  };
  async function admit(requestKey = crypto.randomUUID(), extra = {}) {
    await identity(admin, 'aal2');
    return (
      await db.query<{ result: RowResult }>(
        "select crm_mutate($1,$2,'user',null,'source.analyze',$3,$4,repeat('a',64)) as result",
        [f.workspace, admin, JSON.stringify({ ...payload, ...extra }), requestKey],
      )
    ).rows[0].result;
  }
  async function configure(enabled = true) {
    await identity(admin, 'aal2');
    return db.query('select set_processing_policy($1,$2)', [
      f.workspace,
      JSON.stringify({
        bot_account_id: key.bot_account_id,
        provider_connection_id: connection,
        enabled,
        goal: payload.goal,
      }),
    ]);
  }
  async function importBot(externalId: string, requestKey = crypto.randomUUID()) {
    await serviceIdentity();
    return (
      await db.query<{
        result: { processing: { status: string; error_code?: string; jobs: { job_id: string }[] } };
      }>("select crm_mutate($1,$2,'bot',$3,'signals.import',$4,$5,repeat('a',64)) as result", [
        f.workspace,
        key.bot_account_id,
        key.id,
        JSON.stringify({
          items: [
            {
              connector_key: 'bot',
              external_namespace: 'muse-fixture',
              external_id: externalId,
              text: 'Source ' + externalId,
              observed_at: new Date().toISOString(),
            },
          ],
        }),
        requestKey,
      ])
    ).rows[0].result;
  }
  return { ...f, source, connection, payload, key, admit, configure, importBot };
}
async function editorialFixture() {
  const f = await analysisFixture();
  await identity(admin, 'aal2');
  const brand = await f.act('brand.create', {
    name: 'Fixture brand',
    audience: 'Workspace operators',
    voice: 'Clear',
    approved_facts: ['Verified fixture fact'],
    avoid: ['guaranteed'],
  });
  async function send(action: string, payload: unknown, key: string = crypto.randomUUID()) {
    await identity(admin, 'aal2');
    return (
      await db.query<{ result: RowResult }>('select marketing_mutate($1,$2,$3,$4) as result', [
        f.workspace,
        action,
        JSON.stringify(payload),
        key,
      ])
    ).rows[0].result;
  }
  async function runtime(action: string, id: string | null = null, payload: unknown = {}) {
    await serviceIdentity();
    return (
      await db.query<{ result: RowResult }>('select trusted_marketing($1,$2,$3) as result', [
        action,
        id,
        JSON.stringify(payload),
      ])
    ).rows[0].result;
  }
  const channelId = crypto.randomUUID();
  await runtime('channel.save', channelId, {
    workspace_id: f.workspace,
    actor_id: admin,
    kind: 'meta_page',
    label: 'Mock Page',
    config: { page_id: '123', graph_version: 'v27.0' },
    masked_key: 'masked',
    ciphertext: 'mock',
    nonce: 'mock',
    key_version: '1',
  });
  await db.exec('reset role');
  await db.query("update channel_connections set status='VERIFIED' where id=$1", [channelId]);
  const input = {
    title: 'Editorial fixture',
    goal: 'Evidence based caption',
    brand_profile_id: brand.id,
    provider_connection_id: f.connection,
    source_ids: [f.source],
  };
  const plan = await send('plan.create', input);
  async function read() {
    await identity(admin, 'aal2');
    return (await db.query<RowResult>('select * from marketing_plans where id=$1', [plan.id]))
      .rows[0];
  }
  async function finish(action: string, output: unknown) {
    const p = await read();
    const j = await send(action, { id: p.id, version: p.version });
    const work = await runtime('acquire', String(j.job_id));
    await runtime('start', String(j.job_id), { lease: work.lease_token });
    await runtime('finish', String(j.job_id), {
      lease: work.lease_token,
      output,
      input_tokens: 10,
      output_tokens: 10,
    });
    return read();
  }
  return { ...f, brand, channelId, input, plan, send, runtime, read, finish };
}
async function provision(pack: 'education' | 'recruitment' | 'sales' = 'sales') {
  await identity(admin, 'aal2');
  const workspace = (
    await db.query<{ result: { id: string } }>('select admin_create_workspace($1) as result', [
      JSON.stringify({
        name: 'CRM fixture',
        pack_key: pack,
        self_member: true,
        timezone: 'Asia/Ho_Chi_Minh',
      }),
    ])
  ).rows[0].result.id;
  const pipeline = (
    await db.query<{ id: string }>('select id from public.pipelines where workspace_id=$1', [
      workspace,
    ])
  ).rows[0].id;
  const stages = (
    await db.query<{ id: string }>(
      'select id from public.stages where workspace_id=$1 order by position',
      [workspace],
    )
  ).rows;
  let counter = 0;
  async function act(action: string, payload: unknown) {
    return (
      await db.query<{ result: RowResult }>(
        "select crm_mutate($1,$2,'user',null,$3,$4,$5,repeat('a',64)) as result",
        [
          workspace,
          admin,
          action,
          JSON.stringify(payload),
          'crm-fixture-' + workspace + '-' + counter++,
        ],
      )
    ).rows[0].result;
  }
  async function create(extra: Record<string, unknown> = {}) {
    return act('case.create', {
      title: 'CRM fixture',
      pipeline_id: pipeline,
      stage_id: stages[0].id,
      case_type: pack,
      ...extra,
    });
  }
  return { workspace, pipeline, stages, act, create };
}
type RowResult = { id: string; version: number; [key: string]: unknown };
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
  it('bulk edits roll back every record on conflict and replay the whole group safely', async () => {
    const f = await provision();
    const first = await f.create(),
      second = await f.create();
    const sql = 'select bulk_update_cases($1,$2,$3,$4) as result';
    const changes = JSON.stringify({ tags: ['priority'], owner_id: admin });
    const stale = JSON.stringify([
      { id: first.id, version: 1 },
      { id: second.id, version: 2 },
    ]);
    await expect(
      db.query(sql, [f.workspace, stale, changes, 'bulk-fixture-failed']),
    ).rejects.toThrow('version_conflict');
    expect(
      (
        await db.query<{ version: number }>(
          'select version from public.crm_cases where workspace_id=$1',
          [f.workspace],
        )
      ).rows.map((r) => r.version),
    ).toEqual([1, 1]);
    const records = JSON.stringify([
      { id: first.id, version: 1 },
      { id: second.id, version: 1 },
    ]);
    const response = await db.query(sql, [f.workspace, records, changes, 'bulk-fixture-success']);
    expect(
      (await db.query(sql, [f.workspace, records, changes, 'bulk-fixture-success'])).rows,
    ).toEqual(response.rows);
    await expect(
      db.query(sql, [f.workspace, records, '{"tags":[]}', 'bulk-fixture-success']),
    ).rejects.toThrow('idempotency_conflict');
    const current = await db.query<{ version: number; tags: string[] }>(
      'select version,tags from public.crm_cases where workspace_id=$1',
      [f.workspace],
    );
    expect(current.rows.every((r) => r.version === 2 && r.tags[0] === 'priority')).toBe(true);
    await expect(f.act('case.patch', { id: first.id, version: 2, owner_id: b })).rejects.toThrow(
      'invalid_assignee',
    );
    await identity(a);
    await expect(
      db.query(sql, [f.workspace, records, changes, 'bulk-other-tenant']),
    ).rejects.toThrow('permission_denied');
  });
  it('direct RPC callers must supply a positive version and cannot bypass guarded writes', async () => {
    const f = await provision(),
      record = await f.create({ tags: ['keep-me'], custom_fields: { product: 'Preserve me' } });
    for (const version of [undefined, null, 0, '1'])
      await expect(
        f.act('case.patch', { id: record.id, title: 'Bypass', version }),
      ).rejects.toThrow('version_required');
    const changed = await f.act('case.patch', {
      id: record.id,
      version: 1,
      stage_id: f.stages[1].id,
    });
    expect(changed.tags).toEqual(['keep-me']);
    expect(changed.custom_fields).toEqual({ product: 'Preserve me' });
    await expect(
      db.query(
        "select private.crm_mutate_core($1,$2,'user',null,'case.patch',$3,'bypass-core-key',repeat('a',64))",
        [f.workspace, admin, JSON.stringify({ id: record.id, version: 2 })],
      ),
    ).rejects.toThrow('permission denied');
  });
  it('personal saved views and team identities are scoped to current members', async () => {
    const f = await provision();
    await db.query('select admin_set_membership($1,$2)', [
      f.workspace,
      JSON.stringify({ user_id: b, role: 'viewer' }),
    ]);
    const view = (
      await db.query<{ id: string }>(
        'insert into public.saved_views(workspace_id,user_id,name,filters) values($1,$2,$3,$4) returning id',
        [f.workspace, admin, 'Private view', '{}'],
      )
    ).rows[0];
    await identity(b);
    expect(
      (await db.query('select * from public.saved_views where workspace_id=$1', [f.workspace]))
        .rows,
    ).toHaveLength(0);
    expect(
      (await db.query('delete from public.saved_views where id=$1 returning id', [view.id])).rows,
    ).toHaveLength(0);
    const team = (
      await db.query<{ result: { user_id: string }[] }>('select workspace_team($1) as result', [
        f.workspace,
      ])
    ).rows[0].result;
    expect(team.map((m) => m.user_id).sort()).toEqual([admin, b].sort());
    await identity(a);
    await expect(db.query('select workspace_team($1)', [f.workspace])).rejects.toThrow(
      'permission_denied',
    );
  });
  it('keyset pagination sorts the whole dataset, retains ties and escapes search wildcards', async () => {
    const f = await provision();
    for (const title of ['Zulu', 'Alpha', 'Alpha', '100% real']) await f.create({ title });
    const list = async (filters: unknown, after: unknown = null) =>
      (
        await db.query<{ result: { data: RowResult[]; next_cursor: unknown } }>(
          "select list_crm_cases($1,$2,2,'title',$3) as result",
          [f.workspace, JSON.stringify(filters), after ? JSON.stringify(after) : null],
        )
      ).rows[0].result;
    const first = await list({});
    expect(first.data.map((r) => r.title)).toEqual(['100% real', 'Alpha']);
    expect(first.next_cursor).toBeTruthy();
    const second = await list({}, first.next_cursor);
    expect(second.data.map((r) => r.title)).toEqual(['Alpha', 'Zulu']);
    expect(second.next_cursor).toBeNull();
    expect(new Set([...first.data, ...second.data].map((r) => r.id)).size).toBe(4);
    expect((await list({ q: '%' })).data.map((r) => r.title)).toEqual(['100% real']);
    await identity(a);
    await expect(list({})).rejects.toThrow('permission_denied');
  });
  it('activity completion is repeat-safe, audited and denied to viewers', async () => {
    const f = await provision(),
      record = await f.create();
    const activity = await f.act('activity.create', {
      case_id: record.id,
      title: 'Follow up',
      due_at: '2026-12-01T02:00:00Z',
      assigned_to: admin,
    });
    const sql = 'select complete_activity($1,$2,$3) as result';
    await db.query(sql, [f.workspace, activity.id, true]);
    await db.query(sql, [f.workspace, activity.id, true]);
    const audit = await db.query(
      "select * from public.audit_events where object_id=$1 and action='activity.complete'",
      [activity.id],
    );
    expect(audit.rows).toHaveLength(1);
    await db.query('select admin_set_membership($1,$2)', [
      f.workspace,
      JSON.stringify({ user_id: b, role: 'viewer' }),
    ]);
    await identity(b);
    await expect(db.query(sql, [f.workspace, activity.id, false])).rejects.toThrow(
      'permission_denied',
    );
    await identity(admin, 'aal2');
    await db.query(sql, [f.workspace, activity.id, false]);
    expect(
      (await db.query<{ result: { completed_at: null } }>(sql, [f.workspace, activity.id, false]))
        .rows[0].result.completed_at,
    ).toBeNull();
  });
  it('contact edits increment version and cannot move a record between workspaces', async () => {
    await identity(a);
    const contact = (
      await db.query<{ id: string; version: number }>(
        'select id,version from public.contacts where workspace_id=$1 limit 1',
        [wa],
      )
    ).rows[0];
    const changed = await db.query<{ version: number }>(
      'update public.contacts set name=$1 where id=$2 and version=$3 returning version',
      ['Updated', contact.id, contact.version],
    );
    expect(changed.rows[0].version).toBe(contact.version + 1);
    expect(
      (
        await db.query(
          'update public.contacts set name=$1 where id=$2 and version=$3 returning id',
          ['Stale', contact.id, contact.version],
        )
      ).rows,
    ).toHaveLength(0);
    await db.exec('reset role');
    await expect(
      db.query('update public.contacts set workspace_id=$1 where id=$2', [wb, contact.id]),
    ).rejects.toThrow('permission_denied');
  });
  it('one candidate has two independent applications and stages enforce relations', async () => {
    const f = await provision('recruitment');
    const contact = (
      await db.query<{ id: string }>(
        'insert into public.contacts(workspace_id,name) values($1,$2) returning id',
        [f.workspace, 'Candidate'],
      )
    ).rows[0];
    const vacancies = (
      await db.query<{ id: string }>(
        'insert into public.vacancies(workspace_id,title) values($1,$2),($1,$3) returning id',
        [f.workspace, 'Role A', 'Role B'],
      )
    ).rows;
    const aCase = await f.create({ contact_id: contact.id }),
      bCase = await f.create({ contact_id: contact.id });
    await expect(
      f.act('case.patch', { id: aCase.id, version: 1, stage_id: f.stages[2].id }),
    ).rejects.toThrow('application_required');
    await f.act('domain.create', {
      kind: 'application',
      case_id: aCase.id,
      vacancy_id: vacancies[0].id,
    });
    await f.act('domain.create', {
      kind: 'application',
      case_id: bCase.id,
      vacancy_id: vacancies[1].id,
    });
    await f.act('case.patch', { id: aCase.id, version: 1, stage_id: f.stages[3].id });
    const cases = (
      await db.query<{ stage_id: string }>(
        'select stage_id from public.crm_cases where workspace_id=$1',
        [f.workspace],
      )
    ).rows;
    expect(new Set(cases.map((c) => c.stage_id)).size).toBe(2);
    await expect(
      f.act('case.patch', { id: bCase.id, version: 1, custom_fields: { skills: 12 } }),
    ).rejects.toThrow('invalid_custom_field');
    await db.exec('reset role');
    await db.query('update public.stages set required_fields=$1 where workspace_id=$2 and id=$3', [
      '["skills"]',
      f.workspace,
      f.stages[3].id,
    ]);
    await identity(admin, 'aal2');
    await expect(
      f.act('case.patch', { id: aCase.id, version: 2, title: 'Missing required skills' }),
    ).rejects.toThrow('required_field_missing');
    await f.act('case.patch', {
      id: aCase.id,
      version: 2,
      custom_fields: { skills: 'TypeScript' },
    });
  });
  it('a guardian can enroll two distinct learners and mismatched guardians or cohorts are rejected', async () => {
    const f = await provision('education');
    const guardian = (
      await db.query<{ id: string }>(
        'insert into public.contacts(workspace_id,name) values($1,$2) returning id',
        [f.workspace, 'Guardian'],
      )
    ).rows[0];
    const learners = (
      await db.query<{ id: string }>(
        'insert into public.learners(workspace_id,guardian_contact_id,name) values($1,$2,$3),($1,$2,$4) returning id',
        [f.workspace, guardian.id, 'Child A', 'Child B'],
      )
    ).rows;
    const courses = (
      await db.query<{ id: string }>(
        'insert into public.courses(workspace_id,name) values($1,$2),($1,$3) returning id',
        [f.workspace, 'Course A', 'Course B'],
      )
    ).rows;
    const cohort = (
      await db.query<{ id: string }>(
        'insert into public.cohorts(workspace_id,course_id,name) values($1,$2,$3) returning id',
        [f.workspace, courses[1].id, 'Class B'],
      )
    ).rows[0];
    const first = await f.create({ contact_id: guardian.id }),
      second = await f.create({ contact_id: guardian.id });
    await expect(
      f.act('case.patch', { id: first.id, version: 1, stage_id: f.stages[4].id }),
    ).rejects.toThrow('enrollment_required');
    await expect(
      f.act('domain.create', {
        kind: 'enrollment',
        case_id: first.id,
        learner_id: learners[0].id,
        course_id: courses[0].id,
        cohort_id: cohort.id,
      }),
    ).rejects.toThrow();
    for (const [index, record] of [first, second].entries())
      await f.act('domain.create', {
        kind: 'enrollment',
        case_id: record.id,
        learner_id: learners[index].id,
        course_id: courses[0].id,
      });
    await f.act('case.patch', {
      id: first.id,
      version: 1,
      stage_id: f.stages[4].id,
      outcome: 'enrolled',
    });
    await expect(
      f.act('case.patch', { id: first.id, version: 2, contact_id: null }),
    ).rejects.toThrow('invalid_guardian');
    expect(
      (
        await db.query('select * from public.enrollment_details where workspace_id=$1', [
          f.workspace,
        ])
      ).rows,
    ).toHaveLength(2);
    const noGuardian = await f.create();
    await expect(
      f.act('domain.create', {
        kind: 'enrollment',
        case_id: noGuardian.id,
        learner_id: learners[0].id,
        course_id: courses[0].id,
      }),
    ).rejects.toThrow('invalid_guardian');
  });
});

describe('Muse durable jobs: local PostgreSQL authority, accounting and replay gates', () => {
  it('leases outbox dispatch and recovers an abandoned producer without duplicating the accepted job', async () => {
    const f = await analysisFixture(),
      id = String((await f.admit()).job_id);
    const claimed = (await jobAction('outbox.claim', id)) as unknown as {
      id: string;
      job_id: string;
      lease: string;
    }[];
    expect(claimed).toHaveLength(1);
    expect(await jobAction('outbox.claim', id)).toEqual([]);
    await db.exec('reset role');
    await db.query(
      "update outbox_events set lease_until=now()-interval '1 second' where job_id=$1",
      [id],
    );
    const recovered = (await jobAction('outbox.claim', id)) as unknown as {
      id: string;
      job_id: string;
      lease: string;
    }[];
    expect(recovered[0].job_id).toBe(id);
    expect(recovered[0].lease).not.toBe(claimed[0].lease);
    await jobAction('outbox.sent', claimed[0].id, { lease: claimed[0].lease });
    expect(
      (
        await db.query<{ dispatched_at: null }>(
          'select dispatched_at from outbox_events where job_id=$1',
          [id],
        )
      ).rows[0].dispatched_at,
    ).toBeNull();
    await jobAction('outbox.sent', recovered[0].id, { lease: recovered[0].lease });
    expect(await jobAction('outbox.claim', id)).toEqual([]);
    expect(
      (await db.query('select id from jobs where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(1);
  });
  it('defers accepted work during a runtime outage without dropping its budget or outbox', async () => {
    const f = await analysisFixture(),
      id = String((await f.admit()).job_id);
    await jobAction('activate', null, { enabled: false });
    expect((await jobAction('acquire', id)).retry_after).toBe(60);
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [id])).rows[0]
        .status,
    ).toBe('queued');
    expect(
      (
        await db.query<{ state: string }>('select state from budget_reservations where job_id=$1', [
          id,
        ])
      ).rows[0].state,
    ).toBe('reserved');
    await jobAction('activate', null, { enabled: true });
  });
  it('commits a deterministic activity exactly once even when the queue delivers twice', async () => {
    const f = await provision(),
      record = await f.create();
    await jobAction('heartbeat', null, { sha: 'test' });
    await jobAction('activate', null, { enabled: true });
    await identity(admin, 'aal2');
    const job = await f.act('job.create', {
      type: 'crm.create_activity',
      schema_version: 1,
      input: { case_id: record.id, title: 'Exactly once', due_at: new Date().toISOString() },
    });
    const id = String(job.job_id),
      work = await jobAction('acquire', id);
    const result = await jobAction('finish', id, { lease: work.lease_token });
    expect(result.id).toBeTruthy();
    expect((await jobAction('acquire', id)).skip).toBe(true);
    expect(
      (await db.query('select id from activities where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(1);
  });
  it('denies authenticated users access to service runtime controls', async () => {
    await identity(admin, 'aal2');
    await expect(
      db.exec("select trusted_jobs('activate',null,'{\"enabled\":true}')"),
    ).rejects.toThrow('permission denied');
    await db.exec('reset role;update private.job_runtime set enabled=true,heartbeat=null');
    expect(
      (await db.query<{ ready: boolean }>('select job_runtime_available() as ready')).rows[0].ready,
    ).toBe(false);
  });
  it('admits one job/reservation/outbox atomically and rejects changed idempotent payloads or foreign evidence', async () => {
    const f = await analysisFixture(),
      key = crypto.randomUUID();
    const first = await f.admit(key),
      replay = await f.admit(key);
    expect(replay.job_id).toBe(first.job_id);
    await expect(f.admit(key, { goal: 'Different' })).rejects.toThrow('idempotency_conflict');
    await expect(
      f.admit(crypto.randomUUID(), { source_ids: [crypto.randomUUID()] }),
    ).rejects.toThrow('invalid_evidence');
    await serviceIdentity();
    for (const table of ['jobs', 'budget_reservations', 'outbox_events'])
      expect(
        (await db.query(`select id from public.${table} where workspace_id=$1`, [f.workspace]))
          .rows,
      ).toHaveLength(1);
    await identity(b);
    expect(
      (await db.query('select id from jobs where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(0);
  });
  it('holds unknown provider outcomes and never acquires the paid call twice', async () => {
    const f = await analysisFixture(),
      job = await f.admit(),
      id = String(job.job_id);
    const work = await jobAction('acquire', id);
    expect((await jobAction('acquire', id)).retry_after).toBe(30);
    await jobAction('provider.start', id, { lease: work.lease_token });
    await db.exec('reset role');
    await db.query("update jobs set lease_until=now()-interval '1 second' where id=$1", [id]);
    expect((await jobAction('acquire', id)).skip).toBe(true);
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [id])).rows[0]
        .status,
    ).toBe('reconciliation_required');
    expect(
      (
        await db.query<{ state: string }>('select state from budget_reservations where job_id=$1', [
          id,
        ])
      ).rows[0].state,
    ).toBe('reconciliation_required');
  });
  it('retries a known 429 and settles only once with actual usage and validated results', async () => {
    const f = await analysisFixture(),
      id = String((await f.admit()).job_id);
    let work = await jobAction('acquire', id);
    await jobAction('provider.start', id, { lease: work.lease_token });
    await jobAction('error', id, {
      lease: work.lease_token,
      code: 'provider_rate_limited',
      retryable: true,
      unknown: false,
    });
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [id])).rows[0]
        .status,
    ).toBe('retry_scheduled');
    await db.exec('reset role');
    await db.query('update jobs set next_attempt_at=now() where id=$1', [id]);
    work = await jobAction('acquire', id);
    const result = await jobAction('finish', id, {
      lease: work.lease_token,
      analysis: { summary: 'Fixture', leads: [], topics: [], drafts: [] },
      input_tokens: 20,
      output_tokens: 30,
    });
    expect(result.analysis_id).toBeTruthy();
    expect((await jobAction('acquire', id)).skip).toBe(true);
    expect(
      (
        await db.query<{ actual_units: number; state: string }>(
          'select actual_units,state from budget_reservations where job_id=$1',
          [id],
        )
      ).rows[0],
    ).toEqual({ actual_units: 50, state: 'settled' });
    expect(
      (await db.query('select id from usage_events where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(1);
    await identity(b);
    expect(
      (await db.query('select * from source_analyses where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(0);
  });
  it('requires explicit connection consent and cancels queued work when its key is revoked', async () => {
    const f = await analysisFixture();
    const unconfigured = await f.importBot('before');
    expect(unconfigured.processing.status).toBe('disabled');
    await f.configure();
    const imported = await f.importBot('after'),
      id = imported.processing.jobs[0].job_id;
    expect(imported.processing.status).toBe('queued');
    await db.query('select trusted_integration($1,$2,$3,$4)', [
      f.workspace,
      admin,
      'key.revoke',
      JSON.stringify({ id: f.key.id }),
    ]);
    expect((await jobAction('acquire', id)).skip).toBe(true);
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [id])).rows[0]
        .status,
    ).toBe('cancelled');
    expect(
      (
        await db.query<{ state: string }>('select state from budget_reservations where job_id=$1', [
          id,
        ])
      ).rows[0].state,
    ).toBe('released');
  });
  it('keeps source data when budget blocks automatic processing and does not create orphan jobs', async () => {
    const f = await analysisFixture();
    await f.configure();
    await db.exec('reset role');
    await db.query('update workspaces set monthly_budget_units=0 where id=$1', [f.workspace]);
    const imported = await f.importBot('budget-blocked');
    expect(imported.processing).toMatchObject({
      status: 'blocked',
      error_code: 'budget_exceeded',
      jobs: [],
    });
    expect(
      (await db.query('select id from source_items where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(2);
    for (const table of ['jobs', 'budget_reservations', 'outbox_events'])
      expect(
        (await db.query(`select id from public.${table} where workspace_id=$1`, [f.workspace]))
          .rows,
      ).toHaveLength(0);
  });
  it('processes a source only once across new import keys and drops consent immediately on disable', async () => {
    const f = await analysisFixture();
    await f.configure();
    const first = await f.importBot('stable-source');
    expect(first.processing.jobs).toHaveLength(1);
    expect((await f.importBot('stable-source')).processing.jobs).toHaveLength(0);
    await f.configure(false);
    expect((await f.importBot('disabled-source')).processing.status).toBe('disabled');
    expect((await jobAction('acquire', first.processing.jobs[0].job_id)).skip).toBe(true);
  });
});

describe('Marketing editorial and publisher authority (local SQL, no live provider claims)', () => {
  it('creates plans idempotently, rejects changed payloads and isolates another workspace', async () => {
    const f = await editorialFixture(),
      key = crypto.randomUUID();
    const p = await f.send('plan.create', f.input, key);
    expect((await f.send('plan.create', f.input, key)).id).toBe(p.id);
    await expect(f.send('plan.create', { ...f.input, title: 'Changed' }, key)).rejects.toThrow(
      'idempotency_conflict',
    );
    await identity(b);
    expect(
      (await db.query('select id from marketing_plans where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(0);
    await expect(
      db.query('select trusted_marketing($1,null,$2)', ['schedule.claim', '{}']),
    ).rejects.toThrow('permission denied');
  });
  it('requires topic approval before writing and binds final approval to checked body and target', async () => {
    const f = await editorialFixture();
    await expect(f.send('plan.write', { id: f.plan.id, version: 1 })).rejects.toThrow(
      'permission_denied',
    );
    let p = await f.finish('plan.research', {
      title: 'CRM topic',
      angle: 'Evidence',
      audience: 'Operators',
      evidence: [{ source_id: f.source, quote: 'Need a CRM' }],
      missing_facts: [],
    });
    expect(p.status).toBe('awaiting_topic');
    await f.send('plan.approve_topic', { id: p.id, version: p.version });
    p = await f.finish('plan.write', {
      title: 'Caption',
      body: 'Verified fixture fact',
      source_ids: [f.source],
    });
    expect(p.status).toBe('review');
    await expect(
      f.send('plan.approve_publish', { id: p.id, version: p.version, channel_id: f.channelId }),
    ).rejects.toThrow('invalid_changes');
    const hash = (
      await db.query<{ checksum: string }>(
        'select checksum from content_versions where content_item_id=$1',
        [p.content_item_id],
      )
    ).rows[0].checksum;
    p = await f.finish('plan.check', {
      claims: [],
      risks: [],
      recommendation: 'review',
      body_checksum: hash,
    });
    p = await f.send('plan.approve_publish', {
      id: p.id,
      version: p.version,
      channel_id: f.channelId,
    });
    expect(p.status).toBe('approved');
    const queued = await f.send('plan.schedule', {
      id: p.id,
      version: p.version,
      channel_id: f.channelId,
      run_at: new Date(Date.now() + 60000).toISOString(),
    });
    expect(queued.job_id).toBeTruthy();
    const changed = await f.act('draft.edit', {
      id: p.content_item_id,
      version: 1,
      body: 'Edited after final approval',
    });
    expect(changed).toBeTruthy();
    await db.exec('reset role');
    await db.query('update jobs set next_attempt_at=now() where id=$1', [queued.job_id]);
    expect((await f.runtime('acquire', String(queued.job_id))).skip).toBe(true);
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [queued.job_id]))
        .rows[0].status,
    ).toBe('cancelled');
    const editable = await f.read();
    expect(editable.status).toBe('review');
    expect(editable.quality).toBeNull();
  });
  it('does not let parallel research requests reserve budget or invoke paid work twice', async () => {
    const f = await editorialFixture();
    await f.send('plan.research', { id: f.plan.id, version: 1 });
    await expect(f.send('plan.research', { id: f.plan.id, version: 1 })).rejects.toThrow(
      'invalid_changes',
    );
    await serviceIdentity();
    expect(
      (await db.query('select id from jobs where workspace_id=$1', [f.workspace])).rows,
    ).toHaveLength(1);
  });
  it('records unknown publish outcomes without allowing an automatic second call', async () => {
    const f = await editorialFixture();
    let p = await f.finish('plan.research', {
      title: 'Topic',
      angle: 'x',
      audience: 'x',
      evidence: [],
      missing_facts: [],
    });
    await f.send('plan.approve_topic', { id: p.id, version: p.version });
    p = await f.finish('plan.write', {
      title: 'Caption',
      body: 'Verified fixture fact',
      source_ids: [f.source],
    });
    await identity(admin, 'aal2');
    const hash = (
      await db.query<{ checksum: string }>(
        'select checksum from content_versions where content_item_id=$1',
        [p.content_item_id],
      )
    ).rows[0].checksum;
    p = await f.finish('plan.check', { body_checksum: hash });
    await f.send('plan.approve_publish', { id: p.id, version: p.version, channel_id: f.channelId });
    const job = await f.send('plan.schedule', {
      id: p.id,
      version: p.version,
      channel_id: f.channelId,
      run_at: new Date().toISOString(),
    });
    const work = await f.runtime('acquire', String(job.job_id));
    await f.runtime('start', String(job.job_id), { lease: work.lease_token });
    await f.runtime('error', String(job.job_id), {
      lease: work.lease_token,
      code: 'provider_timeout',
      unknown: true,
      retryable: false,
    });
    expect((await f.runtime('acquire', String(job.job_id))).skip).toBe(true);
    expect(
      (await db.query<{ status: string }>('select status from jobs where id=$1', [job.job_id]))
        .rows[0].status,
    ).toBe('reconciliation_required');
  });
  it('commits source import and cursor together and keeps cursor unchanged on a bad batch', async () => {
    const f = await editorialFixture();
    const watch = await f.send('watch.create', {
      label: 'Keywords',
      channel_id: f.channelId,
      keywords: ['CRM'],
      match: 'any',
    });
    const job = await f.send('watch.sync', { id: watch.id }),
      work = await f.runtime('acquire', String(job.job_id));
    await expect(
      f.runtime('finish', String(job.job_id), {
        lease: work.lease_token,
        batch: { items: [{ text: 'Broken' }] },
        cursor: 'must-not-advance',
      }),
    ).rejects.toThrow();
    await serviceIdentity();
    expect(
      (
        await db.query<{ cursor: string | null }>('select cursor from source_watches where id=$1', [
          watch.id,
        ])
      ).rows[0].cursor,
    ).toBeNull();
    await f.runtime('finish', String(job.job_id), {
      lease: work.lease_token,
      batch: {
        items: [
          {
            connector_key: 'bot',
            external_namespace: 'meta-page:123',
            external_id: '123_456',
            text: 'CRM',
            observed_at: new Date().toISOString(),
          },
        ],
      },
      cursor: 'committed',
    });
    expect(
      (
        await db.query<{ cursor: string }>('select cursor from source_watches where id=$1', [
          watch.id,
        ])
      ).rows[0].cursor,
    ).toBe('committed');
  });
  it('allocates exact Sheets rows once across retries and rejects foreign source IDs', async () => {
    const f = await editorialFixture(),
      id = crypto.randomUUID();
    await f.runtime('channel.save', id, {
      workspace_id: f.workspace,
      actor_id: admin,
      kind: 'google_sheets',
      label: 'Mock Sheet',
      config: { spreadsheet_id: 'fixture-sheet', sheet: 'CRM' },
      masked_key: 'masked',
      ciphertext: 'mock',
      nonce: 'mock',
      key_version: '1',
    });
    await db.exec('reset role');
    await db.query("update channel_connections set status='VERIFIED' where id=$1", [id]);
    const key = crypto.randomUUID(),
      body = { channel_id: id, source_ids: [f.source] };
    const one = await f.send('sheets.export', body, key);
    expect((await f.send('sheets.export', body, key)).job_id).toBe(one.job_id);
    await serviceIdentity();
    expect(
      (
        await db.query<{ next_sheet_row: number }>(
          'select next_sheet_row from channel_connections where id=$1',
          [id],
        )
      ).rows[0].next_sheet_row,
    ).toBe(3);
    await expect(
      f.send('sheets.export', { ...body, source_ids: [crypto.randomUUID()] }),
    ).rejects.toThrow('invalid_evidence');
  });
  it('pausing a claimed schedule prevents it from enqueuing another run', async () => {
    const f = await editorialFixture();
    const schedule = await f.send('schedule.create', {
      name: 'Follow-up',
      template: 'stale_followup',
      config: { stale_days: 7, max_items: 5 },
      timezone: 'Asia/Ho_Chi_Minh',
      interval_minutes: 1440,
      daily_at: null,
      enabled: true,
      next_run_at: new Date(Date.now() - 1000).toISOString(),
    });
    const claim = (await f.runtime('schedule.claim')) as unknown as { id: string; lease: string }[];
    const owned = claim.find((s) => s.id === schedule.id)!;
    expect(owned).toBeTruthy();
    await f.send('schedule.pause', { id: schedule.id });
    expect(
      (
        await f.runtime('schedule.enqueue', schedule.id, {
          lease: owned.lease,
          next_run_at: new Date(Date.now() + 86400000).toISOString(),
        })
      ).skip,
    ).toBe(true);
  });
  it('defers a due schedule during a runtime outage and retains its next run for recovery', async () => {
    const f = await editorialFixture();
    const due = new Date(Date.now() - 1000).toISOString();
    const schedule = await f.send('schedule.create', {
      name: 'Outage fixture',
      template: 'stale_followup',
      config: { stale_days: 7, max_items: 5 },
      timezone: 'Asia/Ho_Chi_Minh',
      interval_minutes: 1440,
      enabled: true,
      next_run_at: due,
    });
    const claim = (await f.runtime('schedule.claim')) as unknown as { id: string; lease: string }[];
    const own = claim.find((s) => s.id === schedule.id)!;
    await jobAction('activate', null, { enabled: false });
    await f.runtime('schedule.enqueue', schedule.id, {
      lease: own.lease,
      next_run_at: new Date(Date.now() + 86400000).toISOString(),
    });
    await serviceIdentity();
    const row = (
      await db.query<{ enabled: boolean; error_code: string; next_run_at: Date }>(
        'select enabled,error_code,next_run_at from marketing_schedules where id=$1',
        [schedule.id],
      )
    ).rows[0];
    expect(row.enabled).toBe(true);
    expect(row.error_code).toBe('runtime_unavailable');
    expect(new Date(row.next_run_at).toISOString()).toBe(due);
    await jobAction('activate', null, { enabled: true });
    const retry = (await f.runtime('schedule.claim')) as unknown as { id: string; lease: string }[];
    expect(retry.some((s) => s.id === schedule.id)).toBe(true);
    await f.send('schedule.pause', { id: schedule.id });
  });
  it('runs a paused schedule only by explicit run-now and cancels work after role revocation', async () => {
    const f = await editorialFixture();
    const schedule = await f.send('schedule.create', {
      name: 'Paused',
      template: 'stale_followup',
      config: { stale_days: 7, max_items: 5 },
      timezone: 'Asia/Ho_Chi_Minh',
      interval_minutes: 1440,
      enabled: false,
      next_run_at: new Date().toISOString(),
    });
    const job = await f.send('schedule.run', { id: schedule.id });
    const work = await f.runtime('acquire', String(job.job_id));
    expect(work.lease_token).toBeTruthy();
    await f.runtime('finish', String(job.job_id), {
      lease: work.lease_token,
      output: { completed: true },
    });
    const blocked = await f.send('schedule.run', { id: schedule.id });
    await db.exec('reset role');
    await db.query("update memberships set role='viewer' where workspace_id=$1 and user_id=$2", [
      f.workspace,
      admin,
    ]);
    expect((await f.runtime('acquire', String(blocked.job_id))).skip).toBe(true);
  });
  it('keeps admitted evidence immutable and prevents changing the kind of a credential', async () => {
    const f = await editorialFixture();
    const job = await f.send('plan.research', { id: f.plan.id, version: 1 });
    await db.exec('reset role');
    await db.query("update source_items set text='Replaced after admission' where id=$1", [
      f.source,
    ]);
    const work = await f.runtime('acquire', String(job.job_id));
    const input = work.input as { _snapshot: { sources: { text: string }[] } };
    expect(input._snapshot.sources[0].text).toBe('Need a CRM');
    await expect(
      f.runtime('channel.save', f.channelId, {
        workspace_id: f.workspace,
        actor_id: admin,
        kind: 'replicate',
        label: 'Wrong type',
        config: {},
        masked_key: 'masked',
        ciphertext: 'mock',
        nonce: 'mock',
        key_version: '1',
      }),
    ).rejects.toThrow('invalid_changes');
  });
  it('deduplicates signed webhook imports and stops them when the credential owner is suspended', async () => {
    const f = await editorialFixture(),
      id = crypto.randomUUID();
    await f.runtime('channel.save', id, {
      workspace_id: f.workspace,
      actor_id: admin,
      kind: 'webhook',
      label: 'Mock webhook',
      config: {},
      masked_key: 'masked',
      ciphertext: 'mock',
      nonce: 'mock',
      key_version: '1',
    });
    const payload = {
      event_id: 'fixture-event-1',
      batch: {
        items: [
          {
            connector_key: 'webhook',
            external_namespace: 'fixture-hook',
            external_id: 'one',
            text: 'Lead from approved source',
            observed_at: new Date().toISOString(),
          },
        ],
      },
    };
    await f.runtime('webhook.ingest', id, payload);
    expect((await f.runtime('webhook.ingest', id, payload)).duplicate).toBe(true);
    await db.exec('reset role');
    await db.query(
      "update memberships set status='suspended' where workspace_id=$1 and user_id=$2",
      [f.workspace, admin],
    );
    await expect(f.runtime('webhook.context', id)).rejects.toThrow('permission_denied');
  });
});

describe('OAuth consent and domain grant authority', () => {
  async function oauth(action: string, id: string, payload: unknown = {}) {
    await serviceIdentity();
    return (
      await db.query<{ result: RowResult }>('select trusted_oauth($1,$2,$3) as result', [
        action,
        id,
        JSON.stringify(payload),
      ])
    ).rows[0].result;
  }
  async function request(digest: string) {
    await oauth('request.create', digest, {
      ip_digest: crypto.randomUUID(),
      client_name: 'Client fixture',
      request: {
        clientId: 'client-fixture',
        redirectUri: 'https://client.example.test/callback',
        resource: 'https://crm.example.test/mcp',
        scope: ['cases:read', 'content:draft'],
        responseType: 'code',
      },
    });
  }
  async function consent(digest: string, workspace: string, scopes: string[]) {
    await identity(admin, 'aal2');
    return (
      await db.query<{ result: RowResult }>('select oauth_consent($1,$2,$3,true) as result', [
        digest,
        workspace,
        scopes,
      ])
    ).rows[0].result;
  }
  it('consumes consent once, rejects extra scopes and immediately blocks revoked domain context', async () => {
    const f = await provision(),
      digest = crypto.randomUUID();
    await request(digest);
    await expect(consent(digest, wb, ['cases:read'])).rejects.toThrow('permission_denied');
    await expect(consent(digest, f.workspace, ['content:approve'])).rejects.toThrow(
      'permission_denied',
    );
    const accepted = await consent(digest, f.workspace, ['content:draft']);
    const g = accepted.grant as { id: string; key_id: string; bot_account_id: string };
    await expect(consent(digest, f.workspace, ['content:draft'])).rejects.toThrow('not_found');
    await oauth('activate', g.id);
    const context = {
      resource: 'https://crm.example.test/mcp',
      client_id: 'client-fixture',
      user_id: admin,
    };
    expect((await oauth('access', g.id, context)).id).toBe(g.id);
    await expect(
      oauth('access', g.id, { ...context, resource: 'https://other.example.test/mcp' }),
    ).rejects.toThrow('unauthorized');
    await expect(
      oauth('access', g.id, { ...context, client_id: 'another-client' }),
    ).rejects.toThrow('unauthorized');
    await identity(b);
    expect((await db.query('select id from oauth_grants where id=$1', [g.id])).rows).toHaveLength(
      0,
    );
    await identity(admin, 'aal2');
    await db.query('select oauth_revoke($1)', [g.id]);
    await expect(oauth('access', g.id, context)).rejects.toThrow('unauthorized');
    await expect(
      db.query("select crm_mutate($1,$2,'bot',$3,'draft.create',$4,$5,$6)", [
        f.workspace,
        g.bot_account_id,
        g.key_id,
        JSON.stringify({ title: 'Blocked', body: 'Blocked', source_ids: [] }),
        crypto.randomUUID(),
        'a'.repeat(64),
      ]),
    ).rejects.toThrow('unauthorized');
  });
  it('blocks already issued context when membership changes and rejects expired consent', async () => {
    const f = await provision(),
      digest = crypto.randomUUID();
    await request(digest);
    const g = (await consent(digest, f.workspace, ['cases:read'])).grant as { id: string };
    await oauth('activate', g.id);
    await db.exec('reset role');
    await db.query(
      "update memberships set status='suspended' where workspace_id=$1 and user_id=$2",
      [f.workspace, admin],
    );
    await expect(
      oauth('access', g.id, {
        resource: 'https://crm.example.test/mcp',
        client_id: 'client-fixture',
        user_id: admin,
      }),
    ).rejects.toThrow('unauthorized');
    const expired = crypto.randomUUID();
    await request(expired);
    await db.exec('reset role');
    await db.query(
      "update private.oauth_requests set expires_at=now()-interval '1 second' where digest=$1",
      [expired],
    );
    const other = await provision();
    await expect(consent(expired, other.workspace, ['cases:read'])).rejects.toThrow('not_found');
  });
});
