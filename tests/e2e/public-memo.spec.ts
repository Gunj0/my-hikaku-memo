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
  await expect(page.getByRole("heading", { name: "比較メモ" })).toBeVisible();
});
