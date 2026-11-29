// Run only against staging. Creates synthetic users without sending email.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHmac } from 'node:crypto';
const url = process.env.SUPABASE_URL,
  anon = process.env.SUPABASE_ANON_KEY,
  service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const origin = process.env.TEST_APP_ORIGIN ?? 'http://127.0.0.1:5173';
if (url !== 'https://aovpjmlrmdsrxjxexexu.supabase.co' || !anon || !service)
  throw new Error('Explicit staging-only credentials required');
const runId = randomUUID().slice(0, 8),
  password = randomBytes(32).toString('base64url');
async function call(path, { token = service, method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(url + path, {
    method,
    headers: {
      apikey: token === service ? service : anon,
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: response.status, data, serverDate: response.headers.get('date') };
}
function ok(response) {
  assert.ok(
    response.status < 300,
    'Supabase operation failed (' +
      response.status +
      '): ' +
      (response.data?.error_code ?? response.data?.msg ?? response.data?.code ?? 'unknown'),
  );
  return response.data;
}
const users = [];
const fixtures = [];
let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
try {
  for (const suffix of ['a', 'b', 'viewer']) {
    const u = ok(
      await call('/auth/v1/admin/users', {
        method: 'POST',
        body: {
          email: `crm-fixture-${runId}-${suffix}@example.com`,
          password,
          email_confirm: true,
        },
      }),
    );
    users.push(u);
  }
  const wa = ok(
    await call('/rest/v1/workspaces', {
      method: 'POST',
      body: { name: `Fixture ${runId} A`, pack_key: 'sales' },
    }),
  )[0];
  const wb = ok(
    await call('/rest/v1/workspaces', {
      method: 'POST',
      body: { name: `Fixture ${runId} B`, pack_key: 'recruitment' },
    }),
  )[0];
  fixtures.push(wa.id, wb.id);
  ok(
    await call('/rest/v1/memberships', {
      method: 'POST',
      body: [
        { workspace_id: wa.id, user_id: users[0].id, role: 'operator' },
        { workspace_id: wb.id, user_id: users[1].id, role: 'owner' },
        { workspace_id: wa.id, user_id: users[2].id, role: 'viewer' },
      ],
    }),
  );
  const contactA = ok(
    await call('/rest/v1/contacts', {
      method: 'POST',
      body: { workspace_id: wa.id, name: 'Synthetic A' },
    }),
  )[0];
  const contactB = ok(
    await call('/rest/v1/contacts', {
      method: 'POST',
      body: { workspace_id: wb.id, name: 'Synthetic B' },
    }),
  )[0];
  const sessions = [];
  for (const user of users) {
    sessions.push(
      ok(
        await call('/auth/v1/token?grant_type=password', {
          method: 'POST',
          token: anon,
          body: { email: user.email, password },
        }),
      ),
    );
  }
  const token = sessions[0].access_token;
  await test('live Auth login returns signed JWT', async () => {
    assert.equal(token.split('.').length, 3);
    assert.equal(sessions[0].user.id, users[0].id);
  });
  await test('one-time recovery link verifies, can set password and cannot be replayed', async () => {
    const link = ok(
      await call('/auth/v1/admin/generate_link', {
        method: 'POST',
        body: { type: 'recovery', email: users[2].email, redirect_to: origin + '/auth/reset' },
      }),
    );
    assert.equal(typeof link.hashed_token, 'string');
    const verified = ok(
      await call('/auth/v1/verify', {
        token: anon,
        method: 'POST',
        body: { type: 'recovery', token_hash: link.hashed_token },
      }),
    );
    assert.equal(verified.user.id, users[2].id);
    ok(
      await call('/auth/v1/user', {
        token: verified.access_token,
        method: 'PUT',
        body: { password: randomBytes(32).toString('base64url') },
      }),
    );
    const replay = await call('/auth/v1/verify', {
      token: anon,
      method: 'POST',
      body: { type: 'recovery', token_hash: link.hashed_token },
    });
    assert.ok(replay.status >= 400);
  });
  await test('direct Data API isolates tenant reads', async () => {
    const records = ok(await call('/rest/v1/contacts?select=id,workspace_id', { token }));
    assert.deepEqual(
      records.map((r) => r.id),
      [contactA.id],
    );
  });
  await test('direct Data API rejects self elevation', async () => {
    const result = await call('/rest/v1/memberships?user_id=eq.' + users[0].id, {
      token,
      method: 'PATCH',
      body: { role: 'owner' },
    });
    assert.equal(result.status, 403);
  });
  await test('cross-tenant relation is rejected by PostgreSQL', async () => {
    const result = await call('/rest/v1/contact_methods', {
      token,
      method: 'POST',
      body: {
        workspace_id: wa.id,
        contact_id: contactB.id,
        kind: 'email',
        value: 'synthetic@example.com',
      },
    });
    assert.equal(result.status, 409);
  });
  await test('viewer cannot insert contacts', async () => {
    const result = await call('/rest/v1/contacts', {
      token: sessions[2].access_token,
      method: 'POST',
      body: { workspace_id: wa.id, name: 'Forbidden' },
    });
    assert.equal(result.status, 403);
  });
  await test('sensitive job/approval writes denied through Data API', async () => {
    for (const table of ['jobs', 'approvals', 'budget_reservations', 'platform_admins']) {
      const result = await call('/rest/v1/' + table, { token, method: 'POST', body: {} });
      assert.equal(result.status, 403);
    }
  });
  await test('RPC rejects caller-selected actor and tenant', async () => {
    const result = await call('/rest/v1/rpc/crm_mutate', {
      token,
      method: 'POST',
      body: {
        p_workspace: wb.id,
        p_actor: users[0].id,
        p_actor_type: 'user',
        p_key_id: null,
        p_action: 'signals.import',
        p_payload: { items: [] },
        p_idempotency_key: 'fixture-key-1',
        p_hash: 'a'.repeat(64),
      },
    });
    assert.ok(result.status >= 400);
    assert.equal(result.data.message, 'permission_denied');
  });
  await test('Hono verifies real JWT and membership', async () => {
    const response = await fetch(origin + '/api/v1/me', {
      headers: { Authorization: 'Bearer ' + token, 'X-Workspace-Id': wa.id },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.workspaceId, wa.id);
    assert.equal(result.actorId, users[0].id);
  });
  await test('Hono rejects JWT from tenant A targeting B', async () => {
    const response = await fetch(origin + '/api/v1/cases', {
      headers: { Authorization: 'Bearer ' + token, 'X-Workspace-Id': wb.id },
    });
    assert.equal(response.status, 403);
  });
  await test('real BOT REST roundtrip, replay and revoke', async () => {
    const ownerToken = sessions[1].access_token;
    const keyResponse = await fetch(origin + '/api/v1/bot-keys', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + ownerToken,
        'X-Workspace-Id': wb.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Fixture BOT ' + runId,
        scopes: ['signals:write', 'cases:read', 'cases:write', 'content:draft', 'jobs:read'],
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      }),
    });
    assert.equal(keyResponse.status, 201);
    const key = await keyResponse.json();
    const botHeaders = {
      Authorization: 'Bearer ' + key.api_key,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'fixture-' + runId,
    };
    const me = await fetch(origin + '/api/v1/me', { headers: botHeaders });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).workspaceId, wb.id);
    const payload = {
      items: [
        {
          connector_key: 'bot',
          external_namespace: 'fixture-' + runId,
          external_id: '1',
          text: 'Synthetic integration fixture; not a live data source.',
          observed_at: new Date().toISOString(),
        },
      ],
    };
    const post = () =>
      fetch(origin + '/api/v1/signals/batch', {
        method: 'POST',
        headers: botHeaders,
        body: JSON.stringify(payload),
      });
    const first = await post();
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    assert.equal(firstBody.received, 1);
    const replay = await post();
    assert.deepEqual(await replay.json(), firstBody);
    const changed = await fetch(origin + '/api/v1/signals/batch', {
      method: 'POST',
      headers: botHeaders,
      body: JSON.stringify({ items: [{ ...payload.items[0], text: 'Different' }] }),
    });
    assert.equal(changed.status, 409);
    const draft = await fetch(origin + '/api/v1/content/drafts', {
      method: 'POST',
      headers: { ...botHeaders, 'Idempotency-Key': 'draft-' + runId },
      body: JSON.stringify({
        title: 'Synthetic draft',
        body: 'Synthetic content for REST verification only.',
        source_ids: [],
      }),
    });
    assert.equal(draft.status, 201);
    const pipeline = ok(
      await call('/rest/v1/pipelines', {
        method: 'POST',
        body: { workspace_id: wb.id, name: 'Fixture pipeline', case_type: 'recruitment' },
      }),
    )[0];
    const stage = ok(
      await call('/rest/v1/stages', {
        method: 'POST',
        body: { workspace_id: wb.id, pipeline_id: pipeline.id, name: 'Potential', position: 0 },
      }),
    )[0];
    const caseResponse = await fetch(origin + '/api/v1/cases', {
      method: 'POST',
      headers: { ...botHeaders, 'Idempotency-Key': 'case-' + runId },
      body: JSON.stringify({
        title: 'Synthetic candidate case',
        pipeline_id: pipeline.id,
        stage_id: stage.id,
        case_type: 'recruitment',
        contact_id: contactB.id,
      }),
    });
    assert.equal(caseResponse.status, 201);
    const createdCase = await caseResponse.json();
    const list = await fetch(origin + '/api/v1/cases', { headers: botHeaders });
    assert.equal(list.status, 200);
    assert.equal((await list.json()).data[0].id, createdCase.id);
    const denied = await fetch(origin + '/api/admin/workspaces', { headers: botHeaders });
    assert.equal(denied.status, 403);
    const revoke = await fetch(origin + '/api/v1/bot-keys/' + key.id + '/revoke', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + ownerToken, 'X-Workspace-Id': wb.id },
    });
    assert.equal(revoke.status, 200);
    const after = await fetch(origin + '/api/v1/me', { headers: botHeaders });
    assert.equal(after.status, 401);
  });
  await test('suspension blocks existing human session in Hono and Data API', async () => {
    ok(
      await call('/rest/v1/memberships?user_id=eq.' + users[0].id, {
        method: 'PATCH',
        body: { status: 'suspended' },
      }),
    );
    assert.deepEqual(ok(await call('/rest/v1/contacts?select=id', { token })), []);
    const response = await fetch(origin + '/api/v1/me', {
      headers: { Authorization: 'Bearer ' + token, 'X-Workspace-Id': wa.id },
    });
    assert.equal(response.status, 403);
  });
  await test('live MFA gate and platform provisioning use verified AAL2', async () => {
    ok(await call('/rest/v1/platform_admins', { method: 'POST', body: { user_id: users[1].id } }));
    const token = sessions[1].access_token;
    const before = await fetch(origin + '/api/admin/workspaces', {
      headers: { Authorization: 'Bearer ' + token },
    });
    assert.equal(before.status, 403);
    const factor = ok(
      await call('/auth/v1/factors', {
        token,
        method: 'POST',
        body: { factor_type: 'totp', friendly_name: 'Synthetic MFA fixture' },
      }),
    );
    const challengeResponse = await call('/auth/v1/factors/' + factor.id + '/challenge', {
      token,
      method: 'POST',
      body: {},
    });
    const challenge = ok(challengeResponse);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bitString = '';
    for (const char of factor.totp.secret.toUpperCase().replace(/=+$/, ''))
      bitString += alphabet.indexOf(char).toString(2).padStart(5, '0');
    const secret = Buffer.from(bitString.match(/.{8}/g).map((bits) => parseInt(bits, 2)));
    const serverNow = challengeResponse.serverDate
      ? Date.parse(challengeResponse.serverDate)
      : Date.now();
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(serverNow / 30000)));
    const hmac = createHmac('sha1', secret).update(counter).digest(),
      offset = hmac[hmac.length - 1] & 15;
    const code = String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
    const verified = ok(
      await call('/auth/v1/factors/' + factor.id + '/verify', {
        token,
        method: 'POST',
        body: { challenge_id: challenge.id, code },
      }),
    );
    const after = await fetch(origin + '/api/admin/workspaces', {
      headers: { Authorization: 'Bearer ' + verified.access_token },
    });
    assert.equal(after.status, 200);
    const created = await fetch(origin + '/api/admin/workspaces', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + verified.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'MFA fixture ' + runId,
        pack_key: 'education',
        timezone: 'Asia/Ho_Chi_Minh',
        self_member: true,
      }),
    });
    assert.equal(created.status, 201);
    const provisioned = await created.json();
    fixtures.push(provisioned.id);
    const headers = {
      Authorization: 'Bearer ' + verified.access_token,
      'Content-Type': 'application/json',
    };
    await test('admin membership, manual activation, replay, quota and suspension on live API', async () => {
      const detailPath = origin + '/api/admin/workspaces/' + provisioned.id;
      const detailResponse = await fetch(detailPath, { headers });
      assert.equal(detailResponse.status, 200);
      const detail = await detailResponse.json();
      assert.ok(detail.members.some((m) => m.user_id === users[1].id && m.role === 'owner'));
      const inviteHeaders = { ...headers, 'Idempotency-Key': 'manual-' + runId };
      const body = JSON.stringify({
        workspace_id: provisioned.id,
        email: users[2].email,
        role: 'operator',
        delivery: 'manual',
      });
      const invited = await fetch(origin + '/api/admin/invites', {
        method: 'POST',
        headers: inviteHeaders,
        body,
      });
      assert.equal(invited.status, 201);
      const invitation = await invited.json();
      const activation = new URL(invitation.activation_url);
      assert.equal(activation.search, '');
      const hash = new URLSearchParams(activation.hash.slice(1));
      assert.equal(hash.get('type'), 'recovery');
      assert.ok(hash.get('token_hash'));
      const replay = await fetch(origin + '/api/admin/invites', {
        method: 'POST',
        headers: inviteHeaders,
        body,
      });
      assert.equal(replay.status, 201);
      assert.equal((await replay.json()).activation_url, null);
      const activated = ok(
        await call('/auth/v1/verify', {
          token: anon,
          method: 'POST',
          body: {
            token_hash: hash.get('token_hash'),
            type: hash.get('type'),
          },
        }),
      );
      assert.equal(activated.user.id, users[2].id);
      const repeatedActivation = await call('/auth/v1/verify', {
        token: anon,
        method: 'POST',
        body: {
          token_hash: hash.get('token_hash'),
          type: hash.get('type'),
        },
      });
      assert.ok(repeatedActivation.status >= 400);
      const quota = await fetch(detailPath, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ monthly_budget_units: 100, max_concurrent_jobs: 2 }),
      });
      assert.equal(quota.status, 200);
      const roleChange = await fetch(detailPath + '/members', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ user_id: users[2].id, role: 'viewer' }),
      });
      assert.equal(roleChange.status, 200);
      const beforeSuspend = await fetch(origin + '/api/v1/me', {
        headers: {
          Authorization: 'Bearer ' + activated.access_token,
          'X-Workspace-Id': provisioned.id,
        },
      });
      assert.equal(beforeSuspend.status, 200);
      assert.equal((await beforeSuspend.json()).role, 'viewer');
      const suspended = await fetch(detailPath + '/members', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ user_id: users[2].id, status: 'suspended' }),
      });
      assert.equal(suspended.status, 200);
      const afterSuspend = await fetch(origin + '/api/v1/me', {
        headers: {
          Authorization: 'Bearer ' + activated.access_token,
          'X-Workspace-Id': provisioned.id,
        },
      });
      assert.equal(afterSuspend.status, 403);
      const final = await (await fetch(detailPath, { headers })).json();
      assert.equal(final.workspace.monthly_budget_units, 100);
      assert.ok(final.audit.some((e) => e.action === 'admin.invitation.complete'));
      assert.ok(final.audit.some((e) => e.action === 'admin.membership.update'));
      assert.ok(!JSON.stringify(final).includes('token_hash'));
    });
  });
  console.log(
    `LIVE STAGING: ${passed} checks passed. Synthetic fixtures run ${runId}; no email sent.`,
  );
} finally {
  // Keep relational fixtures for evidence but suspend them and remove their Auth login capability.
  for (const id of fixtures)
    await call('/rest/v1/workspaces?id=eq.' + id, {
      method: 'PATCH',
      body: { status: 'suspended' },
    });
  for (const user of users)
    await call('/auth/v1/admin/users/' + user.id, {
      method: 'PUT',
      body: { ban_duration: '876000h' },
    });
}
