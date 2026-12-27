import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226120000 extends Migration {

  override async up(): Promise<void> {
    // Sellers outside the payout countries: buyers pay them directly (bank or mobile money details).
    this.addSql(`alter table if exists "seller" add column if not exists "direct_pay" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "direct_pay";`);
  }

}
