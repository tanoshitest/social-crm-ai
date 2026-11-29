import { chromium, expect } from '@playwright/test';
import resources from '../../deploy/resources.json' with { type: 'json' };
export async function verifyPrivateMedia(origin, session, workspace) {
  if (origin !== resources.staging.origin) throw new Error('Staging-only media browser gate');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(
      ({ session, workspace, key }) => {
        localStorage.setItem(key, JSON.stringify(session));
        localStorage.setItem('crm.workspace.' + session.user.id, workspace);
      },
      { session, workspace, key: 'sb-' + resources.staging.supabase_ref + '-auth-token' },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(origin + '/automation');
    await page.getByRole('button', { name: 'Thư viện ảnh/video', exact: true }).click();
    const image = page.getByRole('img', { name: 'synthetic.png', exact: true });
    await expect(image).toBeVisible();
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
    await expect(image).toHaveAttribute('src', /^blob:/);
    console.log(
      'PASS live browser renders authenticated private R2 preview under the static SPA CSP',
    );
  } finally {
    await browser.close();
  }
}
