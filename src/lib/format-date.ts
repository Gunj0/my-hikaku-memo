/**
 * 画面表示用の日時。
 *
 * サーバー（Cloudflare Workers）のタイムゾーンは UTC なので、
 * 明示しないと SSR で 9 時間ずれた時刻が出る。
 */
export function formatDateTime(isoString: string) {
  return new Date(isoString).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
  });
}
