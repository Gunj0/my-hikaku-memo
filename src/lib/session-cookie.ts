/**
 * Auth.js のセッション Cookie を持つかどうか。
 * HTTPS では `__Secure-` が付き、値が長いと `.0` のように分割される。
 */
export function hasSessionCookie(cookieNames: string[]) {
  return cookieNames.some((name) =>
    /^(__Secure-)?authjs\.session-token(\.\d+)?$/.test(name.trim()),
  );
}
