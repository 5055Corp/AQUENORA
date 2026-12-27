import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227100000 extends Migration {

  override async up(): Promise<void> {
    // Google Shopping free listings (on unless the seller turns it off) and the shop's returns policy.
    this.addSql(`alter table if exists "seller" add column if not exists "google_shopping" boolean not null default true;`);
    this.addSql(`alter table if exists "seller" add column if not exists "returns_policy" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "google_shopping";`);
    this.addSql(`alter table if exists "seller" drop column if exists "returns_policy";`);
  }

}
