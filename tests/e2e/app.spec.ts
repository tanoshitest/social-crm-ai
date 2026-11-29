import { test, expect } from '@playwright/test';
test('login fails closed and demo is explicitly read-only', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeVisible();
  await page.getByRole('button', { name: 'Mở bản minh họa' }).click();
  await expect(
    page.getByText('Bản minh họa — dữ liệu mẫu, chỉ xem; chưa kết nối AI, Facebook hoặc BOT.'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mỗi ngày, một kết nối tốt hơn.' })).toBeVisible();
  await page.screenshot({ path: `test-results/overview-${info.project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Hồ sơ CRM', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tạo hồ sơ', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Xem danh sách' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await page.getByRole('textbox', { name: 'Tìm hồ sơ' }).fill('Tư vấn chương trình');
  await expect(page.getByRole('table').getByText('Tư vấn chương trình phù hợp')).toBeVisible();
  await expect(page).toHaveURL(/q=T%C6%B0/);
  await page.getByRole('button', { name: 'Xem Kanban' }).click();
  await page.getByRole('textbox', { name: 'Tìm hồ sơ' }).fill('');
  await page.screenshot({ path: `test-results/crm-${info.project.name}.png`, fullPage: true });
  await page.getByRole('combobox', { name: 'Chọn workspace' }).selectOption('demo-recruitment');
  await expect(page.getByRole('heading', { name: 'Hồ sơ ứng tuyển', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Content Studio', exact: true }).click();
  await page.getByRole('button', { name: 'Mở nội dung' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const horizontal = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(horizontal).toBe(false);
  expect(errors).toEqual([]);
});
test('deep SPA routes and API routes remain distinct', async ({ page, request }) => {
  await page.goto('/demo/integrations');
  await expect(page.getByRole('heading', { name: 'Trung tâm tích hợp' })).toBeVisible();
  const response = await request.get('/api/does-not-exist');
  expect(response.status()).toBe(404);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(response.headers()['cache-control']).toContain('no-store');
  const health = await request.get('/api/health');
  expect((await health.json()).sha).toBeTruthy();
});
