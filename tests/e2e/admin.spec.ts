import { test, expect } from '@playwright/test';
import { fixtureSession } from './session';

test('AAL1 admin sees MFA guidance without fetching protected workspace data', async ({ page }) => {
  await fixtureSession(page, 'aal1');
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill({ json: { data: [], platform_admin: true } }),
  );
  let adminRequests = 0;
  await page.route('**/api/admin/**', (route) => {
    adminRequests++;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.goto('/admin');
  await expect(page.getByRole('button', { name: 'Thiết lập hoặc xác thực MFA' })).toBeVisible();
  await expect(
    page.getByText('Hoàn tất xác thực hai bước ở phía trên', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo workspace', exact: true })).toBeDisabled();
  await expect(page.getByText('Không thể tải dữ liệu')).toHaveCount(0);
  expect(adminRequests).toBe(0);
});

test('verified admin edits membership and limits and receives a one-time manual invitation', async ({
  page,
}, info) => {
  const { user } = await fixtureSession(page);
  const ws = {
    id: '20000000-0000-4000-8000-000000000001',
    name: 'Workspace fixture',
    pack_key: 'sales',
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'active',
    monthly_budget_units: 1000,
    max_concurrent_jobs: 1,
  };
  const member = { user_id: user.id, email: user.email, role: 'operator', status: 'active' };
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill({
      json: {
        data: [{ workspace_id: ws.id, role: 'owner', workspaces: ws }],
        platform_admin: true,
      },
    }),
  );
  await page.route('**/api/v1/records/**', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/admin/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') {
      const data = route.request().postDataJSON();
      writes.push({ path, data });
      if (path.endsWith('/members')) Object.assign(member, data);
      else if (path.endsWith('/invites'))
        return route.fulfill({
          status: 201,
          json: {
            activation_url:
              'https://fixture.example/auth/callback#token_hash=fixture-only&type=invite',
          },
        });
      else Object.assign(ws, data);
      return route.fulfill({ json: {} });
    }
    return route.fulfill({
      json: path.endsWith('/' + ws.id)
        ? { workspace: ws, members: [member], invitations: [], audit: [] }
        : { data: [ws] },
    });
  });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Workspaces & tài khoản' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Chọn workspace' })).toContainText(
    'Quản trị nền tảng',
  );
  await page.getByRole('button', { name: 'Thành viên & cài đặt' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Vai trò ' + user.email }).selectOption('viewer');
  await expect.poll(() => member.role).toBe('viewer');
  await dialog.getByRole('button', { name: 'Khóa truy cập' }).click();
  await expect(dialog.getByRole('button', { name: 'Mở truy cập' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Hạn mức & trạng thái' }).click();
  await dialog.getByLabel('Hạn mức usage ứng dụng / tháng').fill('500');
  await dialog.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await expect.poll(() => ws.monthly_budget_units).toBe(500);
  await dialog.getByRole('button', { name: 'Cấp tài khoản', exact: true }).click();
  const invite = dialog
    .locator('form')
    .filter({ has: page.getByRole('button', { name: 'Tạo lời mời' }) });
  await invite.getByLabel('Email người nhận').fill('recipient@example.com');
  await invite.getByRole('button', { name: 'Tạo lời mời' }).click();
  await expect(dialog.getByRole('link', { name: 'Mở link' })).toHaveAttribute(
    'href',
    /#token_hash=fixture-only/,
  );
  expect(writes.find((w) => w.path.endsWith('/invites'))?.data.delivery).toBe('manual');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('fixture-only');
  await page.screenshot({ path: `test-results/admin-${info.project.name}.png`, fullPage: true });
});
test('creating an owned workspace opens CRM and preserves platform administration access', async ({
  page,
}) => {
  await fixtureSession(page);
  let created = false;
  const ws = {
    id: '20000000-0000-4000-8000-000000000002',
    name: 'Workspace của tôi',
    pack_key: 'sales',
    timezone: 'Asia/Ho_Chi_Minh',
  };
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill({
      json: { data: created ? [{ role: 'owner', workspaces: ws }] : [], platform_admin: true },
    }),
  );
  await page.route('**/api/admin/workspaces', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON().self_member).toBe(true);
      created = true;
      return route.fulfill({ status: 201, json: { ...ws, self_member: true } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.route('**/api/v1/records/**', (route) => route.fulfill({ json: { data: [] } }));
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Tạo workspace', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên workspace').fill(ws.name);
  await dialog.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(page.getByRole('heading', { name: 'Mỗi ngày, một kết nối tốt hơn.' })).toBeVisible();
  const switcher = page.getByRole('combobox', { name: 'Chọn workspace' });
  await expect(switcher).toHaveValue(ws.id);
  await expect(switcher).toContainText('Quản trị nền tảng');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Chọn workspace' })).toHaveValue(ws.id);
  await expect(page.getByRole('heading', { name: 'Mỗi ngày, một kết nối tốt hơn.' })).toBeVisible();
});
