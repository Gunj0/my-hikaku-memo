import { executeLocalD1, toSqlText } from "./local-d1";

/**
 * 未ログインの E2E が閲覧する公開メモの所有者。
 *
 * ログイン用のテストユーザー（test-user.ts）とは分ける。あちらは setup が
 * 行を作り直すため、共有すると並列実行中に公開メモが消える。
 */
export const PUBLIC_MEMO_USER = {
  id: "e2e-public-user",
  name: "E2E公開",
  username: "e2e-public",
} as const;

export const PUBLIC_MEMO_TITLE = "E2E公開メモ";

const PUBLIC_MEMO_DATA = {
  category: "マウス",
  categoryMemo: "",
  decisionPoints: [{ id: "p1", name: "価格", weight: 3, memo: "" }],
  pointsMemo: "",
  products: [{ id: "a", name: "候補A", memo: "" }],
  productsMemo: "",
  scores: [],
  selectedProductId: "a",
  decisionMemo: "",
};

/** 公開メモの行をすべて消す SQL。 */
export function buildPublicMemoCleanupStatements() {
  return [
    `DELETE FROM comparison_memos WHERE user_id = ${toSqlText(PUBLIC_MEMO_USER.id)}`,
    `DELETE FROM users WHERE id = ${toSqlText(PUBLIC_MEMO_USER.id)}`,
  ];
}

/**
 * 公開メモを 1 件だけ持つユーザーを用意する。
 *
 * 消して作り直すと public_id が変わり、並列の別ワーカーが見ているメモの URL が
 * 無効になる。既にあれば内容だけ更新し、何度呼んでも同じ URL を保つ。
 *
 * public_id は指定しない。固定値を入れるとローカル D1 の AUTOINCREMENT が
 * その値まで進み、開発中に作るメモの番号が飛ぶ。
 */
export function seedPublicMemo() {
  const now = Date.now();

  executeLocalD1([
    `INSERT INTO users (id, name, profile_initialized, username)
       VALUES (
         ${toSqlText(PUBLIC_MEMO_USER.id)},
         ${toSqlText(PUBLIC_MEMO_USER.name)},
         1,
         ${toSqlText(PUBLIC_MEMO_USER.username)}
       )
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name, username = excluded.username`,
    `INSERT INTO comparison_memos (id, user_id, title, category, data, is_public, created_at, updated_at)
       VALUES (
         'e2e-public-memo',
         ${toSqlText(PUBLIC_MEMO_USER.id)},
         ${toSqlText(PUBLIC_MEMO_TITLE)},
         ${toSqlText(PUBLIC_MEMO_DATA.category)},
         ${toSqlText(JSON.stringify(PUBLIC_MEMO_DATA))},
         1,
         ${now},
         ${now}
       )
       ON CONFLICT (id) DO UPDATE SET
         title = excluded.title, category = excluded.category,
         data = excluded.data, is_public = excluded.is_public,
         updated_at = excluded.updated_at`,
  ]);
}
