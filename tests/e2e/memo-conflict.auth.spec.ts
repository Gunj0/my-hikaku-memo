import { expect, test, type Page } from "@playwright/test";

import { TEST_USER } from "./support/test-user";

function buildData(category: string) {
  return {
    category,
    categoryMemo: "",
    decisionPoints: [{ id: "p1", name: "価格", weight: 3, memo: "" }],
    pointsMemo: "",
    products: [
      { id: "a", name: "候補A", memo: "" },
      { id: "b", name: "候補B", memo: "" },
    ],
    productsMemo: "",
    scores: [
      { productId: "a", pointId: "p1", score: 4, memo: "セール時は最安" },
    ],
    selectedProductId: "a",
    decisionMemo: "",
  };
}

async function createMemo(page: Page, title: string) {
  const response = await page.request.post("/api/memos", {
    data: { title, isPublic: true, data: buildData("初版カテゴリ") },
  });

  expect(response.status()).toBe(201);

  return (await response.json()).memo as { id: string; updatedAt: string };
}

/** 別端末での保存を API で再現する。 */
async function updateFromAnotherDevice(page: Page, id: string, title: string) {
  const response = await page.request.put(`/api/memos/${id}`, {
    data: { title, isPublic: true, data: buildData("別端末カテゴリ") },
  });

  expect(response.status()).toBe(200);
}

async function readCategory(page: Page, id: string) {
  const response = await page.request.get(`/api/memos/${id}`);

  return (await response.json()).memo.data.category as string;
}

async function openEditor(page: Page, id: string) {
  await page.goto(`/edit?memoId=${id}`);
  await expect(page.getByText("保存済みメモを読み込みました。")).toBeVisible();
}

async function editCategory(page: Page, value: string) {
  await page.getByRole("button", { name: /カテゴリ/ }).click();
  await page.getByLabel("その他のカテゴリ").fill(value);
}

async function overwrite(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "保存" }).click();
  await page.getByRole("button", { name: "上書き保存" }).click();
}

const conflictDialog = (page: Page) =>
  page.getByRole("dialog", { name: "別の画面や端末で更新されています" });

test("未編集のまま開き直すと別端末の更新を自動で読み込む", async ({ page }) => {
  const title = `競合-未編集-${Date.now()}`;
  const memo = await createMemo(page, title);

  await openEditor(page, memo.id);
  await page.goto("/");
  await updateFromAnotherDevice(page, memo.id, title);
  await page.goto(`/edit?memoId=${memo.id}`);

  await expect(
    page.getByText("別の端末で更新された内容を読み込みました。"),
  ).toBeVisible();
  await page.getByRole("button", { name: /カテゴリ/ }).click();
  await expect(page.getByLabel("その他のカテゴリ")).toHaveValue(
    "別端末カテゴリ",
  );
});

test("編集中の下書きがあれば開き直したときに選択を求める", async ({ page }) => {
  const title = `競合-下書き-${Date.now()}`;
  const memo = await createMemo(page, title);

  await openEditor(page, memo.id);
  await editCategory(page, "手元カテゴリ");
  await page.goto("/");
  await updateFromAnotherDevice(page, memo.id, title);
  await page.goto(`/edit?memoId=${memo.id}`);

  await conflictDialog(page)
    .getByRole("button", { name: "最新の内容を読み込む" })
    .click();
  await page.getByRole("button", { name: /カテゴリ/ }).click();
  await expect(page.getByLabel("その他のカテゴリ")).toHaveValue(
    "別端末カテゴリ",
  );
});

test("保存時の競合は上書きせず、残すと選んだあとだけ上書きできる", async ({
  page,
}) => {
  const title = `競合-保存-${Date.now()}`;
  const memo = await createMemo(page, title);

  await openEditor(page, memo.id);
  await editCategory(page, "手元カテゴリ");
  await updateFromAnotherDevice(page, memo.id, title);

  await overwrite(page);
  await expect(conflictDialog(page)).toBeVisible();
  expect(await readCategory(page, memo.id)).toBe("別端末カテゴリ");

  // 選ばずに閉じただけでは上書きを許可しない。
  await page.keyboard.press("Escape");
  await expect(conflictDialog(page)).toBeHidden();
  await overwrite(page);
  await conflictDialog(page)
    .getByRole("button", { name: "編集中の内容を残す" })
    .click();
  await expect(conflictDialog(page)).toBeHidden();
  await overwrite(page);

  await expect(page.getByText("メモを更新しました。")).toBeVisible();
  expect(await readCategory(page, memo.id)).toBe("手元カテゴリ");
});

test("保存に失敗したらダイアログ内にエラーを表示する", async ({ page }) => {
  const memo = await createMemo(page, `保存失敗-${Date.now()}`);

  await openEditor(page, memo.id);
  await page.route("**/api/memos/*", (route) =>
    route.fulfill({ status: 500, json: { message: "保存に失敗" } }),
  );
  await overwrite(page);

  await expect(
    page.getByRole("dialog").getByRole("alert"),
  ).toHaveText("保存に失敗");
});

test("閲覧画面に評価メモと日本時間の更新日時を表示する", async ({ page }) => {
  const memo = await createMemo(page, `閲覧-${Date.now()}`);

  await page.goto(`/${TEST_USER.username}/${memo.id}`);

  await expect(
    page.getByRole("cell", { name: /セール時は最安/ }),
  ).toBeVisible();
  await expect(
    page.getByText(
      `更新: ${new Date(memo.updatedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}`,
    ),
  ).toBeVisible();
});
