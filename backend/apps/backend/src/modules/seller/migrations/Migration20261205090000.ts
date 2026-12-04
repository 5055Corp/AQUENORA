import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261205090000 extends Migration {

  override async up(): Promise<void> {
    // Customer reviews of shops (one per delivered order or finished appointment).
    this.addSql(`create table if not exists "review" ("id" text not null, "seller_id" text not null, "source" text check ("source" in ('order', 'booking')) not null, "source_id" text not null, "item_title" text not null, "product_ids" jsonb null, "service_id" text null, "staff_name" text null, "email" text not null, "customer_name" text null, "status" text check ("status" in ('waiting', 'asked', 'posted', 'hidden')) not null default 'waiting', "ask_at" timestamptz not null, "asked_at" timestamptz null, "rating" integer null, "body" text null, "name" text null, "photo" text null, "posted_at" timestamptz null, "reply" text null, "replied_at" timestamptz null, "report_status" text check ("report_status" in ('none', 'open', 'kept')) not null default 'none', "report_reason" text null, "reported_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "review_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_seller_id" ON "review" ("seller_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_source_id" ON "review" ("source_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_ask_at" ON "review" ("ask_at") WHERE deleted_at IS NULL;`);
    // Bookings the seller added themselves (walk-ins): only real customer bookings can be reviewed.
    this.addSql(`alter table if exists "booking" add column if not exists "manual" boolean not null default false;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_deleted_at" ON "review" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "review" cascade;`);
    this.addSql(`alter table if exists "booking" drop column if exists "manual";`);
  }

}
