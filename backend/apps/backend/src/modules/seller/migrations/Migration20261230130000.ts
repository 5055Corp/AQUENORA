import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261230130000 extends Migration {

  override async up(): Promise<void> {
    // Food orders: opening hours, slots, cut-off, how far ahead, catering.
    this.addSql(`alter table if exists "seller" add column if not exists "food_orders" jsonb null;`);
    this.addSql(`create table if not exists "catering_request" ("id" text not null, "seller_id" text not null, "name" text not null, "email" text not null, "phone" text not null, "occasion" text not null, "event_date" text not null, "guests" integer not null, "menu" text not null, "budget" text null, "service" text not null default 'delivery', "address" text null, "status" text not null default 'new', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catering_request_pkey" primary key ("id"));`);
    this.addSql(`create index if not exists "IDX_catering_request_seller_id" on "catering_request" ("seller_id") where deleted_at is null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "catering_request" cascade;`);
    this.addSql(`alter table if exists "seller" drop column if exists "food_orders";`);
  }

}
