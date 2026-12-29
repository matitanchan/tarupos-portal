CREATE TABLE "common_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"auto_logout_value" text DEFAULT '0' NOT NULL,
	"self_checkout_unlock_pattern" text DEFAULT 'LRL' NOT NULL,
	"discord_webhook_staff_call" text,
	"discord_webhook_error" text,
	"discord_webhook_transaction" text,
	"discord_webhook_inspection" text,
	"discord_webhook_other" text,
	"discord_notify_receipt_dsl" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consignors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"circle_name" text NOT NULL,
	"representative_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "customer_display_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"category" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"extension" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_display_settings" (
	"store_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"slideshow_interval_seconds" integer DEFAULT 8 NOT NULL,
	"slideshow_muted" boolean DEFAULT true NOT NULL,
	"completion_auto_return_seconds" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "digital_dl_counters" (
	"user_id" text PRIMARY KEY NOT NULL,
	"last_item_seq" integer DEFAULT 0 NOT NULL,
	"last_key_seq" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "digital_dl_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"dl_site_url" text DEFAULT '' NOT NULL,
	"expire_days" integer DEFAULT 365 NOT NULL,
	"max_downloads" integer DEFAULT 5 NOT NULL,
	"active_key_seq" integer,
	"worker_sync_url" text DEFAULT '' NOT NULL,
	"worker_sync_secret" text DEFAULT '' NOT NULL,
	"r2_endpoint" text DEFAULT '' NOT NULL,
	"r2_bucket" text DEFAULT '' NOT NULL,
	"r2_access_key_id" text DEFAULT '' NOT NULL,
	"r2_secret_access_key" text DEFAULT '' NOT NULL,
	"last_synced_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "digital_dl_signing_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"key_seq" integer NOT NULL,
	"public_key" text NOT NULL,
	"label" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"is_preset" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"category_id" uuid NOT NULL,
	"payment_date" text NOT NULL,
	"payee" text NOT NULL,
	"amount" integer NOT NULL,
	"purpose" text NOT NULL,
	"excluded_amount" integer DEFAULT 0 NOT NULL,
	"excluded_reason" text,
	"allocation_ratio" integer,
	"allocation_reason" text,
	"deductible_amount" integer NOT NULL,
	"invoice_file_key" text,
	"invoice_file_name" text,
	"invoice_mime_type" text,
	"invoice_sha256" text,
	"receipt_file_key" text,
	"receipt_file_name" text,
	"receipt_mime_type" text,
	"receipt_sha256" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "external_sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_sale_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"location_id" uuid NOT NULL,
	"sale_date" text NOT NULL,
	"channel" text NOT NULL,
	"total_amount" integer NOT NULL,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "inventory_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"partner_name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"item_id" uuid NOT NULL,
	"movement_type" text NOT NULL,
	"from_location_id" uuid,
	"to_location_id" uuid,
	"movement_date" text NOT NULL,
	"quantity" integer NOT NULL,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "inventory_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"item_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"purchase_date" text NOT NULL,
	"supplier_name" text NOT NULL,
	"quantity" integer NOT NULL,
	"total_cost" integer NOT NULL,
	"memo" text,
	"invoice_file_key" text,
	"invoice_file_name" text,
	"invoice_mime_type" text,
	"invoice_sha256" text,
	"receipt_file_key" text,
	"receipt_file_name" text,
	"receipt_mime_type" text,
	"receipt_sha256" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payment_key_vaults" (
	"user_id" text PRIMARY KEY NOT NULL,
	"credential_id" text NOT NULL,
	"prf_salt" text NOT NULL,
	"iv" text NOT NULL,
	"ciphertext" text NOT NULL,
	"has_stripe_api_key" boolean DEFAULT false NOT NULL,
	"has_etherscan_api_key" boolean DEFAULT false NOT NULL,
	"has_dl_signing_key" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"tax_rate" double precision DEFAULT 0 NOT NULL,
	"symbol" text DEFAULT '非' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "transaction_discounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"transaction_id" uuid NOT NULL,
	"discount_type" text NOT NULL,
	"name" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"transaction_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"barcode_id" text,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"quantity" integer NOT NULL,
	"tax_rate" double precision DEFAULT 0 NOT NULL,
	"tax_name" text,
	"tax_symbol" text,
	"is_tax_included" boolean DEFAULT false NOT NULL,
	"discount_type" text,
	"discount_amount" double precision,
	"item_total_price" integer NOT NULL,
	"dept" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"transaction_id" uuid NOT NULL,
	"original_payment_id" text,
	"payment_method_id" text,
	"name" text NOT NULL,
	"method_type" text NOT NULL,
	"link_type" text NOT NULL,
	"amount" integer NOT NULL,
	"payment_type" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"additional_info" text
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"store_id" uuid NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone,
	"register_id" text NOT NULL,
	"employee_id" text NOT NULL,
	"event_id" text,
	"total_amount" integer NOT NULL,
	"subtotal_amount" integer NOT NULL,
	"tax_amount" integer NOT NULL,
	"tax_info" text DEFAULT '[]' NOT NULL,
	"additional_info" text,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "menu_key_items" ALTER COLUMN "key_color" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "menu_keys" ALTER COLUMN "menu_color" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "payment_groups" ALTER COLUMN "color" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "payment_methods" ALTER COLUMN "chain_id" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "oauth_client" ALTER COLUMN "client_credentials_scopes" SET DEFAULT '{}';--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "is_consignment" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "consignor_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_seq" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_pdf_key" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_pdf_filename" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_pdf_size" bigint;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_pdf_sha256" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_r2_key" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "digital_dl_r2_synced_sha256" text;--> statement-breakpoint
ALTER TABLE "payment_groups" ADD COLUMN "weight" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "weight" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "common_settings" ADD CONSTRAINT "common_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consignors" ADD CONSTRAINT "consignors_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_display_media" ADD CONSTRAINT "customer_display_media_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_display_media" ADD CONSTRAINT "customer_display_media_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_display_settings" ADD CONSTRAINT "customer_display_settings_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_display_settings" ADD CONSTRAINT "customer_display_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_dl_counters" ADD CONSTRAINT "digital_dl_counters_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_dl_settings" ADD CONSTRAINT "digital_dl_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_dl_signing_keys" ADD CONSTRAINT "digital_dl_signing_keys_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_sale_items" ADD CONSTRAINT "external_sale_items_external_sale_id_external_sales_id_fk" FOREIGN KEY ("external_sale_id") REFERENCES "public"."external_sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_sale_items" ADD CONSTRAINT "external_sale_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_sales" ADD CONSTRAINT "external_sales_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_sales" ADD CONSTRAINT "external_sales_location_id_inventory_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_locations" ADD CONSTRAINT "inventory_locations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_from_location_id_inventory_locations_id_fk" FOREIGN KEY ("from_location_id") REFERENCES "public"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_to_location_id_inventory_locations_id_fk" FOREIGN KEY ("to_location_id") REFERENCES "public"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_purchases" ADD CONSTRAINT "inventory_purchases_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_purchases" ADD CONSTRAINT "inventory_purchases_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_purchases" ADD CONSTRAINT "inventory_purchases_location_id_inventory_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_key_vaults" ADD CONSTRAINT "payment_key_vaults_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_discounts" ADD CONSTRAINT "transaction_discounts_transaction_id_transactions_transaction_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("transaction_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_items" ADD CONSTRAINT "transaction_items_transaction_id_transactions_transaction_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("transaction_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_payments" ADD CONSTRAINT "transaction_payments_transaction_id_transactions_transaction_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("transaction_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consignors_user_idx" ON "consignors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "customer_display_media_store_cat_idx" ON "customer_display_media" USING btree ("store_id","category","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "digital_dl_signing_keys_user_seq_uidx" ON "digital_dl_signing_keys" USING btree ("user_id","key_seq");--> statement-breakpoint
CREATE INDEX "digital_dl_signing_keys_user_idx" ON "digital_dl_signing_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "expense_categories_user_idx" ON "expense_categories" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "expenses_user_idx" ON "expenses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "expenses_category_idx" ON "expenses" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "external_sale_items_sale_idx" ON "external_sale_items" USING btree ("external_sale_id");--> statement-breakpoint
CREATE INDEX "external_sales_user_idx" ON "external_sales" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "inventory_locations_user_idx" ON "inventory_locations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "inventory_movements_user_idx" ON "inventory_movements" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "inventory_movements_item_idx" ON "inventory_movements" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "inventory_purchases_user_idx" ON "inventory_purchases" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "inventory_purchases_item_idx" ON "inventory_purchases" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "tax_rates_user_idx" ON "tax_rates" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transaction_discounts_tx_idx" ON "transaction_discounts" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "transaction_items_tx_idx" ON "transaction_items" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "transaction_payments_tx_idx" ON "transaction_payments" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "transactions_user_store_created_idx" ON "transactions" USING btree ("user_id","store_id","created_at");--> statement-breakpoint
CREATE INDEX "transactions_user_store_event_idx" ON "transactions" USING btree ("user_id","store_id","event_id");