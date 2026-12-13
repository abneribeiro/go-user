import { expect, test, type Page } from "@playwright/test";
import { FakeApi } from "./fake-api";

// Emails carry a per-run suffix so a real database can be reused.
const real = !!process.env.E2E_BASE_URL;
const run = Date.now().toString(36);
const mail = (who: string) => `${who}.${run}@example.com`;

let fake: FakeApi | null = null;

test.beforeEach(async ({ page }) => {
  fake = null;
  if (!real) {
    fake = new FakeApi().seed(25);
    await fake.install(page);
  }
});

const toast = (page: Page, text: string) => page.locator(".toast", { hasText: text });

async function createUser(page: Page, name: string, email: string) {
  await page.goto("/users/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return Number(new URL(page.url()).pathname.split("/").pop());
}

test("the api status shows in the top bar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("API ready")).toBeVisible();
});

test("create, find in the list, edit and delete a user", async ({ page }) => {
  const id = await createUser(page, "Ana Souza", `  ${mail("Ana").toUpperCase()} `);
  await expect(toast(page, "User created")).toBeVisible();
  await expect(page.getByText(mail("ana")).first()).toBeVisible(); // trimmed and lowercased
  await expect(page.locator(".rev").first()).toContainText("1");

  await page.getByRole("link", { name: "All users" }).click();
  await expect(page.getByRole("link", { name: "Ana Souza" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Ana Souza" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/users/${id}$`));
  await expect(page).toHaveTitle("Ana Souza – go-user");

  await page.getByLabel("Name").fill("Ana Lima");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toast(page, "Changes saved")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Ana Lima" })).toBeVisible();
  await expect(page.locator(".rev").first()).toContainText("2");

  await page.getByRole("button", { name: "Delete user" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete user" }).click();
  await expect(toast(page, "User deleted")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle("Users – go-user");

  await page.goto(`/users/${id}`);
  await expect(page.getByText("This user does not exist.")).toBeVisible();
  await expect(page).toHaveTitle("User not found – go-user");
});

test("a duplicate email lands on the email field", async ({ page }) => {
  await createUser(page, "First", mail("dup"));
  await page.goto("/users/new");
  await page.getByLabel("Name").fill("Second");
  await page.getByLabel("Email").fill(mail("dup"));
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("Another user already uses this email.")).toBeVisible();
  await expect(page.getByLabel("Email")).toBeFocused();
});

test("client validation blocks a display-name address", async ({ page }) => {
  await page.goto("/users/new");
  await page.getByLabel("Name").fill("Victim");
  await page.getByLabel("Email").fill("Victim <attacker@evil.com>");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("Use a plain address like name@example.com.")).toBeVisible();
  await expect(page).toHaveURL(/\/users\/new$/);
});

test("a concurrent save shows the conflict and keeps my draft", async ({ page, request }) => {
  const id = await createUser(page, "Carla", mail("carla"));

  // Someone else saves after this page read rev 1.
  if (fake) fake.touch(id, { name: "Carla (theirs)" });
  else {
    const res = await request.patch(`/v1/users/${id}`, { headers: { "If-Match": '"1"' }, data: { name: "Carla (theirs)" } });
    expect(res.status()).toBe(200);
  }

  await page.getByLabel("Email").fill(mail("carla.mine"));
  await page.getByRole("button", { name: "Save changes" }).click();

  const panel = page.getByRole("alert").filter({ hasText: "Someone else saved this user" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(mail("carla.mine"));
  await panel.getByRole("button", { name: "Keep my changes" }).click();

  await expect(toast(page, "Changes saved")).toBeVisible();
  // Their name and my email, on rev 3.
  await expect(page.getByRole("heading", { level: 1, name: "Carla (theirs)" })).toBeVisible();
  await expect(page.getByText(mail("carla.mine")).first()).toBeVisible();
  await expect(page.locator(".rev").first()).toContainText("3");
});

test("pagination follows the url", async ({ page }) => {
  test.skip(real, "depends on the seeded row count");
  await page.goto("/?limit=10");
  await expect(page.getByText("1–10 of 25", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/offset=10/);
  await expect(page.getByText("11–20 of 25", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("1–10 of 25", { exact: true })).toBeVisible();

  await page.goto("/?offset=999");
  await expect(page.getByText("21–25 of 25", { exact: true })).toBeVisible();
});

test("unknown pages and ids", async ({ page }) => {
  await page.goto("/nope");
  await expect(page.getByText("This page does not exist.")).toBeVisible();
  await page.goto("/users/abc");
  await expect(page.getByText("This user does not exist.")).toBeVisible();
});

test("nothing overflows the viewport", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("API ready")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
