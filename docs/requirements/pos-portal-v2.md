# 要件定義: taruPOS Web管理ポータル v2（確定版）

## 1. 方針・削除対象
以下を削除し、[POS_SPECIFICATION.md](../../POS_SPECIFICATION.md) に完全準拠した **マスタ管理・ジャーナル・点検/精算・売上分析・設定配信** のポータルへ一本化する（DB連携はまだ行わずインメモリ mock で動作）。

### 削除済ファイル
- `pages/expenses.vue`（経費管理）
- `pages/tax-report.vue`（確定申告サポート）
- `pages/consignment.vue`（委託清算）
- `pages/inventory.vue`（拠点別在庫）
- `pages/restock.vue`（入荷・入庫）
- `pages/masters.vue`（各専用ページへ分割）
- `utils/consignment.ts` / `tests/utils/consignment.test.ts`

## 2. 確定仕様
1. **全POSマスタのWeb CRUD**:
   - `/events`: `Events`（店舗別イベント・出店名・会場）
   - `/products`: `Items` / `Dept` / `Tax`（3タブ CRUD）
   - `/menu-keys`: `MenuKeys` / `MenuKeyItems`（カラー選択、商品割当、**ドラッグ＆ドロップ並び替え**＋↑/↓ボタン）
   - `/payments`: `PaymentGroups` / `PaymentMethods`（現金グループはCL割引常に不可）
   - `/discounts`: `CashlessDiscountSettings` / `BundleDiscountRules` / `BundleDiscountRuleItems`
   - `/employees`: `Employee`（パスコードは `sha256(pin + id)` でハッシュ化、平文は非保持）
2. **閲覧・分析**:
   - `/`: ダッシュボード（税込売上・税抜/税額・割引合計・取引件数・時間帯別推移［プルダウン＋ホバー個数］・ランキング・同期通知）
   - `/sales`: ジャーナル確認（**伝票ID検索**・**レジ番号フィルタ**・種別/状態フィルタ・詳細モーダル・全返品シミュレーション・Web売上登録）
   - `/inspections`: 点検・精算状況（開局/点検/精算・過不足・決済内訳）
   - `/analytics`: 売上分析（イベント・期間・チャネル・部門・決済方法・割引額）
3. **設定データ配信 (`/settings`)**:
   - 店舗設定（`StoreInfo`）
   - ハードウェア系 `ConnectionInfo`（`cashChanger` / `stripeCredit`［WS・リーダーID・**APIキー**］ / `receiptPrinter` / `barcodeScanner`）は **レジ端末プロファイル単位（#1, #2...）** で管理
   - 共通設定（`autoLogout` / `selfCheckoutPattern` / `soundSetting` / Discord Webhook 5ch）
   - 将来の同期 API 経由取得を見据えた **JSON プレビュー / コピー / ダウンロード**

## 3. ジャーナル検索仕様（追記）
- **伝票ID検索 (`transactionIdQuery`)**: 大文字・小文字を区別しない部分一致で `transactionId` を絞り込み
- **レジ番号フィルタ (`registerId`)**: 表示中の取引に含まれるレジ番号（例: `1`, `2`, `WEB`）をプルダウンで絞り込み
- 既存の店舗・イベント・期間・取引種別・ステータスフィルタと AND 条件で併用可能

## 4. 受け入れ条件
1. `hashEmployeePasscode(pin, id)` が `sha256(pin + id)` の64桁16進小文字ハッシュを返す
2. `reorderByIndex(items, from, to)` と `recalculateWeights(items)` が並び順と `weight` を正しく更新する
3. `buildPosSyncPayload(...)` がマスタ・設定・端末プロファイルを含むJSON構造を生成する
4. `filterPosTransactions(...)` が伝票ID（部分一致・大小文字無視）・レジ番号で正しく絞り込める
5. `npm test` および `npm run build` がエラーなく成功する
