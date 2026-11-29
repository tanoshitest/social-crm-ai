import { chromium, expect } from '@playwright/test';
import resources from '../../deploy/resources.json' with { type: 'json' };

export async function verifyBrowserCrm(origin, session, runId, fixtures, viewerSession) {
  if (
    origin !== resources.staging.origin ||
    resources.staging.supabase_ref === resources.production.supabase_ref
  )
    throw new Error('Live browser fixtures are restricted to staging');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    // Supabase issued this session after real password login and fixture MFA verification.
    // It stays in this disposable browser context and is never printed or written to disk.
    const storageKey = 'sb-' + resources.staging.supabase_ref + '-auth-token';
    await context.addInitScript(
      ({ value, key }) => {
        localStorage.setItem(key, JSON.stringify(value));
      },
      { value: session, key: storageKey },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(origin + '/admin');
    await page.getByRole('button', { name: 'Tạo workspace', exact: true }).first().click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên workspace').fill('Browser fixture ' + runId);
    await dialog.locator('select[name=pack_key]').selectOption('sales');
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === '/api/admin/workspaces' && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
    const result = await created;
    if (result.status() !== 201) throw new Error('Browser workspace provisioning failed');
    const workspace = await result.json();
    fixtures.push(workspace.id);
    await expect(page.getByRole('combobox', { name: 'Chọn workspace' })).toHaveValue(workspace.id);
    await page.getByRole('button', { name: 'Danh bạ', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo liên hệ', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Họ và tên').fill('Browser contact ' + runId);
    const contactResponse = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/v1/contacts' && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
    const contactResult = await contactResponse;
    if (contactResult.status() !== 201) throw new Error('Browser contact creation failed');
    const contact = await contactResult.json();
    await page.getByRole('button', { name: 'Hồ sơ CRM', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo hồ sơ', exact: true }).click();
    dialog = page.getByRole('dialog');
    const title = 'Browser CRM ' + runId;
    await dialog.getByLabel('Tên hồ sơ', { exact: true }).fill(title);
    await dialog.locator('select[name=contact_id]').selectOption(contact.id);
    await dialog.getByLabel('Ngân sách', { exact: true }).fill('1000');
    await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
    await page.getByRole('button', { name: title, exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Sửa hồ sơ', exact: true }).click();
    await dialog.getByRole('combobox', { name: /^Người phụ trách/ }).selectOption(session.user.id);
    await dialog.getByLabel('Nhãn (phân cách bằng dấu phẩy)').fill('browser-fixture');
    await dialog.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click();
    await expect(dialog.getByText('Phiên bản 2', { exact: true })).toBeVisible();
    await dialog
      .getByRole('textbox', { name: 'Ghi chú', exact: true })
      .fill('Browser note ' + runId);
    await dialog.getByRole('button', { name: 'Lưu ghi chú', exact: true }).click();
    await expect(dialog.getByText('Browser note ' + runId, { exact: true })).toBeVisible();
    await dialog.getByLabel('Nhắc việc', { exact: true }).fill('Browser follow-up');
    await dialog.getByLabel('Hạn xử lý (Asia/Ho_Chi_Minh)').fill('2026-12-01T09:30');
    await dialog.getByRole('button', { name: 'Thêm việc', exact: true }).click();
    await dialog.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Mở lại', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Chọn workspace' })).toHaveValue(workspace.id);
    await page.getByRole('button', { name: title, exact: true }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByText('browser-fixture', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Browser note ' + runId, { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Mở lại', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/live-crm-staging.png', fullPage: true });
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    const privateView = 'Private owner filter ' + runId;
    await page.getByRole('textbox', { name: 'Tên bộ lọc', exact: true }).fill(privateView);
    await page.getByRole('button', { name: 'Lưu bộ lọc', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Bộ lọc đã lưu', exact: true })).toContainText(
      privateView,
    );
    const membership = await fetch(origin + '/api/admin/workspaces/' + workspace.id + '/members', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_id: viewerSession.user.id, role: 'viewer' }),
    });
    if (!membership.ok) throw new Error('Browser viewer provisioning failed');
    // Real Auth-issued second session, same workspace. Verify the SPA clears actor-specific caches.
    await page.evaluate(
      ({ viewerSession, workspaceId, key }) => {
        localStorage.setItem(key, JSON.stringify(viewerSession));
        localStorage.setItem('crm.workspace.' + viewerSession.user.id, workspaceId);
        const channel = new BroadcastChannel(key);
        channel.postMessage({ event: 'SIGNED_IN', session: viewerSession });
        channel.close();
      },
      { viewerSession, workspaceId: workspace.id, key: storageKey },
    );
    await expect(page.getByRole('button', { name: 'Tạo hồ sơ', exact: true })).toBeDisabled();
    await expect(
      page.getByRole('combobox', { name: 'Bộ lọc đã lưu', exact: true }),
    ).not.toContainText(privateView);
  } finally {
    await browser.close();
  }
}
