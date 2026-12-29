# taruPOS 現行仕様書（DB構造・機能・画面一覧）

現行コードベース（`AppDatabase` **schemaVersion 9** 時点）の仕様をまとめたドキュメント。

---

## 1. システム構成・技術スタック
- **フレームワーク**: Flutter / Dart (`sdk: ^3.10.7`)
- **状態管理**: `flutter_riverpod` / `riverpod_annotation`
- **ローカルDB**: `drift` / `drift_flutter`（SQLite、`tarupos_database`、`schemaVersion: 9`）
- **セキュアストレージ**: `flutter_secure_storage`（Stripe認証トークン等）
- **ハードウェア・外部連携**:
  - 自動釣銭機: WebSocket（Windows対応）
  - バーコードスキャナ（HC-56TU）: シリアル通信（`flutter_libserialport`）
  - Stripe決済端末: WebSocket（PaymentIntent発行・リーダー連携・リカバリ）
  - レシートプリンタ: ReceiptLine DSL を HTTP POST 送信（`80mm` / `58mm`）
  - Discord通知: Webhook（5チャンネル）
- **対応プラットフォーム**: Windows / Android / macOS / iOS / Linux / Web（自動釣銭機・バーコードスキャナ等は対応プラットフォームのみ有効）

---

## 2. データベース構造（全22テーブル＋動的1テーブル）

### 2.1 店舗・イベント系 (`lib/database/store_event_table.dart`)

#### `StoreInfo`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `storeId` | TEXT | NO | `Uuid().v4()` | 店舗ID |
| `storeName` | TEXT | NO | 初期値 `'店舗名未設定'` | 店舗名 |
| `receiptImage` | TEXT | YES | - | レシートロゴ画像 |
| `nowEvent` | TEXT | YES | - | 現在選択中のイベントID |
| `website` | TEXT | YES | - | WebサイトURL |
| `mailAddr` | TEXT | YES | - | メールアドレス |
| `headerMessage` | TEXT | YES | - | レシートヘッダーメッセージ |
| `footerMessage` | TEXT | YES | - | レシートフッターメッセージ |
| `registerId` | TEXT | NO | 初期値 `'1'` | レジ番号 |

#### `Events`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `eventId` | TEXT | NO | `Uuid().v4()` | イベントID |
| `eventName` | TEXT | NO | - | イベント名 |
| `eventShopName` | TEXT | YES | - | 出店名 / スペース名 |
| `eventLocation` | TEXT | YES | - | 会場 / 配置場所 |

---

### 2.2 商品・部門・消費税系 (`lib/database/item_table.dart`)

#### `Items`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 商品ID |
| `barcodeId` | TEXT | YES | `UNIQUE` | JAN / バーコードID |
| `name` | TEXT | NO | - | 商品名 |
| `price` | INTEGER | NO | - | 単価（円） |
| `taxType` | TEXT | YES | - | `Tax.id` 参照 |
| `isTaxIncluded` | BOOLEAN | NO | `false` | `true`: 内税 / `false`: 外税 |
| `allowQuantityChange` | BOOLEAN | NO | - | 数量変更許可 |
| `allowDiscount` | BOOLEAN | NO | - | 単品値引き許可 |
| `allowCashlessDiscount` | BOOLEAN | NO | `true` | キャッシュレス割引対象 |
| `dept` | TEXT | YES | - | `Dept.id` 参照 |

#### `Dept`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()` | 部門ID |
| `name` | TEXT | NO | - | 部門名 |

#### `Tax`
- 初期データ: `id = '00000000-0000-4000-8000-000000000000'` (`defaultTaxFreeId`), `name = '非課税'`, `taxRate = 0.0`, `symbol = '非'`, `isDefault = true`

| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 税区分ID |
| `name` | TEXT | NO | - | 税区分名 |
| `taxRate` | REAL | NO | - | 税率（%） |
| `symbol` | TEXT | NO | `'非'` | レシート記号 |
| `isDefault` | BOOLEAN | NO | `false` | デフォルト税率フラグ |

---

### 2.3 メニューキー系 (`lib/database/menu_key.dart`)

#### `MenuKeys`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | グループID |
| `status` | TEXT | NO | - | ステータス |
| `weight` | INTEGER | NO | `100` | 表示順ウェイト |
| `menuName` | TEXT | NO | - | グループ表示名 |
| `menuColor` | INTEGER | NO | - | ARGBカラー値 |

#### `MenuKeyItems`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | キーID |
| `weight` | INTEGER | NO | `100` | 表示順ウェイト |
| `menuId` | TEXT | NO | - | `MenuKeys.id` 参照 |
| `itemId` | TEXT | NO | - | `Items.id` 参照 |
| `status` | TEXT | NO | - | ステータス |
| `keyName` | TEXT | NO | - | ボタン表示名 |
| `keyColor` | INTEGER | NO | - | ARGBカラー値 |

---

### 2.4 従業員系 (`lib/database/employee_table.dart`)

#### `Employee`
- 初期データ:
  - 初期管理者: `name = '初期ユーザー'`, `userRole = 'admin'`, `manualId = '99999999'`, `barcodeId = '1000-0000-0001'`, 初期パスコード `'00000'` のSHA-256ハッシュ（`sha256('00000' + id)`）
  - セルフレジ用: `name = 'セルフレジ'`, `userRole = 'selfCheckout'`, `manualId = 'SELFCHECKOUT'`

| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()` | 従業員ID |
| `name` | TEXT | NO | - | 氏名 |
| `userRole` | TEXT | NO | - | ロール（`admin` / `user` / `selfCheckout`） |
| `manualId` | TEXT | NO | `''` | 手入力用従業員コード |
| `barcodeId` | TEXT | NO | - | バーコードID |
| `passcode` | TEXT | NO | `''` | パスコード（`sha256(pin + id)`） |
| `status` | TEXT | NO | - | `'active'` 等 |

---

### 2.5 決済方法系 (`lib/database/payment_table.dart`)

#### `PaymentGroups`
- 初期データ: `id = '00000000-0000-4000-8000-000000000010'` (`defaultPaymentGroupId`), `name = '現金'`, `allowCashlessDiscount = false`

| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | グループID |
| `name` | TEXT | NO | - | グループ名 |
| `color` | INTEGER | NO | - | ARGBカラー値 |
| `isActive` | BOOLEAN | NO | `true` | 有効フラグ |
| `allowCashlessDiscount` | BOOLEAN | NO | `true` | キャッシュレス割引対象（現金は常に `false`） |

#### `PaymentMethods`
- 初期データ:
  - `id = '00000000-0000-4000-8000-000000000020'`: 現金(非連動) (`cash` / `none`)
  - `id = '00000000-0000-4000-8000-000000000021'`: 現金(自動釣銭機) (`cash` / `cashChanger`)

| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 決済方法ID |
| `groupId` | TEXT | NO | - | `PaymentGroups.id` 参照 |
| `name` | TEXT | NO | - | 決済方法名 |
| `methodType` | TEXT | NO | - | `cash` / `gift` / `credit` / `emoney` / `code` / `other` |
| `linkType` | TEXT | NO | - | `none` / `cashChanger` / `stripeCredit` / `square*` / `stores*` |
| `canIssueInvoice` | BOOLEAN | NO | `true` | 領収書発行可否 |
| `canDelete` | BOOLEAN | NO | `true` | 決済取消可否 |
| `canUseSelfRegister` | BOOLEAN | NO | `true` | セルフレジ利用可否 |
| `minAmount` | INTEGER | NO | `0` | 下限金額（円） |
| `isActive` | BOOLEAN | NO | `true` | 有効フラグ |

---

### 2.6 割引・値引き系 (`lib/database/discount_table.dart`)

#### `CashlessDiscountSettings`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | PK, `'default'` | 単一レコードID |
| `isEnabled` | BOOLEAN | NO | `false` | 有効フラグ |
| `discountType` | TEXT | NO | `'percent'` | `'percent'` / `'amount'` |
| `discountValue` | INTEGER | NO | `0` | 割引率(%) または 固定金額(円) |

#### `BundleDiscountRules`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | ルールID |
| `name` | TEXT | NO | - | ルール名（レシート印字名） |
| `discountAmount` | INTEGER | NO | - | 固定値引き額（円） |
| `isActive` | BOOLEAN | NO | `true` | 有効フラグ |

#### `BundleDiscountRuleItems`
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 条件ID |
| `ruleId` | TEXT | NO | - | `BundleDiscountRules.id` 参照 |
| `targetType` | TEXT | NO | - | `'item'` / `'dept'` |
| `targetId` | TEXT | NO | - | `Items.id` または `Dept.id` |
| `requiredQuantity` | INTEGER | NO | `1` | 必要数量 |

---

### 2.7 取引データ系 (`lib/database/transaction_table.dart` & `discount_table.dart`)
※トレーニングモード用に同スキーマの `TrainingTransactions` / `TrainingTransactionItems` / `TrainingTransactionPayments` / `TrainingTransactionDiscounts` テーブルを完全分離で保持。

#### `Transactions` (`TrainingTransactions`)
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `transactionId` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 取引ID |
| `type` | TEXT | NO | - | `'sales'` / `'deposit'` / `'withdrawal'` / `'open'` / `'check'` / `'settlement'` |
| `status` | TEXT | NO | - | `'completed'` / `'cancelled'` |
| `createdAt` | DATETIME | NO | - | 作成日時 |
| `updatedAt` | DATETIME | YES | - | 更新日時 |
| `storeId` | TEXT | NO | - | 店舗ID |
| `registerId` | TEXT | NO | - | レジ番号 |
| `employeeId` | TEXT | NO | - | 担当者ID |
| `eventId` | TEXT | YES | - | イベントID |
| `totalAmount` | INTEGER | NO | - | 合計金額（税込、割引後） |
| `subtotalAmount` | INTEGER | NO | - | 税抜小計（割引按分・再計算後） |
| `taxAmount` | INTEGER | NO | - | 消費税額合計（割引按分・再計算後） |
| `taxInfo` | TEXT | NO | - | 税率別内訳JSON配列（`tax_rate`, `tax_name`, `symbol`, `target_amount`, `tax_amount`） |
| `additionalInfo` | TEXT | YES | - | 拡張JSON（お釣り `changeAmount`、出金理由 `reason`、備考 `message`、点検・精算スナップショット等） |

#### `TransactionItems` (`TrainingTransactionItems`)
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 明細ID |
| `transactionId` | TEXT | NO | - | 取引ID |
| `itemId` | TEXT | NO | - | 商品ID / DEPT ID |
| `barcodeId` | TEXT | YES | - | バーコードID |
| `name` | TEXT | NO | - | 商品名 |
| `price` | INTEGER | NO | - | 単価 |
| `quantity` | INTEGER | NO | - | 数量 |
| `taxRate` | REAL | NO | - | 税率（%） |
| `taxName` | TEXT | YES | - | 税区分名 |
| `taxSymbol` | TEXT | YES | - | 税記号 |
| `isTaxIncluded` | BOOLEAN | NO | `false` | 内税フラグ |
| `discountType` | TEXT | YES | - | 単品値引き種別（`subtract` / `percent`） |
| `discountAmount` | REAL | YES | - | 単品値引き値 |
| `itemTotalPrice` | INTEGER | NO | - | 明細小計（税込、単品値引き後） |
| `dept` | TEXT | YES | - | 部門ID |
| `createdAt` | DATETIME | NO | - | 作成日時 |

#### `TransactionPayments` (`TrainingTransactionPayments`)
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 決済明細ID |
| `transactionId` | TEXT | NO | - | 取引ID |
| `originalPaymentId` | TEXT | YES | - | 返品・返金時の元決済ID |
| `paymentMethodId` | TEXT | YES | - | 決済方法ID |
| `name` | TEXT | NO | - | 決済方法名 |
| `methodType` | TEXT | NO | - | `cash` / `gift` / `credit` / `emoney` / `code` / `other` |
| `linkType` | TEXT | NO | - | `none` / `cashChanger` / `stripeCredit` 等 |
| `amount` | INTEGER | NO | - | 決済金額（現金はお釣り控除後の実収額、返金/出金はマイナス） |
| `paymentType` | TEXT | NO | - | `'payment'` / `'deposit'` / `'withdrawal'` / `'refund'` |
| `status` | TEXT | NO | - | `'completed'` / `'cancelled'` |
| `createdAt` | DATETIME | NO | - | 作成日時 |
| `additionalInfo` | TEXT | YES | - | 拡張JSON（現金受取額 `receivedAmount`、釣銭機投入額 `changerDepositedAmount`、手入力額 `manualInputAmount`、Stripeレスポンス等） |

#### `TransactionDiscounts` (`TrainingTransactionDiscounts`)
| カラム名 | 型 | NULL | デフォルト / 制約 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT | NO | `Uuid().v4()`, `UNIQUE` | 割引明細ID |
| `transactionId` | TEXT | NO | - | 取引ID |
| `discountType` | TEXT | NO | - | `'bundle'` / `'cashless'` |
| `name` | TEXT | NO | - | 割引名（レシート印字名） |
| `amount` | INTEGER | NO | - | 割引金額（正の整数） |
| `createdAt` | DATETIME | NO | - | 作成日時 |

---

### 2.8 接続設定・保留取引系

#### `ConnectionInfo` (`lib/database/connection_info_table.dart`)
キー・バリュー形式（PK: `id`, `endpoint`, `terminalId`）で以下の設定を保存。

| `id` キー | `endpoint` の内容 | `terminalId` の内容 |
| :--- | :--- | :--- |
| `cashChanger` | 自動釣銭機 WebSocket URL（初期 `'ws://localhost:28080'`） | 有効フラグ等 |
| `barcodeScanner` | スキャナ接続ポート設定 | 接続オプション |
| `stripeCredit` | Stripe 決済サーバー WS エンドポイント | リーダーID |
| `receiptPrinter` | ReceiptLine ベースURL（初期 `'http://localhost:8000'`） | JSON（`isEnabled`, `endpoint80mm`, `endpoint58mm`, `paperSize`） |
| `autoLogout` | 自動ログアウト分数（`'0'` で無効） | `''` |
| `selfCheckoutPattern` | セルフレジUIパターン設定 | - |
| `soundSetting` | 操作音・呼出音設定 | - |
| Discord Webhook 各5ch | Webhook URL | `'0'` で無効、それ以外で有効 |

#### `pending_stripe_transactions`（`PendingStripeTransactionRepository.ensureTable` で動的作成）
Stripe 決済中のクラッシュ／通信断に備えた直前取引の永続化テーブル。
- カラム: `id` (PK), `payment_intent_id` (UNIQUE), `reader_id`, `amount`, `payment_method_id`, `payment_method_name`, `cart_json`（`items`, `payments`, `discountList`, `isSplitCashlessDiscount`, `user` をJSON保存）, `created_at`

---

## 3. 画面一覧 (`MenuType`)

| MenuType | 画面名 | 主な役割 |
| :--- | :--- | :--- |
| `salesMenu` | 売上登録モード | 有人レジの商品登録・値引き・支払・会計 |
| `selfCheckout` | セルフレジ | 顧客操作によるバーコード/メニュー登録・一括決済・自動釣銭機/Stripe決済 |
| `gyomuMenu` | 業務選択メニュー | 各機能への遷移、レジ開局、トレーニングモード切替 |
| `journalMenu` | ジャーナル確認 | 取引履歴の検索・フィルタ・詳細閲覧（商品/割引/税/決済内訳）・全返品・レシート再印字 |
| `salesAnalyticsMenu` | 売上分析 | 商品別・部門別・決済別・時間帯別集計、レポート印字 |
| `inspectionSettlementMenu` | 点検・精算 | レジ開局・途中点検・精算（閉局）、在高確認・過不足計算 |
| `cashMovementMenu` | 手入力入出金 | レジ金投入（補充）・出金（回収/異常出金/その他） |
| `cashChangerMenu` | 自動釣銭機管理 | 自動釣銭機の接続確認・在高取得・補充・回収（Windowsのみ） |
| `itemMasterMenu` | 商品マスタ | 商品の追加・編集・削除・バーコードスキャン入力 |
| `deptMenu` | DEPTマスタ | 部門の追加・編集・削除 |
| `menuKeySetting` | メニューキー設定 | メニューグループ・商品ボタン配置・色・並び順管理 |
| `employeeSetting` | 従業員設定 | 従業員の追加・編集・ロール・パスコード管理 |
| `paymentSetting` | 決済方法設定 | 決済グループ・決済方法の追加・編集・削除・割引対象設定 |
| `settingsMenu` | 設定 | 本体設定（下記12タブ） |

### 本体設定 (`SettingsMenu`) のタブ一覧
1. 店舗設定
2. 消費税設定
3. キャッシュレス割引設定
4. バンドル値引き設定
5. 決済端末設定
6. レシート設定
7. バーコード設定（対応プラットフォームのみ）
8. ログアウト設定
9. セルフレジ設定
10. Discord通知設定
11. その他（POSアプリ終了等）
12. データ管理・初期化（取引全削除・工場出荷時リセット）

---

## 4. 主要機能仕様

### 4.1 売上登録・カート管理 (`Cart` / `CartState` / `CalcCart`)
- 商品登録: バーコード/PLU読取、メニューキー押下、DEPT打ち（税率・内税/外税・価格・キャッシュレス割引対象指定）。
- 行操作: 数量変更（`allowQuantityChange`）、単品値引き（固定額 `subtract` / 割合 `percent`、`allowDiscount`）、商品取消。
  - `payments.isNotEmpty` の間は商品追加・取消・数量変更・単品値引き変更がロックされる。
- 明細一覧表示順（`ItemMenu`）: 上から **支払 → 値引（削除ボタンなし）→ 商品**。

### 4.2 値引き・割引機能 (`Discount` / `DiscountCalculator`)
- **バンドル値引き**（固定円引き、商品単位／部門単位／複数個／3点以上／混在）:
  - `type == 'dept'` の商品は `dept` 条件のみにマッチ。
  - 重複消費なし・分岐限定法で最適化（優先順位: **バンドル合計最大 → キャッシュレス込み総割引最大 → カート登録順先頭優先**）。
  - 単品値引き後の構成商品合計を上限にクランプ。
- **キャッシュレス割引**（アプリ全体で1設定、割合%切り上げ または 固定額円）:
  - 決済グループ単位（現金は常に不可）＋商品単位（`allowCashlessDiscount`）で適用可否判定。
  - バンドルに対象・対象外が混在する場合、バンドル値引き額を **有理数（厳密分数）のまま** 按分し、対象残額から割合計算した上で切り上げ。
  - 有人レジ: 分割時適用チェックボックスONで先引き＆分割維持、`payments` 全削除時のみリセット。OFF時は一括対象決済選択時のみ適用し、キャンセル時はロールバック。
  - セルフレジ: 値引き関連チェックボックスはすべて非表示、一括対象決済時に自動適用。
  - 単一決済一括時に割引後が下限金額（`max(minAmount, Stripe時は50円)`）未満になる場合は「決済可能金額まで適用」「適用しない」「キャンセル」を選択可。
  - 割引後残額が 0 円（またはマイナス→0円クランプ）の場合は決済手段を挟まず会計完了。
  - 決済確認画面（`ManualPaymentMenu` / `StripePaymentMenu`）では直接割引適用時に `値引き前金額` と `キャッシュレス割引` を表示。
- **税率按分・消費税再計算**:
  - 割引0件時は既存計算式を維持。割引あり時は税率別税込金額比率で最大剰余法により整数按分し、割戻し計算で税抜・税額を再算出。

### 4.3 決済・返金・異常終了リカバリ
- 複数決済併用（分割決済）・現金手入力と自動釣銭機投入の併用・お釣り自動出金（フォールバック手動出金対応）。
- 全決済画面（`InputAmountPaymentMenu`, `ManualPaymentMenu`, `StripePaymentMenu`）は完了時 `pop(true)` / キャンセル時 `pop(false)` に統一。
- Stripe 異常終了時: 起動後・決済前後で `pending_stripe_transactions` を検知し、照会・全額返金・売上確定（`discountList`・`allowCashlessDiscount` も復元）・破棄のリカバリフローを実行。
- 全返品（`TransactionService.processReturn`）: 元取引・元決済を `'cancelled'` に更新し、現金返金は `withdrawal`、連動/管理返金は `refund` のマイナスレコードを追加。

### 4.4 帳票・レシート印字 (`ReceiptService`)
- ReceiptLine DSL により `80mm` / `58mm` 送信先へ HTTP POST。
- セクション順: トレーニング帯（該当時）→ ヘッダー（ロゴ/店舗名/日時/レジ/伝票ID/担当者）→ タイトル（レシート/領収書/再印字）→ 商品明細 → 値引・割引明細（1件以上時、2件以上で `値引合計` 行出力）→ 税抜小計・消費税等・税率別内訳 → 税込合計 → 支払・お釣り → Stripe控え情報。

### 4.5 トレーニングモード・認証・通知・リセット
- **トレーニングモード**: 売上・点検以外の業務データを `Training*` テーブルへ完全分離保存。釣銭機を実稼働させる場合はメインDBへ `training_adjustment` 調整レコードを記録。
- **従業員認証**: バーコードスキャンまたは手入力コード＋パスコード（SHA-256）。自動ログアウト対応。
- **スタッフコール**: セルフレジからの呼出・エラー時に呼出音＋Discord通知＋従業員認証による解除。
- **Discord通知**: 取引・返品・エラー・呼出・点検/釣銭機補充回収の各イベントをチャンネル別Webhookへ送信。
- **データ管理・初期化**: 取引履歴全削除（本番/トレーニング個別指定可）、工場出荷時リセット（`SettingsResetService`）。
