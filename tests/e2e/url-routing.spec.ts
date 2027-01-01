import { expect, test } from "@playwright/test";

/**
 * `/{username}` / `/{username}/{memoId}` へのルーティング移行を検証する。
 * 公開メモに依存するケースは public-memo.spec.ts に置く。
 */

test("削除した /memos と /memos/edit は 404 を返す", async ({ page }) => {
  for (const path of ["/memos", "/memos/edit"]) {
    const response = await page.goto(path);

    expect(response?.status(), `${path} が 404 ではない`).toBe(404);
  }
});

test("存在しないユーザーIDは 404 を返す", async ({ page }) => {
  const response = await page.goto("/no-such-user-9999");

  expect(response?.status()).toBe(404);
});

test("予約語のパスは動的セグメントに食われない", async ({ page }) => {
  await page.goto("/edit");
  await expect(page).toHaveURL("/edit");
  await expect(page.getByRole("button", { name: "保存" })).toBeVisible();

  await page.goto("/settings");
  await expect(page).toHaveURL("/settings");
  await expect(page.getByText("アカウント設定").first()).toBeVisible();

  await page.goto("/terms");
  await expect(page).toHaveURL("/terms");
});

test("操作系のパスは robots.txt で塞がず noindex で除外する", async ({ request }) => {
  const response = await request.get("/robots.txt");
  const body = await response.text();

  expect(body).toContain("Disallow: /api/");
  // クロールを拒否すると noindex が読まれない。
  expect(body).not.toContain("/edit");
  expect(body).not.toContain("/settings");

  for (const path of ["/edit", "/settings"]) {
    const html = await (await request.get(path)).text();

    expect(html, path).toMatch(/<meta name="robots" content="noindex/);
  }
});

test("sitemap.xml は /{username}/{memoId} 形式で公開メモを列挙する", async ({
  request,
}) => {
  const response = await request.get("/sitemap.xml");
  const body = await response.text();

  expect(body).not.toContain("/memos/");

  const memoUrls = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]).pathname)
    .filter((path) => /^\/[a-z0-9][a-z0-9_-]*\/\d+$/.test(path));

  for (const path of memoUrls) {
    const username = path.split("/")[1];

    // メモを載せたなら、その所有者のプロフィールも載っていること。
    expect(body).toContain(`${username}</loc>`);
  }
});
