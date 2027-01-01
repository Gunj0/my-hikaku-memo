import { expect, test, type Page } from "@playwright/test";

import {
  PUBLIC_MEMO_TITLE,
  PUBLIC_MEMO_USER,
  seedPublicMemo,
} from "./support/public-memo";

/**
 * 未ログインで公開メモを開くときのルーティングを検証する。
 */

// 片付けは globalTeardown が担う（理由は tests/e2e/global-teardown.ts）。
test.beforeAll(() => {
  seedPublicMemo();
});

/** 所有者のプロフィールから `/{username}/{memoId}` を取得する。 */
async function findPublicMemoPath(page: Page) {
  await page.goto(`/${PUBLIC_MEMO_USER.username}`);
  await expect(page.getByText(PUBLIC_MEMO_TITLE)).toBeVisible();

  const href = await page
    .locator(`main a[href^="/${PUBLIC_MEMO_USER.username}/"]`)
    .first()
    .getAttribute("href");

  expect(href).toMatch(/^\/e2e-public\/\d+$/);

  return href as string;
}

test("旧 /memos/{memoId} は所有者の正規 URL へ寄せられる", async ({ page }) => {
  // memoId がグローバル一意なため、`memos` を古いハンドルとみなして
  // `/{username}/{memoId}` へ 308 で寄せられる。互換ルートは持たない。
  const memoPath = await findPublicMemoPath(page);

  const memoId = memoPath.split("/").pop();

  await page.goto(`/memos/${memoId}`);

  await expect(page).toHaveURL(memoPath);
});

test("公開メモは /{username}/{memoId} で閲覧できる", async ({ page }) => {
  const memoPath = await findPublicMemoPath(page);

  const response = await page.goto(memoPath);

  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(memoPath);
  await expect(page.getByRole("link", { name: "メモ一覧" })).toBeVisible();
});

test("username が一致しない URL は正規 URL へリダイレクトする", async ({
  page,
}) => {
  const memoPath = await findPublicMemoPath(page);

  const memoId = memoPath.split("/").pop();

  // memoId はグローバル一意なので、別のハンドルからでも所有者へ寄せられる。
  await page.goto(`/someone-else/${memoId}`);

  await expect(page).toHaveURL(memoPath);
});

test("メモ一覧リンクから所有者のプロフィールへ遷移できる", async ({ page }) => {
  const memoPath = await findPublicMemoPath(page);

  const username = memoPath.split("/")[1];

  await page.goto(memoPath);
  await page.getByRole("link", { name: "メモ一覧" }).click();

  await expect(page).toHaveURL(`/${username}`);
  await expect(
    page.getByRole("heading", { name: "比較メモ", exact: true }),
  ).toBeVisible();
});

test("公開メモは検索向けの見出し・説明・構造化データを持つ", async ({
  page,
}) => {
  await page.goto(await findPublicMemoPath(page));

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    PUBLIC_MEMO_TITLE,
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /候補Aを価格で比較。結論は候補A。/,
  );

  const types = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  ).map((text) => JSON.parse(text)["@type"]);

  expect(types).toEqual(["Article", "BreadcrumbList"]);
});

test("正規の表記でない memoId は 404 を返す", async ({ page }) => {
  const memoPath = await findPublicMemoPath(page);

  const response = await page.goto(`${memoPath}abc`);

  expect(response?.status()).toBe(404);
});

test("主要ページの h1 は 1 つだけにする", async ({ page }) => {
  for (const path of [
    "/",
    `/${PUBLIC_MEMO_USER.username}`,
    "/terms",
    "/privacy",
    "/commercial-disclosure",
  ]) {
    await page.goto(path);
    await expect(page.locator("h1"), path).toHaveCount(1);
  }
});

test("sitemap.xml の lastmod は実際の更新日時だけを載せる", async ({
  request,
}) => {
  const body = await (await request.get("/sitemap.xml")).text();
  const entries = body.split("<url>").slice(1);
  const find = (suffix: string) =>
    entries.find((entry) => entry.includes(`${suffix}</loc>`));

  expect(find("/terms")).not.toContain("<lastmod>");
  expect(find(`/${PUBLIC_MEMO_USER.username}`)).toContain("<lastmod>");
});

test("OGP 画像は版番号付きの URL で PNG を返す", async ({ page, request }) => {
  const memoPath = await findPublicMemoPath(page);

  for (const [path, pattern] of [
    ["/", /\/ogp\.png\?v=\d+$/],
    [memoPath, /\/opengraph-image\?v=\d+-\d+$/],
  ] as const) {
    await page.goto(path);
    const image = page.locator('meta[property="og:image"]');

    await expect(image).toHaveCount(1);
    await expect(image).toHaveAttribute("content", pattern);

    const url = new URL((await image.getAttribute("content")) ?? "");
    const response = await request.get(`${url.pathname}${url.search}`);

    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("image/png");

    // 非公開化がすぐ反映されるよう、メモの画像は共有キャッシュに残さない。
    if (path === memoPath) {
      expect(response.headers()["cache-control"]).toBe("private, no-cache");
    }
  }
});

test("存在しないメモの OGP 画像は共通の画像へ送る", async ({ request }) => {
  const response = await request.get(
    `/${PUBLIC_MEMO_USER.username}/999999/opengraph-image`,
    { maxRedirects: 0 },
  );

  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe("/ogp.png");
});
