import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227050000 extends Migration {

  override async up(): Promise<void> {
    // Monthly AI spend (product suggestions from a photo), for the owner's spend ceiling.
    this.addSql(`create table if not exists "ai_spend" ("id" text not null, "month" text not null, "cost_usd" real not null default 0, "requests" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ai_spend_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ai_spend_month_unique" ON "ai_spend" ("month") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_ai_spend_deleted_at" ON "ai_spend" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ai_spend" cascade;`);
  }

}
