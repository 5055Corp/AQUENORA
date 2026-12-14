import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214210000 extends Migration {

  override async up(): Promise<void> {
    // Team logins: staff with their own login to a shop.
    this.addSql(`create table if not exists "seller_staff" ("id" text not null, "seller_id" text not null, "email" text not null, "name" text not null, "status" text check ("status" in ('invited', 'active', 'removed')) not null default 'invited', "auth_identity_id" text null, "joined_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "seller_staff_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_seller_staff_seller_id" ON "seller_staff" ("seller_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_seller_staff_deleted_at" ON "seller_staff" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "seller_staff" cascade;`);
  }

}
