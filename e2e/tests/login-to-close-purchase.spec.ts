import { test, expect } from '@playwright/test';

/**
 * PRECONDITION: Local D1 has been migrated and seeded with `pnpm db:migrate:local && pnpm db:seed:local`
 * so that user `ceo`/`ChangeMe123` exists.
 *
 * NOTE: The app uses TanStack Router with React state for auth. On initial login, the navigate()
 * call in LoginPage races with the React state update for setUser(). The workaround used here
 * is to wait for the login API response, then explicitly navigate to /change-password via
 * page.goto(), which triggers a fresh load of AuthProvider and correctly picks up the cookie.
 */

const CEO = 'ceo';
const CEO_PASS_INITIAL = 'ChangeMe123';
const CEO_PASS_NEW = 'NewCeoPass1';

test('full happy path: login → create users → create lead → accept → close purchase', async ({
  page,
  request,
}) => {
  // 1. Log in as CEO (forced change password)
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(CEO);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(CEO_PASS_INITIAL);

  // Wait for login response before navigating
  const [loginRes] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đăng nhập/i }).click(),
  ]);
  expect(loginRes.status()).toBe(200);

  // Navigate directly — SPA route-guard races with React state, goto() reloads AuthProvider
  await page.goto('/change-password');
  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel('Mật khẩu hiện tại').fill(CEO_PASS_INITIAL);
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(CEO_PASS_NEW);
  await page.getByLabel('Xác nhận mật khẩu mới').fill(CEO_PASS_NEW);

  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/change-password') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đổi mật khẩu/i }).click(),
  ]);

  await page.goto('/');
  await expect(page).toHaveURL('/');

  // 2. Create marketing + sale users via API using cookie from browser
  const cookies = await page.context().cookies();
  const authCookie = cookies.find((c) => c.name === 'auth');
  if (!authCookie) throw new Error('auth cookie missing after login');
  const cookieHeader = `auth=${authCookie.value}`;

  const mktRes = await request.post('http://localhost:8787/api/v1/users', {
    headers: { Cookie: cookieHeader, 'content-type': 'application/json' },
    data: {
      username: 'mkt.e2e',
      password: 'MktPass123',
      fullName: 'MKT E2E',
      displayName: 'MKT E2E',
      role: 'marketing',
      branchId: null,
    },
  });
  expect(mktRes.status()).toBe(201);

  const saleRes = await request.post('http://localhost:8787/api/v1/users', {
    headers: { Cookie: cookieHeader, 'content-type': 'application/json' },
    data: {
      username: 'sale.e2e',
      password: 'SalePass123',
      fullName: 'Sale E2E',
      displayName: 'Sale E2E - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
  });
  expect(saleRes.status()).toBe(201);
  const saleJson = await saleRes.json() as { user: { id: string } };
  const saleUserId = saleJson.user.id;

  // 3. Log out, log in as MKT
  await page.getByRole('button', { name: /đăng xuất/i }).click();
  await expect(page).toHaveURL(/login/);

  await page.getByLabel('Tên đăng nhập').fill('mkt.e2e');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('MktPass123');

  const [mktLoginRes] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đăng nhập/i }).click(),
  ]);
  expect(mktLoginRes.status()).toBe(200);

  // Forced change-password first time
  await page.goto('/change-password');
  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel('Mật khẩu hiện tại').fill('MktPass123');
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('MktNew-123');
  await page.getByLabel('Xác nhận mật khẩu mới').fill('MktNew-123');

  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/change-password') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đổi mật khẩu/i }).click(),
  ]);

  await page.goto('/');
  await expect(page).toHaveURL('/');

  // 4. Create a lead via the UI
  await page.getByRole('link', { name: /^Lead$/ }).click();
  await page.getByRole('button', { name: /\+ Thêm lead/ }).click();

  // Verify Task 5 contract: Sale field is required
  await expect(page.getByLabel(/Sale phụ trách \*/)).toBeVisible();

  // Verify NO "Chưa gán" option exists (was removed in Task 5)
  const saleOptions = await page.locator('#sale option').allTextContents();
  expect(saleOptions.some((t) => t.includes('Chưa gán'))).toBe(false);

  await page.getByLabel('SDT *').fill('0912345678');
  await page.getByLabel('Họ tên *').fill('Nguyễn Văn E2E');
  await page.getByLabel(/Sale phụ trách \*/).selectOption({ value: saleUserId });
  await page.getByRole('button', { name: /Tạo lead/ }).click();

  // Wait for the lead to appear in the table (phone is normalized to +84 format)
  await expect(page.getByText('+84912345678')).toBeVisible();

  // 5. Log out, log in as sale, accept + update status + close purchase
  await page.getByRole('button', { name: /đăng xuất/i }).click();
  await expect(page).toHaveURL(/login/);

  await page.getByLabel('Tên đăng nhập').fill('sale.e2e');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('SalePass123');

  const [saleLoginRes] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đăng nhập/i }).click(),
  ]);
  expect(saleLoginRes.status()).toBe(200);

  await page.goto('/change-password');
  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel('Mật khẩu hiện tại').fill('SalePass123');
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('SaleNew-123');
  await page.getByLabel('Xác nhận mật khẩu mới').fill('SaleNew-123');

  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/auth/change-password') && res.status() === 200,
      { timeout: 10_000 },
    ),
    page.getByRole('button', { name: /đổi mật khẩu/i }).click(),
  ]);

  await page.goto('/');
  await page.getByRole('link', { name: /^Lead$/ }).click();
  await page.getByText('+84912345678').click();

  // Accept — click the Tiếp nhận button (visible in the open drawer)
  await page.getByRole('button', { name: /Tiếp nhận/ }).click();
  // Wait for the status badge to update — look for the badge element specifically
  // The Badge component renders a <div> with the status text inside the drawer overlay
  await expect(page.locator('.bg-blue-100').first()).toBeVisible({ timeout: 10_000 });

  // Change status to visited (drawer stays open after accept)
  await page.getByRole('button', { name: /Đổi trạng thái/ }).click();
  // Select the status dropdown within the status change dialog
  // The select has a placeholder option "— Chọn trạng thái mới —"
  await page.locator('select').filter({ hasText: '— Chọn trạng thái mới —' }).selectOption('visited');
  await page.getByRole('button', { name: /Cập nhật/ }).click();
  // Wait for status to change to "Đến cửa hàng" (sky blue badge)
  await expect(page.locator('.bg-sky-100').first()).toBeVisible({ timeout: 10_000 });

  // Close purchase (drawer stays open)
  await page.getByRole('button', { name: /Chốt xe/ }).click();
  await page.getByLabel('Dòng xe').selectOption('feliz-2025');
  await page.getByLabel('Màu').fill('Xanh');
  await page.getByLabel('Giá bán (VND)').fill('32500000');
  await page.getByRole('button', { name: /Xác nhận chốt/ }).click();

  // Wait for the purchased status badge (green)
  await expect(page.locator('.bg-green-100').first()).toBeVisible({ timeout: 10_000 });
});
