import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227140000 extends Migration {

  override async up(): Promise<void> {
    // Low stock alerts: the seller can turn the "Running low" emails off (see lib/low-stock.ts).
    this.addSql(`alter table if exists "seller" add column if not exists "low_stock_email_off" boolean not null default false;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "low_stock_email_off";`);
  }

}
