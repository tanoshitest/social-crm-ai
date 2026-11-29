import { test, expect } from '@playwright/test';
test('default invite redirect installs verified session and removes credentials from URL', async ({
  page,
}) => {
  const now = Math.floor(Date.now() / 1000),
    encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const user = {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'fixture@example.com',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const token =
    encode({ alg: 'ES256', typ: 'JWT' }) +
    '.' +
    encode({
      sub: user.id,
      exp: now + 3600,
      iat: now,
      aud: 'authenticated',
      role: 'authenticated',
    }) +
    '.' +
    Buffer.alloc(64).toString('base64url');
  await page.route('**/api/config', (route) =>
    route.fulfill({
      json: {
        supabaseUrl: 'https://fixture.supabase.co',
        supabaseAnonKey: 'fixture-public-key',
        environment: 'test',
        releaseReady: false,
      },
    }),
  );
  await page.route('https://fixture.supabase.co/auth/v1/user', (route) =>
    route.fulfill({ json: user }),
  );
  await page.goto(
    '/auth/callback#' +
      new URLSearchParams({
        access_token: token,
        refresh_token: 'fixture-refresh-token',
        type: 'invite',
      }),
  );
  await expect(page.getByRole('heading', { name: 'Đặt mật khẩu của bạn' })).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/callback$/);
});
test('invitation callback verifies token hash, clears URL and opens password activation', async ({
  page,
}) => {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const user = {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'fixture@example.com',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const token =
    encode({ alg: 'ES256', typ: 'JWT' }) +
    '.' +
    encode({
      sub: user.id,
      exp: now + 3600,
      iat: now,
      aud: 'authenticated',
      role: 'authenticated',
    }) +
    '.' +
    Buffer.alloc(64).toString('base64url');
  await page.route('**/api/config', (route) =>
    route.fulfill({
      json: {
        supabaseUrl: 'https://fixture.supabase.co',
        supabaseAnonKey: 'fixture-public-key',
        environment: 'test',
        releaseReady: false,
      },
    }),
  );
  let verified = false;
  await page.route('https://fixture.supabase.co/auth/v1/verify', async (route) => {
    const body = route.request().postDataJSON() as { token_hash: string; type: string };
    expect(body.token_hash).toBe('fixture-one-time-hash');
    expect(body.type).toBe('invite');
    verified = true;
    await route.fulfill({
      json: {
        access_token: token,
        refresh_token: 'fixture-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        user,
      },
    });
  });
  await page.route('https://fixture.supabase.co/auth/v1/user', (route) =>
    route.fulfill({ json: user }),
  );
  await page.goto('/auth/callback#token_hash=fixture-one-time-hash&type=invite');
  await expect(page.getByRole('heading', { name: 'Đặt mật khẩu của bạn' })).toBeVisible();
  expect(verified).toBe(true);
  await expect(page).toHaveURL(/\/auth\/callback$/);
});
test('expired invitation fails clearly without retaining token in URL', async ({ page }) => {
  await page.route('**/api/config', (route) =>
    route.fulfill({
      json: {
        supabaseUrl: 'https://fixture.supabase.co',
        supabaseAnonKey: 'fixture-public-key',
        environment: 'test',
        releaseReady: false,
      },
    }),
  );
  await page.route('https://fixture.supabase.co/auth/v1/verify', (route) =>
    route.fulfill({
      status: 403,
      json: { code: 403, error_code: 'otp_expired', msg: 'Expired fixture' },
    }),
  );
  await page.goto('/auth/callback?token_hash=expired-fixture&type=invite');
  await expect(page.getByRole('alert')).toContainText(
    'Đường dẫn kích hoạt không hợp lệ hoặc đã hết hạn.',
  );
  await expect(page).toHaveURL(/\/auth\/callback$/);
});
