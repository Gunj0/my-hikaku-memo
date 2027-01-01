import { getCloudflareContext } from "@opennextjs/cloudflare";

const STORED_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * 描画済みの OGP 画像を Cloudflare のキャッシュから返す。無ければ描画して保存する。
 *
 * 画像の描画は 1 回で 100ms 以上の CPU 時間を使うため、SNS のクローラーが続けて
 * 取りに来ると Workers の CPU 制限を超え、ほかのページまで 503 になりうる。
 * `key` には内容が変われば必ず変わる値を含めること。
 */
export async function getCachedOgImage(
  key: string,
  render: () => Promise<Response>,
) {
  // Node.js（next dev）にはこのキャッシュが無いので、毎回描画する。
  const cache = (
    globalThis.caches as (CacheStorage & { default?: Cache }) | undefined
  )?.default;

  if (!cache) {
    return toImageResponse(await (await render()).arrayBuffer());
  }

  const cacheKey = `https://og-image.my-hikaku-memo.com${key}`;
  const cached = await cache.match(cacheKey);

  if (cached) {
    return toImageResponse(await cached.arrayBuffer());
  }

  const body = await (await render()).arrayBuffer();

  getCloudflareContext().ctx.waitUntil(
    cache.put(
      cacheKey,
      new Response(body, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": `public, max-age=${STORED_MAX_AGE}`,
        },
      }),
    ),
  );

  return toImageResponse(body);
}

/**
 * 閲覧側や途中のキャッシュには保存させない。保存されると、非公開にした後も
 * 公開中かどうかの確認を通らずに古い画像が返り続ける。
 */
function toImageResponse(body: ArrayBuffer) {
  return new Response(body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-cache",
    },
  });
}
