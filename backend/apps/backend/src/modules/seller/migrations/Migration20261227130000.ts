import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227130000 extends Migration {

  override async up(): Promise<void> {
    // "Claim your shop" invites: private drafts the owner starts for a business (see models/shop-invite.ts).
    this.addSql(`create table if not exists "shop_invite" ("id" text not null, "token_hash" text not null, "status" text check ("status" in ('open', 'claimed', 'declined', 'cancelled', 'expired')) not null default 'open', "name" text null, "handle" text null, "category" text null, "country_code" text null, "city" text null, "fingerprint" text not null, "expires_at" timestamptz not null, "opened_at" timestamptz null, "ended_at" timestamptz null, "seller_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "shop_invite_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_shop_invite_token_hash_unique" ON "shop_invite" ("token_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_shop_invite_handle" ON "shop_invite" ("handle") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_shop_invite_fingerprint" ON "shop_invite" ("fingerprint") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_shop_invite_deleted_at" ON "shop_invite" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "shop_invite" cascade;`);
  }

}
