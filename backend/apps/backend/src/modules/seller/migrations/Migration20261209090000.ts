import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261209090000 extends Migration {

  override async up(): Promise<void> {
    // Shop discount codes and each paid order / booking that used one.
    this.addSql(`create table if not exists "discount_code" ("id" text not null, "seller_id" text not null, "code" text not null, "kind" text check ("kind" in ('percent', 'amount')) not null, "value" real not null, "applies_to" text check ("applies_to" in ('all', 'chosen')) not null default 'all', "item_ids" jsonb null, "ends_at" timestamptz null, "min_order" real null, "once_per_customer" boolean not null default false, "max_uses" integer null, "active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "discount_code_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_discount_code_seller_id" ON "discount_code" ("seller_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_discount_code_seller_code_unique" ON "discount_code" ("seller_id", "code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_discount_code_deleted_at" ON "discount_code" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`create table if not exists "discount_use" ("id" text not null, "discount_id" text not null, "seller_id" text not null, "code" text not null, "email" text not null, "source" text check ("source" in ('order', 'booking')) not null, "source_id" text not null, "amount" real not null, "sales" real not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "discount_use_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_discount_use_discount_id" ON "discount_use" ("discount_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_discount_use_seller_id" ON "discount_use" ("seller_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_discount_use_source_id_unique" ON "discount_use" ("source_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_discount_use_deleted_at" ON "discount_use" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`alter table if exists "booking" add column if not exists "discount" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "discount_code" cascade;`);
    this.addSql(`drop table if exists "discount_use" cascade;`);
    this.addSql(`alter table if exists "booking" drop column if exists "discount";`);
  }

}
