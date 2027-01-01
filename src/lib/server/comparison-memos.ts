import { getCloudflareContext } from "@opennextjs/cloudflare";

import { COMPARISON_MEMOS_MAX_COUNT_PER_USER } from "@/lib/comparison-limits";
import {
  comparisonMemoPayloadSchema,
  storedComparisonDataSchema,
  type ComparisonMemoPayload,
} from "@/lib/comparison-schemas";
import {
  ensureUserProfile,
  getDefaultUserName,
  getUserAvatarDataUri,
} from "@/lib/server/user-profiles";
import { generateDefaultUsername, normalizeUsername } from "@/lib/username";
import type {
  ComparisonMemo,
  ComparisonMemoAuthor,
  ComparisonMemoSummary,
  PublicComparisonMemo,
  PublicComparisonMemoSummary,
} from "@/lib/types";

type ComparisonMemoRow = {
  id: string;
  user_id: string;
  title: string;
  category: string;
  data: string;
  is_public: number;
  public_id: number;
  created_at: number;
  updated_at: number;
};

type ComparisonMemoSummaryRow = Omit<ComparisonMemoRow, "data">;

type PublicComparisonMemoSummaryRow = ComparisonMemoSummaryRow & {
  user_name: string | null;
  user_username: string | null;
  user_profile_initialized: number | null;
};

type PublicComparisonMemoRow = ComparisonMemoRow & {
  user_name: string | null;
  user_username: string | null;
  user_profile_initialized: number | null;
};

type PublicComparisonMemoSitemapRow = {
  public_id: number;
  updated_at: number;
  user_id: string;
  user_username: string | null;
};

/** 公開メモを持つユーザーの JOIN 句。全ての公開系クエリで共通。 */
const AUTHOR_COLUMNS = `u.name AS user_name, u.username AS user_username, u.profile_initialized AS user_profile_initialized`;

/**
 * sitemap.xml に載せる公開メモの上限。
 * 単一 sitemap の上限は 50,000 URL であり、プロフィール URL と静的ページも同じ file に載る。
 * ここを超えるようになったら generateSitemaps による分割へ移行すること。
 */
const SITEMAP_MAX_MEMOS = 10_000;

/**
 * 保存件数の上限に達していて作成できなかったことを表すセンチネル。
 * 呼び出し側が 409 へ変換する（user-profiles の USERNAME_TAKEN と同じ流儀）。
 */
export const MEMO_LIMIT_REACHED = "memo-limit-reached" as const;

/**
 * 編集の元にした版より新しい版が保存済みで、上書きしなかったことを表すセンチネル。
 * 呼び出し側が 409 へ変換する。
 */
export const MEMO_CONFLICT = "memo-conflict" as const;

function getDatabase() {
  const { env } = getCloudflareContext();

  return (env as CloudflareEnv & { DB: D1Database }).DB;
}

/**
 * URL の memoId を public_id へ変換する。正規の表記以外は null を返す。
 * parseInt だと `3abc` や `03` でもメモが開き、同じ内容の URL が無数にできてしまう。
 */
function parsePublicId(memoId: string) {
  return /^[1-9]\d{0,14}$/.test(memoId) ? Number(memoId) : null;
}

function toIsoString(timestamp: number) {
  return new Date(timestamp).toISOString();
}

function mapAuthor(
  row: Pick<
    PublicComparisonMemoSummaryRow,
    "user_id" | "user_name" | "user_username" | "user_profile_initialized"
  >,
): ComparisonMemoAuthor {
  const normalizedName = row.user_name?.trim();

  return {
    id: row.user_id,
    name:
      row.user_profile_initialized === 1 && normalizedName
        ? normalizedName
        : getDefaultUserName(row.user_id),
    username: resolveAuthorUsername(row.user_id, row.user_username),
    image: getUserAvatarDataUri(row.user_id),
  };
}

/**
 * username 未採番の行に対する既定値。
 * ensureUserProfile が採番するため通常は NULL にならないが、
 * 読み取り経路が採番前の行に当たっても URL を組み立てられるようにする。
 */
function resolveAuthorUsername(userId: string, username: string | null) {
  const normalized = username ? normalizeUsername(username) : "";

  return normalized || generateDefaultUsername(userId);
}

function mapSummary(row: ComparisonMemoSummaryRow): ComparisonMemoSummary {
  return {
    id: String(row.public_id),
    title: row.title,
    category: row.category,
    isPublic: Boolean(row.is_public),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapMemo(row: ComparisonMemoRow): ComparisonMemo | null {
  try {
    return {
      ...mapSummary(row),
      data: storedComparisonDataSchema.parse(JSON.parse(row.data)),
    };
  } catch {
    return null;
  }
}

function mapPublicSummary(
  row: PublicComparisonMemoSummaryRow,
): PublicComparisonMemoSummary {
  return {
    ...mapSummary(row),
    author: mapAuthor(row),
  };
}

function mapPublicMemo(
  row: PublicComparisonMemoRow,
  viewerUserId?: string,
): PublicComparisonMemo | null {
  const memo = mapMemo(row);

  if (!memo) {
    return null;
  }

  return {
    ...memo,
    author: mapAuthor(row),
    isOwner: row.user_id === viewerUserId,
  };
}

function normalizePayload(payload: ComparisonMemoPayload) {
  const parsed = comparisonMemoPayloadSchema.parse(payload);

  return {
    title: parsed.title.trim(),
    category: parsed.data.category.trim(),
    data: parsed.data,
    isPublic: parsed.isPublic,
  };
}

export async function listComparisonMemos(userId: string) {
  const database = getDatabase();
  const result = await database
    .prepare(
      `
        SELECT id, user_id, title, category, data, is_public, public_id, created_at, updated_at
        FROM comparison_memos
        WHERE user_id = ?1
        ORDER BY updated_at DESC
      `,
    )
    .bind(userId)
    .all<ComparisonMemoRow>();

  return result.results.map(mapSummary);
}

export async function getComparisonMemo(userId: string, memoId: string) {
  const publicId = parsePublicId(memoId);

  if (publicId === null) {
    return null;
  }

  const database = getDatabase();
  const row = await database
    .prepare(
      `
        SELECT id, user_id, title, category, data, is_public, public_id, created_at, updated_at
        FROM comparison_memos
        WHERE public_id = ?1 AND user_id = ?2
        LIMIT 1
      `,
    )
    .bind(publicId, userId)
    .first<ComparisonMemoRow>();

  return row ? (mapMemo(row) ?? null) : null;
}

/**
 * ランダム抽出の母集団サイズ。
 *
 * 素直に `ORDER BY RANDOM()` を全公開メモへ当てると、ホーム（force-dynamic）の
 * 全リクエストで全行スキャン + 全行ソートになり、公開メモ数に比例して劣化する。
 * 先に「更新が新しい順に N 件」へ絞ると、内側は idx_comparison_memos_public_updated を
 * 辿って N 件で打ち切れるため、テーブルが何件になっても仕事量が一定になる。
 *
 * 代償として、N 件より古い公開メモはホームに出なくなる。
 * ここを増やすほど古いメモも当たるようになるが、そのぶんソート対象が増える。
 */
const RANDOM_MEMO_CANDIDATE_POOL_SIZE = 300;

export async function listRandomComparisonMemos(
  limit: number,
  excludeUserId?: string,
) {
  const database = getDatabase();
  const result = await database
    .prepare(
      `
        SELECT m.id, m.user_id, m.title, m.category, m.is_public, m.public_id, m.created_at, m.updated_at,
           ${AUTHOR_COLUMNS}
        FROM (
          SELECT id, user_id, title, category, is_public, public_id, created_at, updated_at
          FROM comparison_memos
          WHERE is_public = 1 AND (?1 IS NULL OR user_id != ?1)
          ORDER BY updated_at DESC
          LIMIT ?2
        ) AS m
        LEFT JOIN users AS u ON u.id = m.user_id
        ORDER BY RANDOM()
        LIMIT ?3
      `,
    )
    .bind(excludeUserId ?? null, RANDOM_MEMO_CANDIDATE_POOL_SIZE, limit)
    .all<PublicComparisonMemoSummaryRow>();

  return result.results.map(mapPublicSummary);
}

export async function listPublicComparisonMemoSitemapEntries() {
  const database = getDatabase();
  const result = await database
    .prepare(
      `
        SELECT m.public_id, m.updated_at, m.user_id, u.username AS user_username
        FROM comparison_memos AS m
        LEFT JOIN users AS u ON u.id = m.user_id
        WHERE m.is_public = 1
        ORDER BY m.updated_at DESC
        LIMIT ?1
      `,
    )
    .bind(SITEMAP_MAX_MEMOS)
    .all<PublicComparisonMemoSitemapRow>();

  return result.results.map((row) => ({
    id: String(row.public_id),
    username: resolveAuthorUsername(row.user_id, row.user_username),
    updatedAt: toIsoString(row.updated_at),
  }));
}

/**
 * `/{username}` 用の一覧。
 * 閲覧者が本人の場合のみ非公開メモも含める。
 */
export async function listComparisonMemosByUsername(
  username: string,
  viewerUserId?: string,
) {
  const normalized = normalizeUsername(username);

  if (!normalized) {
    return [];
  }

  const database = getDatabase();
  const result = await database
    .prepare(
      `
        SELECT m.id, m.user_id, m.title, m.category, m.is_public, m.public_id, m.created_at, m.updated_at,
           ${AUTHOR_COLUMNS}
        FROM comparison_memos AS m
        INNER JOIN users AS u ON u.id = m.user_id
        WHERE u.username = ?1 COLLATE NOCASE
          AND (m.is_public = 1 OR (?2 IS NOT NULL AND m.user_id = ?2))
        ORDER BY m.updated_at DESC
      `,
    )
    .bind(normalized, viewerUserId ?? null)
    .all<PublicComparisonMemoSummaryRow>();

  return result.results.map(mapPublicSummary);
}

export async function getPublicComparisonMemo(
  memoId: string,
  viewerUserId?: string,
) {
  const publicId = parsePublicId(memoId);

  if (publicId === null) {
    return null;
  }

  const database = getDatabase();
  const row = await database
    .prepare(
      `
        SELECT m.id, m.user_id, m.title, m.category, m.data, m.is_public, m.public_id, m.created_at, m.updated_at,
           ${AUTHOR_COLUMNS}
        FROM comparison_memos AS m
        LEFT JOIN users AS u ON u.id = m.user_id
        WHERE m.public_id = ?1
          AND (m.is_public = 1 OR (?2 IS NOT NULL AND m.user_id = ?2))
        LIMIT 1
      `,
    )
    .bind(publicId, viewerUserId ?? null)
    .first<PublicComparisonMemoRow>();

  return row ? (mapPublicMemo(row, viewerUserId) ?? null) : null;
}

export async function createComparisonMemo(
  userId: string,
  payload: ComparisonMemoPayload,
) {
  await ensureUserProfile(userId);

  const database = getDatabase();
  const normalized = normalizePayload(payload);
  const now = Date.now();
  const memoId = crypto.randomUUID();

  // public_id は列挙しない。INTEGER PRIMARY KEY AUTOINCREMENT なので SQLite が原子的に採番する。
  // アプリ側で MAX(public_id) + 1 を評価すると同時 INSERT で採番が衝突する（migration 0003 参照）。
  //
  // 件数上限は SQL 側の WHERE に埋める。先に COUNT して分岐すると、同時作成が
  // どちらも上限未満を読んで上限を超えられる（tryClaimUsername と同じ流儀）。
  const result = await database
    .prepare(
      `
        INSERT INTO comparison_memos (id, user_id, title, category, data, is_public, created_at, updated_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
        WHERE (SELECT COUNT(*) FROM comparison_memos WHERE user_id = ?2) < ?9
      `,
    )
    .bind(
      memoId,
      userId,
      normalized.title,
      normalized.category,
      JSON.stringify(normalized.data),
      normalized.isPublic ? 1 : 0,
      now,
      now,
      COMPARISON_MEMOS_MAX_COUNT_PER_USER,
    )
    .run();

  if (!result.meta.changes) {
    return MEMO_LIMIT_REACHED;
  }

  // public_id は rowid そのものなので last_row_id がそのまま採番結果になる。
  const publicId = result.meta.last_row_id;

  if (typeof publicId !== "number" || !Number.isInteger(publicId)) {
    return null;
  }

  return getComparisonMemo(userId, String(publicId));
}

export async function updateComparisonMemo(
  userId: string,
  memoId: string,
  payload: ComparisonMemoPayload,
  expectedUpdatedAt?: string,
) {
  const publicId = parsePublicId(memoId);

  if (publicId === null) {
    return null;
  }

  const database = getDatabase();
  const normalized = normalizePayload(payload);
  const now = Date.now();

  // 競合判定は UPDATE の条件に含める。先に SELECT して比べると、その隙間の更新を潰す。
  const result = await database
    .prepare(
      `
        UPDATE comparison_memos
        SET title = ?3,
            category = ?4,
            data = ?5,
            is_public = ?6,
            updated_at = ?7
        WHERE public_id = ?1 AND user_id = ?2
          AND (?8 IS NULL OR updated_at = ?8)
      `,
    )
    .bind(
      publicId,
      userId,
      normalized.title,
      normalized.category,
      JSON.stringify(normalized.data),
      normalized.isPublic ? 1 : 0,
      now,
      expectedUpdatedAt === undefined ? null : Date.parse(expectedUpdatedAt),
    )
    .run();

  if (!result.meta.changes) {
    // 更新できなかった理由は「行が無い」か「別の版が保存済み」のどちらか。
    return (await getComparisonMemo(userId, memoId)) ? MEMO_CONFLICT : null;
  }

  return getComparisonMemo(userId, memoId);
}

export async function deleteComparisonMemo(userId: string, memoId: string) {
  const publicId = parsePublicId(memoId);

  if (publicId === null) {
    return false;
  }

  const database = getDatabase();
  const result = await database
    .prepare(
      `
        DELETE FROM comparison_memos
        WHERE public_id = ?1 AND user_id = ?2
      `,
    )
    .bind(publicId, userId)
    .run();

  return Boolean(result.meta.changed_db);
}
