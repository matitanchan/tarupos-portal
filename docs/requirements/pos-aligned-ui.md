# 要件定義: taruPOS 仕様準拠ポータルUI

## 1. 目的
[POS_SPECIFICATION.md](../../POS_SPECIFICATION.md)（`AppDatabase` schemaVersion 9）のデータ構造・機能に合わせ、ポータル側のダミーデータ・画面構成・売上登録・ジャーナル確認・マスタ表示を実POSと整合させる。

## 2. 対応する主なPOS仕様
- **店舗 (`StoreInfo`)**: マルチサークル切替の単位（`storeId`, `storeName`, `registerId`）
- **イベント (`Events`)**: `eventId`, `eventName`, `eventShopName`（出店名/スペース）, `eventLocation`（会場）
- **商品・部門・税区分 (`Items` / `Dept` / `Tax`)**: `barcodeId`, `dept`, `taxType`, `isTaxIncluded`（内税/外税）, `allowQuantityChange`, `allowDiscount`, `allowCashlessDiscount`
- **決済方法 (`PaymentGroups` / `PaymentMethods`)**: `methodType`（`cash` / `credit` / `code` / `emoney` / `gift` / `other`）, `linkType`, `allowCashlessDiscount`
- **割引 (`CashlessDiscountSettings` / `BundleDiscountRules` / `TransactionDiscounts`)**: `bundle` / `cashless` の割引種別・金額明細
- **取引 (`Transactions` / `TransactionItems` / `TransactionPayments` / `TransactionDiscounts`)**:
  - 取引種別: `sales`（売上）, `deposit`（入金）, `withdrawal`（出金）, `open`（開局）, `check`（点検）, `settlement`（精算）
  - ステータス: `completed`（完了）, `cancelled`（取消/返品済）
  - 金額内訳: `totalAmount`（税込・割引後）, `subtotalAmount`（税抜小計）, `taxAmount`（消費税合計）, `taxInfo`（税率別内訳）
  - 決済明細: 複数決済併用・現金お釣り（`receivedAmount` / `changeAmount`）・返金（`refund`）

## 3. 画面変更方針
- **`/` ダッシュボード**: 税込売上・税抜/消費税内訳・割引合計・取引件数（返品除外）・決済方法別売上・部門別売上・POS同期/残少アラート
- **`/sales` ジャーナル確認**:
  - 取引種別（売上 / 入金 / 出金 / 開局 / 点検 / 精算）・ステータス（完了 / 取消）・チャネルフィルタ
  - 行クリックで**ジャーナル詳細モーダル**を表示（商品明細・単品値引き・バンドル/キャッシュレス割引・税率別内訳・決済明細・お釣り・全返品シミュレーションボタン）
  - Webからの売上登録（`SaleCreateModal`）を POS 仕様に合わせ、商品・数量・単品値引き・キャッシュレス割引・決済方法を選択して `Transactions` 形式で登録
- **`/products` 商品・部門・税区分マスタ**: タブ切替（商品 `Items` / 部門 `Dept` / 消費税 `Tax`）でバーコードや各種制御フラグを表示
- **`/analytics` 売上分析**: 部門別・決済方法別・イベント別の集計と割引額・原価回収率
- **`/masters` 店舗・イベント・決済・割引マスタ**: `StoreInfo`, `Events`, `PaymentMethods`, `CashlessDiscountSettings`, `BundleDiscountRules` の確認画面
- **`/sync` POS同期・競合解決**: 既存端末一覧・競合解決に加え、`pending_stripe_transactions` 相当の保留決済状態を表示

## 4. 受け入れ条件（テスト観点）
1. **POS計算ロジック (`utils/pos.ts`)**
   - 内税商品・外税商品・非課税商品の税抜小計／消費税額／税込合計が正しく算出される
   - 単品値引き（`subtract` / `percent`）とバンドル/キャッシュレス割引を反映した合計金額が負にならない（0円クランプ）
   - `taxInfo` が税率ごとに集約される
   - 取引種別・ステータス・店舗・イベント・期間によるフィルタが正しく機能する
2. **既存テストとの互換性**
   - 既存テストを壊さず、全テストがパスし `npm run build` が成功する
