import { hasSessionCookie } from "@/lib/session-cookie";

/**
 * 未ログイン向けページの HTML キャッシュ。worker.ts から Next.js の手前で使う。
 *
 * Next.js の描画は 1 回で数十 ms の CPU 時間を使い、Workers の無料プランの制限
 * （10ms）を超える。ログインしていない人には全員同じ HTML を返すので、描画を省ける。
 *
 * 古い内容を返さないため、TTL ではなくキーで無効化する。キーには DB から読んだ
 * 更新状況を含め、編集・非公開化・削除の直後から別のキーになるようにする。
 * D1 の待ち時間は CPU 時間に数えられない。
 */

type PageCacheDependencies = {
  cache: Pick<Cache, "match" | "put">;
  database: D1Database;
  /** デプロイごとに変わる値。HTML が参照する JS のファイル名が変わるため。 */
  deploymentId: string;
  waitUntil: (promise: Promise<unknown>) => void;
  render: () => Promise<Response>;
};

type PageCacheEntry = { version: string; maxAge: number };

const STATIC_PATHS = new Set(["/terms", "/privacy", "/commercial-disclosure"]);
/** DB を見るまでもなくキャッシュしないパス。 */
const UNCACHED_PATHS = new Set(["/edit", "/settings", "/robots.txt"]);

const DAY = 60 * 60 * 24;
/**
 * ホームの掲載メモは無作為に選ぶため、入れ替わるように短くする。
 * 作者名の変更もこの時間内に反映される。
 */
const HOME_MAX_AGE = 60 * 5;

export function isCacheableRequest(request: Request) {
  const { headers } = request;
  const cookieNames = (headers.get("cookie") ?? "")
    .split(";")
    .map((pair) => pair.split("=")[0]);

  return (
    request.method === "GET" &&
    // クエリ付きはキャッシュを際限なく増やせるので対象にしない。
    !new URL(request.url).search &&
    // 画面遷移時の RSC は HTML ではない。
    !headers.has("rsc") &&
    !headers.has("authorization") &&
    !hasSessionCookie(cookieNames)
  );
}

/** パスに対応するキャッシュの版を返す。キャッシュすべきでなければ null。 */
async function resolveEntry(
  pathname: string,
  database: D1Database,
): Promise<PageCacheEntry | null> {
  if (STATIC_PATHS.has(pathname)) {
    return { version: "static", maxAge: DAY };
  }

  if (UNCACHED_PATHS.has(pathname)) {
    return null;
  }

  if (pathname === "/" || pathname === "/sitemap.xml") {
    const row = await database
      .prepare(
        "SELECT COUNT(*) AS count, MAX(updated_at) AS latest FROM comparison_memos WHERE is_public = 1",
      )
      .first<Record<string, unknown>>();

    return row && { version: JSON.stringify(row), maxAge: HOME_MAX_AGE };
  }

  // 正規の表記だけを対象にし、それ以外のリダイレクトや 404 は Next.js に任せる。
  const match = /^\/([a-z0-9_-]+)(?:\/([1-9]\d{0,14}))?$/.exec(pathname);

  if (!match) {
    return null;
  }

  const [, username, memoId] = match;
  const row = memoId
    ? await database
        .prepare(
          `SELECT m.updated_at, u.name, u.profile_initialized
             FROM comparison_memos AS m
             INNER JOIN users AS u ON u.id = m.user_id
             WHERE m.public_id = ?1 AND m.is_public = 1 AND u.username = ?2`,
        )
        .bind(Number(memoId), username)
        .first<Record<string, unknown>>()
    : await database
        .prepare(
          `SELECT u.id, u.name, u.profile_initialized,
                  COUNT(m.id) AS count, MAX(m.updated_at) AS latest
             FROM users AS u
             LEFT JOIN comparison_memos AS m
               ON m.user_id = u.id AND m.is_public = 1
             WHERE u.username = ?1
             GROUP BY u.id`,
        )
        .bind(username)
        .first<Record<string, unknown>>();

  return row && { version: JSON.stringify(row), maxAge: DAY };
}

/** ブラウザや途中のキャッシュには保存させず、毎回ここで版を確かめる。 */
function toClientResponse(response: Response, status: "HIT" | "MISS") {
  const headers = new Headers(response.headers);

  headers.set("Cache-Control", "private, no-cache, no-store, max-age=0");
  headers.set("X-Page-Cache", status);

  return new Response(response.body, { status: response.status, headers });
}

export async function servePage(
  request: Request,
  { cache, database, deploymentId, waitUntil, render }: PageCacheDependencies,
) {
  if (!isCacheableRequest(request)) {
    return render();
  }

  let cacheKey: string;
  let entry: PageCacheEntry | null;

  try {
    const { origin, pathname } = new URL(request.url);

    entry = await resolveEntry(pathname, database);

    if (!entry) {
      return render();
    }

    const query = new URLSearchParams({ deploymentId, version: entry.version });

    cacheKey = `${origin}/__page-cache${pathname}?${query}`;

    const cached = await cache.match(cacheKey);

    if (cached) {
      return toClientResponse(cached, "HIT");
    }
  } catch (error) {
    // キャッシュは高速化のためだけのもの。失敗してもページは必ず描画する。
    console.error("Page cache lookup failed", error);
    return render();
  }

  const response = await render();

  if (response.status !== 200 || response.headers.has("set-cookie")) {
    return response;
  }

  const stored = new Response(response.clone().body, response);

  stored.headers.set("Cache-Control", `public, max-age=${entry.maxAge}`);
  stored.headers.delete("Vary");
  waitUntil(
    cache.put(cacheKey, stored).catch((error: unknown) => {
      console.error("Page cache store failed", error);
    }),
  );

  return toClientResponse(response, "MISS");
}
