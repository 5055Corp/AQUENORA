import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227090000 extends Migration {

  override async up(): Promise<void> {
    // Weekly "How your shop did" email: the seller's on/off switch and what the Monday job remembers.
    this.addSql(`alter table if exists "seller" add column if not exists "weekly_report_off" boolean not null default false;`);
    this.addSql(`alter table if exists "seller" add column if not exists "weekly_report" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "weekly_report_off";`);
    this.addSql(`alter table if exists "seller" drop column if exists "weekly_report";`);
  }

}
