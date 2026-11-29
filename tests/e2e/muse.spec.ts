import { test, expect, type Page } from '@playwright/test';
import { fixtureSession } from './session';
const workspace = '20000000-0000-4000-8000-000000000001',
  connection = '30000000-0000-4000-8000-000000000001';
const source = '40000000-0000-4000-8000-000000000001';
async function fixture(page: Page) {
  await fixtureSession(page);
  const keys: Record<string, unknown>[] = [],
    writes: { path: string; body: Record<string, unknown>; key: string | null }[] = [];
  const analysis = {
    id: '50000000-0000-4000-8000-000000000001',
    model: 'mock',
    prompt_version: 'source-analysis-v1',
    result: {
      summary: 'Kết quả fixture cần xác minh',
      leads: [
        {
          source_id: source,
          title: 'Nhu cầu CRM fixture',
          need: 'CRM',
          score: 75,
          reason: 'Nguồn đề cập CRM',
        },
      ],
      topics: [{ name: 'CRM', summary: 'Chủ đề trong nguồn', source_ids: [source] }],
      drafts: [
        {
          title: 'Bản nháp fixture',
          body: 'Nội dung cần duyệt',
          source_ids: [source],
          fact_references: [],
        },
      ],
    },
  };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') {
      const body = route.request().postDataJSON();
      writes.push({ path, body, key: route.request().headers()['idempotency-key'] ?? null });
      if (path === '/api/v1/bot-keys') {
        const key = {
          id: 'key-1',
          bot_account_id: 'bot-1',
          prefix: 'crm_fixture',
          scopes: body.scopes,
          expires_at: body.expires_at,
        };
        keys.push(key);
        return route.fulfill({
          status: 201,
          json: { ...key, api_key: 'crm_fixture_secret_shown_once' },
        });
      }
      if (path === '/api/v1/analyses')
        return route.fulfill({ status: 202, json: { job_id: 'job-fixture', status: 'queued' } });
      return route.fulfill({ json: { id: 'created-fixture' } });
    }
    if (path === '/api/v1/workspaces')
      return route.fulfill({
        json: {
          data: [
            {
              role: 'owner',
              workspaces: {
                id: workspace,
                name: 'Muse fixture',
                pack_key: 'sales',
                timezone: 'Asia/Ho_Chi_Minh',
              },
            },
          ],
          platform_admin: false,
        },
      });
    const table = path.split('/').at(-1);
    const rows =
      table === 'bot-keys'
        ? keys
        : table === 'provider_connections'
          ? [{ id: connection, label: 'OpenAI fixture', model: 'mock', status: 'VERIFIED' }]
          : table === 'source_items'
            ? [
                {
                  id: source,
                  text: 'Nguồn Muse fixture',
                  source_url: 'https://example.test/post',
                  observed_at: new Date().toISOString(),
                },
              ]
            : table === 'source_analyses'
              ? [analysis]
              : table === 'signals'
                ? [{ id: 'signal-fixture', source_item_id: source, status: 'new' }]
                : table === 'stages'
                  ? [
                      {
                        id: 'stage-fixture',
                        pipeline_id: 'pipeline-fixture',
                        name: 'Mới',
                        position: 0,
                      },
                    ]
                  : table === 'pipelines'
                    ? [{ id: 'pipeline-fixture' }]
                    : [];
    return route.fulfill({ json: { data: rows } });
  });
  return { writes, keys };
}
test('Muse key presets only necessary scopes and raw key disappears after dismissal/reload', async ({
  page,
}, info) => {
  const f = await fixture(page);
  await page.goto('/developer');
  await page.getByRole('button', { name: 'Tạo API key cho Muse', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Tên BOT', { exact: true })).toHaveValue('Muse');
  for (const scope of ['signals:write', 'jobs:create', 'jobs:read'])
    await expect(dialog.getByRole('checkbox', { name: scope, exact: true })).toBeChecked();
  await expect(
    dialog.getByRole('checkbox', { name: 'cases:write', exact: true }),
  ).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect(page.locator('.issued-key')).toHaveText('crm_fixture_secret_shown_once');
  expect(f.writes[0].body.scopes).toEqual(['signals:write', 'jobs:create', 'jobs:read']);
  await page.getByRole('button', { name: 'Tôi đã lưu key', exact: true }).click();
  await expect(page.locator('.issued-key')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kết nối Muse → CRM → OpenAI' })).toBeVisible();
  await expect(page.getByText('crm_fixture_secret_shown_once')).toHaveCount(0);
  await page.screenshot({
    path: `test-results/muse-setup-${info.project.name}.png`,
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
test('Muse automation requires explicit connection selection and spending consent', async ({
  page,
}) => {
  const f = await fixture(page);
  f.keys.push({
    id: 'key-1',
    bot_account_id: 'bot-1',
    prefix: 'crm_fixture',
    expires_at: new Date(Date.now() + 86400000).toISOString(),
  });
  await page.goto('/developer');
  await expect(page.getByRole('button', { name: 'Lưu cấu hình Muse', exact: true })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: /Cho phép BOT này/ })).not.toBeChecked();
  await expect(
    page.getByRole('combobox', { name: 'BOT nhận dữ liệu Muse', exact: true }),
  ).toHaveValue('bot-1');
  await page
    .getByRole('combobox', { name: 'OpenAI cho Muse', exact: true })
    .selectOption(connection);
  await page.getByRole('checkbox', { name: /Cho phép BOT này/ }).check();
  await page.getByRole('button', { name: 'Lưu cấu hình Muse', exact: true }).click();
  await expect.poll(() => f.writes.length).toBe(1);
  expect(f.writes[0]).toMatchObject({
    path: '/api/v1/processing-policy',
    body: { bot_account_id: 'bot-1', provider_connection_id: connection, enabled: true },
  });
});
test('analysis keeps human review for case conversion and saves a draft with stable idempotency', async ({
  page,
}, info) => {
  const f = await fixture(page);
  await page.goto('/sources');
  await page
    .getByRole('combobox', { name: 'Key OpenAI phân tích nguồn', exact: true })
    .selectOption(connection);
  await page.getByRole('checkbox', { name: 'Nguồn Muse fixture', exact: true }).check();
  await page.getByRole('button', { name: 'Gửi phân tích có tính usage', exact: true }).click();
  await expect.poll(() => f.writes.some((w) => w.path === '/api/v1/analyses')).toBe(true);
  expect(f.writes.find((w) => w.path === '/api/v1/analyses')?.body.source_ids).toEqual([source]);
  await page.getByRole('button', { name: 'Tạo hồ sơ từ đề xuất', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Tên hồ sơ', { exact: true })).toHaveValue(
    'Nhu cầu CRM fixture',
  );
  expect(f.writes.some((w) => w.path === '/api/v1/cases')).toBe(false);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lưu vào Content Studio', exact: true }).click();
  await expect.poll(() => f.writes.some((w) => w.path === '/api/v1/content/drafts')).toBe(true);
  const draft = f.writes.find((w) => w.path === '/api/v1/content/drafts');
  expect(draft?.body).toMatchObject({ title: 'Bản nháp fixture', source_ids: [source] });
  expect(draft?.key).toBe('analysis:50000000-0000-4000-8000-000000000001:draft:0');
  await page.screenshot({
    path: `test-results/muse-analysis-${info.project.name}.png`,
    fullPage: true,
  });
});
