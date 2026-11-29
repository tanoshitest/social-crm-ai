import type { Page } from '@playwright/test';

// Browser-only fixtures. Real JWT/Auth/RLS are exercised separately on staging.
export async function fixtureSession(page: Page, aal: 'aal1' | 'aal2' = 'aal2') {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'fixture@example.com',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
    factors: [{ id: 'factor-fixture', factor_type: 'totp', status: 'verified' }],
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token =
    encode({ alg: 'ES256', typ: 'JWT' }) +
    '.' +
    encode({
      sub: user.id,
      exp: now + 3600,
      iat: now,
      aal,
      aud: 'authenticated',
      role: 'authenticated',
    }) +
    '.' +
    Buffer.alloc(64).toString('base64url');
  await page.addInitScript(
    ({ token, user }) => {
      localStorage.setItem(
        'sb-fixture-auth-token',
        JSON.stringify({
          access_token: token,
          refresh_token: 'fixture-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          token_type: 'bearer',
          user,
        }),
      );
    },
    { token, user },
  );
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
  return { user, token };
}
