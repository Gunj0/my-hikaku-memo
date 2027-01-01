// @vitest-environment node
import { isCacheableRequest, servePage } from "@/lib/server/page-cache";
import { describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";

function setup(initialRow: Record<string, unknown> | null = { latest: 1 }) {
  const state = { row: initialRow, html: "v1", deploymentId: "d1" };
  const store = new Map<string, Response>();
  const first = vi.fn(async () => state.row);
  const statement = { bind: () => statement, first };
  const pending: Promise<unknown>[] = [];
  const render = vi.fn(
    async () =>
      new Response(state.html, { headers: { "Content-Type": "text/html" } }),
  );

  const request = async (path: string, headers: HeadersInit = {}) => {
    const response = await servePage(new Request(ORIGIN + path, { headers }), {
      cache: {
        match: async (key) => store.get(String(key))?.clone(),
        put: async (key, response) => {
          store.set(String(key), response);
        },
      },
      database: { prepare: () => statement } as unknown as D1Database,
      deploymentId: state.deploymentId,
      waitUntil: (promise) => pending.push(promise),
      render,
    });
    const body = await response.text();
    await Promise.all(pending);

    return { response, body, status: response.headers.get("x-page-cache") };
  };

  return { state, store, first, render, request };
}

describe("isCacheableRequest", () => {
  const check = (path: string, init?: RequestInit) =>
    isCacheableRequest(new Request(ORIGIN + path, init));

  it("未ログインのページ表示だけを対象にする", () => {
    expect(check("/")).toBe(true);
    expect(check("/", { headers: { cookie: "theme=dark" } })).toBe(true);
    expect(check("/?a=1")).toBe(false);
    expect(check("/", { method: "POST" })).toBe(false);
    expect(check("/", { headers: { rsc: "1" } })).toBe(false);
  });

  it.each([
    "authjs.session-token=x",
    "theme=dark; __Secure-authjs.session-token=x",
    "__Secure-authjs.session-token.0=x",
  ])("セッション Cookie があれば対象にしない: %s", (cookie) => {
    expect(check("/", { headers: { cookie } })).toBe(false);
  });
});

describe("servePage", () => {
  it("2 回目は描画せずに返し、閲覧側には保存させない", async () => {
    const { request, render } = setup();

    expect(await request("/foo/3")).toMatchObject({
      body: "v1",
      status: "MISS",
    });
    const second = await request("/foo/3");

    expect(second).toMatchObject({ body: "v1", status: "HIT" });
    expect(second.response.headers.get("cache-control")).toContain("no-store");
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("更新されたら直後から新しい内容を返す", async () => {
    const { request, state } = setup();

    await request("/foo/3");
    Object.assign(state, { row: { latest: 2 }, html: "v2" });

    expect(await request("/foo/3")).toMatchObject({
      body: "v2",
      status: "MISS",
    });
  });

  it("非公開になったらキャッシュを使わない", async () => {
    const { request, state } = setup();

    await request("/foo/3");
    Object.assign(state, { row: null, html: "not found" });

    expect(await request("/foo/3")).toMatchObject({
      body: "not found",
      status: null,
    });
  });

  it("デプロイが変わったらキャッシュを使わない", async () => {
    const { request, state } = setup();

    await request("/terms");
    Object.assign(state, { deploymentId: "d2", html: "v2" });

    expect(await request("/terms")).toMatchObject({ body: "v2" });
  });

  it("ログイン中の表示はキャッシュに入れず、返しもしない", async () => {
    const { request, store, render } = setup();
    const cookie = "__Secure-authjs.session-token=x";

    await request("/foo", { cookie });
    expect(store.size).toBe(0);

    await request("/foo");
    expect((await request("/foo", { cookie })).status).toBeNull();
    expect(render).toHaveBeenCalledTimes(3);
  });

  it.each(["/edit", "/settings", "/api/memos", "/Foo/3", "/foo/03"])(
    "対象外のパスは DB も見ずに描画する: %s",
    async (path) => {
      const { request, first, store } = setup();

      await request(path);

      expect(first).not.toHaveBeenCalled();
      expect(store.size).toBe(0);
    },
  );

  it("200 以外と Set-Cookie 付きは保存しない", async () => {
    const { request, render, store } = setup();

    render.mockResolvedValueOnce(new Response("error", { status: 500 }));
    await request("/foo");
    render.mockResolvedValueOnce(
      new Response("ok", { headers: { "Set-Cookie": "a=b" } }),
    );
    await request("/foo");

    expect(store.size).toBe(0);
  });

  it("DB が失敗しても描画して返す", async () => {
    const { request, first } = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    first.mockRejectedValueOnce(new Error("down"));

    expect(await request("/foo")).toMatchObject({ body: "v1", status: null });
    log.mockRestore();
  });
});
