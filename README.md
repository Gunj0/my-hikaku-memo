# あなたの比較メモ

https://my-hikaku-memo.com/

## アプリ概要

ガジェットや家電の比較メモ過程を保存できるアプリです。

詳細な要件、設計、画面デザイン方針は docs 配下の文書を参照してください。

## 主要な技術スタック

- Next.js 16 / React 19 / TypeScript
- Auth.js + Google Provider
- Cloudflare D1
- OpenNext for Cloudflare

## セットアップ

```bash
git clone git@github.com:Gunj0/my-hikaku-memo.git
cd my-hikaku-memo
pnpm install
```

### 必要な環境変数

ローカル開発では .env.local と .dev.vars を使います。

- pnpm dev では主に .env.local を使います。
- pnpm preview では Worker ランタイム側の .dev.vars が必要です。

.env.local

```bash
AUTH_SECRET=your-auth-secret
AUTH_GOOGLE_ID=your-google-client-id
AUTH_GOOGLE_SECRET=your-google-client-secret
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

.dev.vars

```bash
NEXTJS_ENV=development
AUTH_SECRET=your-auth-secret
AUTH_GOOGLE_ID=your-google-client-id
AUTH_GOOGLE_SECRET=your-google-client-secret
NEXT_PUBLIC_SITE_URL=http://localhost:8787
```

- NEXT_PUBLIC_SITE_URL は canonical、Open Graph、Twitter Card、robots.txt、sitemap.xml、構造化データの生成基準 URL として利用します。
- ローカル開発では loopback URL に限ってリクエスト URL を補助的に利用します。
- Cloudflare preview / deploy では Worker ランタイムの NEXT_PUBLIC_SITE_URL または SITE_URL に公開 URL を必ず設定してください。
- 本番環境では loopback URL や未設定状態のまま metadata 系を生成しないため、公開 URL 未設定の deploy は失敗します。

### Google OAuth 設定

- 承認済みの JavaScript 生成元に http://localhost:3000 を追加する
- pnpm preview を使う場合は 承認済みの JavaScript 生成元に http://localhost:8787 も追加する
- リダイレクト URI に http://localhost:3000/api/auth/callback/google を追加する
- pnpm preview を使う場合は リダイレクト URI に http://localhost:8787/api/auth/callback/google も追加する
- 本番環境ではデプロイ URL の /api/auth/callback/google を追加する

### Cloudflare D1 設定

1. D1 データベースを作成する
2. wrangler.jsonc の database_id を実際の ID に置き換える
3. Cloudflare の secret に AUTH_SECRET、AUTH_GOOGLE_ID、AUTH_GOOGLE_SECRET を登録する
4. `pnpm db:migrate` でスキーマ（`migrations/` の SQL）を適用する

スキーマは `migrations/` のマイグレーションで管理します。ローカル開発用 D1 へは `pnpm dev` 起動時に自動適用されます（単体実行は `pnpm db:migrate:local`）。本番へは `pnpm deploy` 時に自動適用されます。

## 開発用コマンド

### 開発

```bash
pnpm dev
```

### Lint

```bash
pnpm lint
```

### ユニットテスト

Vitest で `src/**/*.test.{ts,tsx}` を実行します。

```bash
pnpm test:unit
pnpm test:unit:watch
```

### UIテスト

Playwright で未ログイン・ログイン済みの両方のフローを E2E テストできます。

初回・ライブラリアップデート時にはブラウザをインストールします。

```bash
pnpm test:e2e:install
```

テスト実行

```bash
pnpm test:e2e
```

#### ログイン状態のテスト

Google OAuth は E2E から実行できないため、`tests/e2e/auth.setup.ts` が
ローカル D1 に users / sessions の行を直接作り、Auth.js のセッション Cookie を
`tests/e2e/.auth/user.json`（storageState）へ書き出します。
Auth.js は `session.strategy: "database"` なので、この行と Cookie だけでログイン済みとして扱われます。

- ログイン状態のテストは `tests/e2e/*.auth.spec.ts` に置く（`chromium-auth` プロジェクトが自動で拾う）
- 未ログインのテストは従来どおり `tests/e2e/*.spec.ts`（`chromium` プロジェクト）
- テストユーザーの定義は `tests/e2e/support/test-user.ts`。setup で作り直し、全テスト終了後に globalTeardown が削除するため、テストが作ったメモはローカル D1 に残らない
- 未ログインで公開メモを開くテストは `tests/e2e/public-memo.spec.ts`。専用の公開メモを `tests/e2e/support/public-memo.ts` で用意する
- ローカル D1 のテストユーザー行（`e2e-test-user` と `e2e-public-user`）を作成・削除するので、`pnpm test:e2e` はローカル D1 を使う環境（手元または CI）のみで実行すること

### CI

GitHub Actions（`.github/workflows/ci.yml`）が、main への push とプルリクエストで次の 3 ジョブを並列に実行します。

| ジョブ     | 内容                                                                 |
| ---------- | -------------------------------------------------------------------- |
| `check`    | lint、型チェック、ユニットテスト、`pnpm build`                       |
| `opennext` | Cloudflare 向けの OpenNext ビルド                                    |
| `e2e`      | Playwright の E2E。失敗時はレポートを Artifacts に 7 日間残す        |

`e2e` の `AUTH_SECRET` はダミー値で、GitHub の Secrets 設定は不要です。

### ビルド

```bash
pnpm build
```

### Cloudflare 向けプレビューとデプロイ

```bash
pnpm preview
pnpm deploy
```

### 保守

wrangler.jsonc を更新した後の型定義再生成

```bash
pnpm run cf-typegen
```

npmパッケージの更新

```bash
pnpm update --latest
```
