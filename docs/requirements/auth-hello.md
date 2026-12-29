# 要件定義: ログイン〜「Hello, 〇〇」表示（MVP）

## 1. 目的
[SPECIFICATION.md](../../SPECIFICATION.md) に基づく総合支援システムの最小縦切り（Vertical Slice）として、PocketBase の Google OAuth2 認証を用いたログイン・ログアウトおよびログインユーザー名の表示を実装・検証する。

## 2. スコープ
### 対象（In Scope）
- Nuxt.js (Vue 3 / TypeScript) の初期構成
- PocketBase JS SDK の導入・接続設定（環境変数 `NUXT_PUBLIC_POCKETBASE_URL`）
- Google OAuth2 ログイン（PocketBase All-in-One `authWithOAuth2({ provider: 'google' })` 方式）
- 未ログイン時: ログインボタンと案内を表示
- ログイン済時: `Hello, {表示名}` とログアウトボタンを表示
  - 表示名の優先順位: `record.name` → `record.email` → `record.username` → `'ユーザー'`
- 認証エラー発生時（許可されていないメールアドレス、通信エラー、ポップアップキャンセル等）のエラーメッセージ表示
- ログアウト処理（`pb.authStore.clear()` によるセッションクリア）
- ページリロード時の認証状態復元（PocketBase の `authStore` 永続化）

### 対象外（Out of Scope）
- PocketBase サーバー側の構築・Google OAuth2 クライアント設定・API Rules 設定（ユーザー側で準備）
- サークル／イベント管理・商品・在庫・POS連携
- 将来の自宅 OIDC 基盤への移行対応（将来は PocketBase 側プロバイダ切替・メール軸で対応）

## 3. 環境変数
| 変数名 | 必須 | デフォルト値 | 説明 |
| :--- | :--- | :--- | :--- |
| `NUXT_PUBLIC_POCKETBASE_URL` | 任意 | `http://127.0.0.1:8090` | 接続先 PocketBase の URL |

## 4. 受け入れ条件（テスト観点）
1. **表示名解決ロジック (`getUserDisplayName`)**
   - `name` がある場合は `name` を返す
   - `name` が空で `email` がある場合は `email` を返す
   - `name` / `email` が空で `username` がある場合は `username` を返す
   - すべて空・`null`・`undefined` の場合は `'ユーザー'` を返す
2. **認証ロジック (`useAuth`)**
   - 初期状態で `pb.authStore` が無効な場合、`isAuthenticated` が `false`、`user` が `null`
   - 初期状態で `pb.authStore` が有効な場合、`isAuthenticated` が `true`、`user` にレコードが設定される
   - `loginWithGoogle()` 成功時、`authWithOAuth2({ provider: 'google' })` が呼ばれ、`isAuthenticated` が `true`、`error` が `null` になる
   - `loginWithGoogle()` 失敗時、`isAuthenticated` は `false` のまま、エラーメッセージが `error` に設定される
   - `logout()` 呼び出し時、`pb.authStore.clear()` が呼ばれ、`isAuthenticated` が `false`、`user` が `null`、`error` が `null` になる
3. **画面表示 (`pages/index.vue`)**
   - 未ログイン時: 「Googleでログイン」ボタンが表示され、`Hello,` は表示されない
   - ログイン済時: `Hello, {表示名}` と「ログアウト」ボタンが表示される
   - エラー発生時: エラーメッセージが画面に表示される
   - ローディング中: ログインボタンが無効化される
4. **動作確認**
   - 自動テスト（Vitest）がすべてパスする
   - `nuxt build` がエラーなく成功する
   - 開発サーバーを起動し、実際の画面（未ログイン状態）の表示・レスポンスを確認する
