import { test, expect, type Page } from '@playwright/test';
import { fixtureSession } from './session';
const ws = '20000000-0000-4000-8000-000000000001',
  id = '30000000-0000-4000-8000-000000000001',
  source = '40000000-0000-4000-8000-000000000001',
  channel = '50000000-0000-4000-8000-000000000001',
  connection = '60000000-0000-4000-8000-000000000001';
async function fixture(page: Page, role = 'owner') {
  await fixtureSession(page);
  const p: Record<string, unknown> = {
    id,
    title: 'Kế hoạch fixture',
    goal: 'Chăm sóc nhu cầu CRM',
    status: 'draft',
    version: 1,
    topic: null,
    quality: null,
    content_item_id: null,
    target_connection_id: null,
  };
  const versions: Record<string, unknown>[] = [],
    writes: { path: string; body: Record<string, unknown>; key: string | undefined }[] = [];
  const state: Record<string, Record<string, unknown>[]> = {
    channel_connections: [
      {
        id: channel,
        label: 'Page fixture',
        kind: 'meta_page',
        status: 'VERIFIED',
        masked_key: '••••1234',
        config: { page_id: '123', graph_version: 'v27.0' },
      },
    ],
    marketing_plans: [p],
    media_assets: [],
    source_watches: [],
    marketing_schedules: [],
    marketing_approvals: [],
    content_measurements: [],
    trend_evaluations: [],
    jobs: [],
  };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      writes.push({ path, body, key: route.request().headers()['idempotency-key'] });
      if (path === '/api/v1/marketing/channels') {
        state.channel_connections.push({
          id: 'channel-new',
          label: body.label,
          kind: body.kind,
          status: 'UNVERIFIED',
          masked_key: '••••once',
          config: body.config,
        });
        return route.fulfill({ status: 201, json: state.channel_connections.at(-1) });
      }
      if (path === '/api/v1/marketing/commands') {
        if (body.action === 'plan.research')
          Object.assign(p, {
            status: 'awaiting_topic',
            version: 2,
            topic: {
              title: 'Nhu cầu CRM',
              angle: 'Góc nhìn có nguồn',
              audience: 'Khách fixture',
              evidence: [{ source_id: source, quote: 'Nguồn fixture nói về CRM' }],
              missing_facts: [],
            },
          });
        if (body.action === 'plan.approve_topic') p.status = 'topic_approved';
        if (body.action === 'plan.write') {
          Object.assign(p, { status: 'review', version: 3, content_item_id: 'content-fixture' });
          versions.push({
            id: 'version-fixture',
            content_item_id: 'content-fixture',
            version: 1,
            body: 'Bản nháp có nguồn, chờ người duyệt.',
          });
        }
        if (body.action === 'plan.check')
          p.quality = {
            claims: [],
            risks: [],
            deterministic: { scope: 'workspace corpus only' },
            body_checksum: 'fixture',
          };
        if (body.action === 'plan.approve_publish') {
          p.status = 'approved';
          p.target_connection_id = channel;
        }
        if (body.action === 'plan.schedule') p.status = 'scheduled';
        return route.fulfill({ json: { ...p } });
      }
      return route.fulfill({ json: { id: 'fixture' } });
    }
    if (path === '/api/v1/workspaces')
      return route.fulfill({
        json: {
          data: [
            {
              role,
              workspaces: {
                id: ws,
                name: 'Marketing fixture',
                pack_key: 'sales',
                timezone: 'Asia/Ho_Chi_Minh',
              },
            },
          ],
          platform_admin: false,
        },
      });
    if (path === '/api/v1/marketing') return route.fulfill({ json: state });
    if (path === '/api/v1/marketing/plans/' + id)
      return route.fulfill({
        json: {
          plan: p,
          versions,
          sources: [
            {
              id: source,
              text: 'Nguồn fixture nói về CRM',
              source_url: 'https://example.test/source',
            },
          ],
        },
      });
    const table = path.split('/').at(-1);
    return route.fulfill({
      json: {
        data:
          table === 'source_items'
            ? [{ id: source, text: 'Nguồn fixture nói về CRM' }]
            : table === 'provider_connections'
              ? [{ id: connection, label: 'OpenAI fixture', status: 'VERIFIED' }]
              : table === 'brand_profiles'
                ? [{ id: 'brand-fixture', name: 'Brand fixture' }]
                : [],
      },
    });
  });
  return { p, state, writes, versions };
}
test('OAuth consent shows client, workspace and scopes, requires explicit approval and supports denial', async ({
  page,
}) => {
  await fixture(page);
  await page.route('**/api/v1/oauth/requests/*', (route) =>
    route.fulfill({
      json: {
        client_name: 'OAuth fixture client',
        client_id: 'fixture-client',
        redirect_uri: 'https://client.example.test/callback',
        resource: 'https://crm.example.test/mcp',
        scopes: ['cases:read', 'content:draft'],
        expires_at: '2026-11-29T00:00:00Z',
      },
    }),
  );
  let consent: Record<string, unknown> | undefined;
  await page.route('**/api/v1/oauth/consent', (route) => {
    consent = route.request().postDataJSON();
    return route.fulfill({ json: { denied: true } });
  });
  await page.goto('/oauth/consent?request=' + 'a'.repeat(64));
  await expect(
    page.getByRole('heading', { name: 'Cho phép OAuth fixture client truy cập CRM?' }),
  ).toBeVisible();
  await expect(
    page.getByText('https://client.example.test/callback', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đồng ý cấp quyền' })).toBeDisabled();
  await page.getByLabel('cases:read', { exact: true }).check();
  await expect(page.getByRole('button', { name: 'Đồng ý cấp quyền' })).toBeEnabled();
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã từ chối');
  expect(consent).toEqual({ nonce: 'a'.repeat(64), approve: false, scopes: ['cases:read'] });
});
test('marketing requires topic approval, quality review and final Page approval before scheduling', async ({
  page,
}, info) => {
  const f = await fixture(page);
  await page.goto('/automation');
  await page.getByRole('button', { name: 'Kế hoạch fixture', exact: false }).click();
  await expect(
    page.getByRole('button', { name: '3. Viết bài · dùng AI', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '1. Nghiên cứu chủ đề · dùng AI', exact: true }).click();
  await expect(page.getByText('Góc nhìn có nguồn', { exact: true })).toBeVisible();
  expect(f.writes).toHaveLength(1);
  await expect(
    page.getByRole('button', { name: '3. Viết bài · dùng AI', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '2. Duyệt chủ đề', exact: true }).click();
  await page.getByRole('button', { name: '3. Viết bài · dùng AI', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Biên tập bài marketing', exact: true }),
  ).toHaveValue('Bản nháp có nguồn, chờ người duyệt.');
  const final = page.getByRole('button', { name: 'Duyệt đúng phiên bản / Page', exact: true });
  await expect(final).toBeDisabled();
  await page
    .getByRole('button', { name: '4. Kiểm tra claim & trùng · dùng AI', exact: true })
    .click();
  await expect(page.getByText('workspace corpus only', { exact: false })).toBeVisible();
  await expect(final).toBeDisabled();
  await page.getByRole('checkbox', { name: /Tôi đã kiểm tra nội dung/ }).check();
  await page.getByRole('combobox', { name: 'Page nhận bài', exact: true }).selectOption(channel);
  await final.click();
  await page.getByLabel('Thời gian đăng marketing', { exact: true }).fill('2026-12-01T09:30');
  await page.getByRole('button', { name: 'Hẹn đăng Page', exact: true }).click();
  await expect.poll(() => f.writes.some((w) => w.body.action === 'plan.schedule')).toBe(true);
  const schedule = f.writes.find((w) => w.body.action === 'plan.schedule')!;
  expect(schedule.body.run_at).toBe('2026-12-01T02:30:00.000Z');
  expect(schedule.body.channel_id).toBe(channel);
  expect(schedule.body.version).toBe(3);
  expect(f.writes.map((w) => w.body.action)).toEqual([
    'plan.research',
    'plan.approve_topic',
    'plan.write',
    'plan.check',
    'plan.approve_publish',
    'plan.schedule',
  ]);
  expect(f.writes.every((w) => !!w.key)).toBe(true);
  await page.screenshot({
    path: `test-results/marketing-editor-${info.project.name}.png`,
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
test('viewer sees marketing records but cannot run AI, approve, create or schedule', async ({
  page,
}) => {
  const f = await fixture(page, 'viewer');
  await page.goto('/automation');
  await expect(page.getByRole('button', { name: 'Tạo kế hoạch', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Kế hoạch fixture', exact: false }).click();
  await expect(
    page.getByRole('button', { name: '1. Nghiên cứu chủ đề · dùng AI', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Lịch & automation', exact: true }).click();
  await page.getByText('Thêm lịch tự động', { exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Lưu lịch marketing', exact: true }),
  ).toBeDisabled();
  expect(f.writes).toHaveLength(0);
});
test('Page credential is cleared after saving and only masked metadata remains', async ({
  page,
}, info) => {
  const f = await fixture(page);
  await page.goto('/integrations');
  await page.getByText('Thêm kết nối marketing', { exact: true }).click();
  const form = page
    .locator('form')
    .filter({ has: page.getByRole('textbox', { name: 'Secret kết nối marketing', exact: true }) });
  await form.getByLabel('Tên kết nối', { exact: true }).fill('Page mới fixture');
  await form.getByLabel('Page ID', { exact: true }).fill('123');
  await form.getByLabel('Graph API version', { exact: true }).fill('v27.0');
  const secret = 'fixture-secret-never-retained-in-ui';
  await form.getByRole('textbox', { name: 'Secret kết nối marketing', exact: true }).fill(secret);
  await form.getByRole('button', { name: 'Lưu kết nối riêng', exact: true }).click();
  await expect(page.getByText('Page mới fixture', { exact: true })).toBeVisible();
  await expect(
    form.getByRole('textbox', { name: 'Secret kết nối marketing', exact: true }),
  ).toHaveValue('');
  expect(f.writes.find((w) => w.path === '/api/v1/marketing/channels')?.body).toMatchObject({
    kind: 'meta_page',
    secret,
    config: { page_id: '123', graph_version: 'v27.0' },
  });
  await expect(page.getByText(secret, { exact: true })).toHaveCount(0);
  await page.screenshot({
    path: `test-results/marketing-integrations-${info.project.name}.png`,
    fullPage: true,
  });
});
