import { test, expect, type Page } from '@playwright/test';
import { fixtureSession } from './session';
const ws = '20000000-0000-4000-8000-000000000001';
const pipeline = '30000000-0000-4000-8000-000000000001';
const stage = '40000000-0000-4000-8000-000000000001';
async function crmFixture(page: Page, role = 'operator', pack = 'sales') {
  const { user } = await fixtureSession(page);
  const record: Record<string, unknown> = {
    id: '50000000-0000-4000-8000-000000000001',
    title: 'Cơ hội fixture',
    case_type: pack,
    pipeline_id: pipeline,
    stage_id: stage,
    version: 1,
    tags: [],
    custom_fields: {},
    contact_id: '60000000-0000-4000-8000-000000000001',
    updated_at: new Date().toISOString(),
  };
  const contacts = [{ id: record.contact_id, name: 'Khách fixture', version: 1 }];
  const notes: Record<string, unknown>[] = [],
    activities: Record<string, unknown>[] = [],
    views: Record<string, unknown>[] = [],
    opportunities: Record<string, unknown>[] = [];
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  const catalog: Record<string, Record<string, unknown>[]> = {
    vacancies: [],
    courses: [],
    learners: [],
    cohorts: [],
  };
  const relations: Record<string, Record<string, unknown>[]> = {
    applications: [],
    enrollment_details: [],
    opportunity_details: opportunities,
  };
  const stages = [
    { id: stage, pipeline_id: pipeline, name: 'Mới', position: 0 },
    {
      id: '40000000-0000-4000-8000-000000000002',
      pipeline_id: pipeline,
      name: 'Tư vấn',
      position: 1,
    },
  ];
  let conflict = false;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') {
      const data = route.request().postData() ? route.request().postDataJSON() : {};
      writes.push({ path, data });
      if (path === '/api/v1/cases/' + record.id) {
        if (conflict)
          return route.fulfill({
            status: 409,
            json: {
              error: {
                code: 'version_conflict',
                message: 'Bản ghi đã thay đổi. Vui lòng tải lại.',
              },
            },
          });
        Object.assign(record, data, { version: Number(record.version) + 1 });
      } else if (path === '/api/v1/notes')
        notes.push({ id: 'note-1', ...data, created_at: new Date().toISOString() });
      else if (path === '/api/v1/activities')
        activities.push({ id: 'activity-1', ...data, created_at: new Date().toISOString() });
      else if (path.startsWith('/api/v1/activities/'))
        activities[0].completed_at = data.completed ? new Date().toISOString() : null;
      else if (path === '/api/v1/domain')
        relations[
          data.kind === 'application'
            ? 'applications'
            : data.kind === 'enrollment'
              ? 'enrollment_details'
              : 'opportunity_details'
        ].push({ id: 'relation-1', ...data });
      else if (path.startsWith('/api/v1/catalog/')) {
        const kind = path.split('/').at(-1)!;
        const value = { id: 'catalog-' + kind, ...data, status: 'open' };
        catalog[kind].push(value);
        return route.fulfill({ status: 201, json: value });
      } else if (path === '/api/v1/saved-views') {
        const view = { id: 'view-1', ...data };
        views.push(view);
        return route.fulfill({ status: 201, json: view });
      } else if (path === '/api/v1/cases/bulk')
        Object.assign(record, data.changes, { version: Number(record.version) + 1 });
      return route.fulfill({ json: record });
    }
    if (path === '/api/v1/workspaces')
      return route.fulfill({
        json: {
          data: [
            {
              role,
              workspaces: {
                id: ws,
                name: 'CRM fixture',
                pack_key: pack,
                timezone: 'Asia/Ho_Chi_Minh',
              },
            },
          ],
          platform_admin: false,
        },
      });
    if (path === '/api/v1/team')
      return route.fulfill({
        json: { data: [{ id: user.id, user_id: user.id, email: user.email, role }] },
      });
    if (path === '/api/v1/cases')
      return route.fulfill({ json: { data: [record], next_cursor: null } });
    if (path === '/api/v1/cases/' + record.id)
      return route.fulfill({
        json: {
          record,
          contact: contacts[0],
          notes,
          activities,
          stage_history: [],
          ...relations,
        },
      });
    const table = path.split('/').at(-1);
    const data =
      table === 'contacts'
        ? contacts
        : table === 'stages'
          ? stages
          : table === 'pipelines'
            ? [{ id: pipeline }]
            : table === 'saved_views'
              ? views
              : (catalog[table ?? ''] ?? []);
    return route.fulfill({ json: { data } });
  });
  return {
    record,
    writes,
    activities,
    user,
    conflict: () => {
      conflict = true;
    },
  };
}

test('CRM record saves owner, fields, outcome, notes and timezone-aware follow-up', async ({
  page,
}, info) => {
  const f = await crmFixture(page);
  await page.goto('/crm');
  await page.getByRole('button', { name: 'Cơ hội fixture', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Sửa hồ sơ' }).click();
  await dialog.getByLabel('Tên hồ sơ', { exact: true }).fill('Cơ hội đã cập nhật');
  await dialog.getByRole('combobox', { name: /^Người phụ trách/ }).selectOption(f.user.id);
  await dialog.getByLabel('Nhãn (phân cách bằng dấu phẩy)').fill('Ưu tiên, Tháng 12');
  await dialog.getByLabel('Ngân sách', { exact: true }).fill('5000000');
  await dialog.getByLabel('Sản phẩm / dịch vụ', { exact: true }).first().fill('Dịch vụ fixture');
  await dialog.getByRole('combobox', { name: /^Kết quả/ }).selectOption('won');
  await dialog.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click();
  await expect(dialog.getByText('Phiên bản 2')).toBeVisible();
  expect(f.record.owner_id).toBe(f.user.id);
  expect(f.record.custom_fields).toMatchObject({ budget: 5000000 });
  await dialog
    .getByRole('textbox', { name: 'Ghi chú', exact: true })
    .fill('Đã gọi và xác nhận nhu cầu.');
  await dialog.getByRole('button', { name: 'Lưu ghi chú' }).click();
  await expect(dialog.getByText('Đã gọi và xác nhận nhu cầu.', { exact: true })).toBeVisible();
  await dialog.getByLabel('Nhắc việc', { exact: true }).fill('Gọi lại');
  await dialog.getByLabel('Hạn xử lý (Asia/Ho_Chi_Minh)').fill('2026-12-01T09:30');
  await dialog.getByRole('button', { name: 'Thêm việc', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Hoàn tất', exact: true })).toBeVisible();
  expect(f.activities[0].due_at).toBe('2026-12-01T02:30:00.000Z');
  await dialog.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Mở lại', exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/crm-form-${info.project.name}.png`, fullPage: true });
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByRole('button', { name: 'Xem danh sách' }).click();
  await page.getByRole('checkbox', { name: 'Chọn Cơ hội đã cập nhật', exact: true }).check();
  await page.getByRole('combobox', { name: 'Phụ trách nhóm' }).selectOption('');
  await page.getByRole('button', { name: 'Áp dụng cho 1 hồ sơ' }).click();
  await expect.poll(() => f.record.owner_id).toBeNull();
  await page.getByRole('combobox', { name: 'Nhóm hồ sơ', exact: true }).selectOption('outcome');
  await expect(page.getByRole('heading', { name: 'Thành công', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Tên bộ lọc', exact: true }).fill('Kết quả theo tháng');
  await page.getByRole('button', { name: 'Lưu bộ lọc', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Bộ lọc đã lưu', exact: true })).toHaveValue(
    'view-1',
  );
});

test('concurrent edit keeps the draft visible and requires explicit reload', async ({ page }) => {
  const f = await crmFixture(page);
  f.conflict();
  await page.goto('/crm');
  await page.getByRole('button', { name: 'Cơ hội fixture', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Sửa hồ sơ' }).click();
  await dialog.getByLabel('Tên hồ sơ', { exact: true }).fill('Bản sửa chưa lưu');
  await dialog.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Bản ghi đã thay đổi');
  await expect(dialog.getByLabel('Tên hồ sơ', { exact: true })).toHaveValue('Bản sửa chưa lưu');
  expect(f.record.version).toBe(1);
});
test('contact lookup searches beyond the initial page and keeps the selection when the search changes', async ({
  page,
}) => {
  const f = await crmFixture(page),
    older = { id: '60000000-0000-4000-8000-000000000009', name: 'Older contact' };
  await page.route('**/api/v1/contacts?**', (route) =>
    route.fulfill({
      json: {
        data: new URL(route.request().url()).searchParams.get('q') === 'Older' ? [older] : [],
        next_cursor: null,
      },
    }),
  );
  await page.goto('/crm');
  await page.getByRole('button', { name: 'Tạo hồ sơ', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên hồ sơ', { exact: true }).fill('Older contact case');
  await dialog
    .getByRole('textbox', { name: 'Tìm người liên hệ để chọn', exact: true })
    .fill('Older');
  await dialog.locator('select[name=contact_id]').selectOption(older.id);
  await dialog
    .getByRole('textbox', { name: 'Tìm người liên hệ để chọn', exact: true })
    .fill('No match');
  await expect(dialog.locator('select[name=contact_id]')).toHaveValue(older.id);
  await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect
    .poll(() => f.writes.find((w) => w.path === '/api/v1/cases')?.data.contact_id)
    .toBe(older.id);
});

test('viewer can read CRM but cannot edit, add notes, tasks or bulk update', async ({ page }) => {
  await crmFixture(page, 'viewer');
  await page.goto('/crm');
  await expect(page.getByRole('button', { name: 'Tạo hồ sơ', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Cơ hội fixture', exact: true }).click();
  const dialog = page.getByRole('dialog');
  for (const name of ['Sửa hồ sơ', 'Lưu ghi chú', 'Thêm việc', 'Liên kết hồ sơ'])
    await expect(dialog.getByRole('button', { name, exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByRole('button', { name: 'Xem danh sách' }).click();
  await expect(page.getByRole('button', { name: 'Chọn trang này' })).toHaveCount(0);
});
test('switching accounts clears the previous users private CRM query cache', async ({ page }) => {
  await crmFixture(page);
  let switched = false;
  await page.route('**/api/v1/records/saved_views', (route) =>
    route.fulfill({
      json: {
        data: switched
          ? []
          : [{ id: 'private-owner-view', name: 'Private owner filter', filters: {} }],
      },
    }),
  );
  await page.goto('/crm');
  await expect(page.getByRole('combobox', { name: 'Bộ lọc đã lưu', exact: true })).toContainText(
    'Private owner filter',
  );
  switched = true;
  await page.evaluate(() => {
    const key = 'sb-fixture-auth-token',
      session = JSON.parse(localStorage.getItem(key)!);
    session.user = {
      ...session.user,
      id: '10000000-0000-4000-8000-000000000002',
      email: 'second-fixture@example.com',
    };
    localStorage.setItem(key, JSON.stringify(session));
    const channel = new BroadcastChannel(key);
    channel.postMessage({ event: 'SIGNED_IN', session });
    channel.close();
  });
  await expect(page.getByRole('button', { name: /second-fixture@example.com/ })).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: 'Bộ lọc đã lưu', exact: true }),
  ).not.toContainText('Private owner filter');
});
for (const pack of ['recruitment', 'education'])
  test(pack + ' links its typed domain records through the CRM form', async ({ page }, info) => {
    const f = await crmFixture(page, 'operator', pack);
    await page.goto('/crm');
    await page.getByRole('button', { name: 'Cơ hội fixture', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Thêm danh mục mới', { exact: true }).click();
    if (pack === 'recruitment') {
      await dialog.getByLabel('Tên vị trí mới').fill('Vị trí fixture');
      await dialog.getByRole('button', { name: 'Tạo vị trí', exact: true }).click();
      await dialog
        .getByRole('combobox', { name: /^Vị trí tuyển dụng/ })
        .selectOption('catalog-vacancies');
    } else {
      await dialog.getByLabel('Tên khóa học mới').fill('Khóa học fixture');
      await dialog.getByRole('button', { name: 'Tạo khóa học', exact: true }).click();
      await dialog.getByLabel('Tên học viên mới').fill('Học viên fixture');
      await dialog.getByRole('button', { name: 'Tạo học viên', exact: true }).click();
      const linkForm = dialog
        .locator('form')
        .filter({ has: page.getByRole('button', { name: 'Liên kết hồ sơ', exact: true }) });
      await linkForm.getByRole('combobox', { name: /^Học viên/ }).selectOption('catalog-learners');
      await linkForm.getByRole('combobox', { name: /^Khóa học/ }).selectOption('catalog-courses');
    }
    await dialog.getByRole('button', { name: 'Liên kết hồ sơ', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Liên kết hồ sơ', exact: true })).toHaveCount(
      0,
    );
    expect(f.writes.find((w) => w.path === '/api/v1/domain')?.data.kind).toBe(
      pack === 'recruitment' ? 'application' : 'enrollment',
    );
    await page.screenshot({
      path: `test-results/crm-${pack}-${info.project.name}.png`,
      fullPage: true,
    });
  });
test('CSV reports every row, skips repeated IDs and converts a source into a CRM case', async ({
  page,
}) => {
  await crmFixture(page);
  let imported = false,
    converted = false;
  const source = {
    id: '70000000-0000-4000-8000-000000000001',
    text: 'Nhu cầu fixture',
    connector_key: 'csv',
    observed_at: '2026-11-29T00:00:00Z',
    verification_status: 'declared',
  };
  const signal = {
    id: '80000000-0000-4000-8000-000000000001',
    source_item_id: source.id,
    case_id: null as string | null,
  };
  await page.route('**/api/v1/records/source_items', (route) =>
    route.fulfill({ json: { data: imported ? [source] : [] } }),
  );
  await page.route('**/api/v1/records/signals', (route) =>
    route.fulfill({ json: { data: imported ? [signal] : [] } }),
  );
  await page.route('**/api/v1/signals/batch', (route) => {
    expect(route.request().postDataJSON().items).toHaveLength(1);
    imported = true;
    return route.fulfill({ status: 201, json: { received: 1, duplicates: 0 } });
  });
  await page.route('**/api/v1/signals/*/convert', (route) => {
    expect(route.request().postDataJSON().case_type).toBe('sales');
    converted = true;
    signal.case_id = 'created-case';
    return route.fulfill({ status: 201, json: { id: 'created-case' } });
  });
  await page.goto('/sources');
  await page.getByRole('button', { name: 'Import CSV', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /^Namespace nguồn/ }).fill('fixture-source');
  const file = (rows: string[]) => ({
    name: 'fixture.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('external_id,text,observed_at\n' + rows.join('\n')),
  });
  const badRows = Array.from(
    { length: 12 },
    (_, i) => `${i === 11 ? '' : i + 1},Need ${i + 1},2026-11-29T00:00:00Z`,
  );
  await dialog.locator('input[type=file]').setInputFiles(file(badRows));
  await expect(dialog.getByText('Dòng 13', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Nhập dữ liệu hợp lệ' })).toBeDisabled();
  const report = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Tải báo cáo kiểm tra' }).click();
  expect((await report).suggestedFilename()).toBe('csv-validation.csv');
  await dialog
    .locator('input[type=file]')
    .setInputFiles(file(['1,Need,2026-11-29T00:00:00Z', '1,Duplicate,2026-11-29T00:00:00Z']));
  await dialog.getByRole('button', { name: 'Nhập dữ liệu hợp lệ' }).click();
  await page.getByRole('button', { name: 'Chuyển thành hồ sơ', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên hồ sơ', { exact: true }).fill('Hồ sơ từ CSV');
  await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect.poll(() => converted).toBe(true);
  await expect(page.getByText('Đã chuyển thành hồ sơ', { exact: true })).toBeVisible();
});
