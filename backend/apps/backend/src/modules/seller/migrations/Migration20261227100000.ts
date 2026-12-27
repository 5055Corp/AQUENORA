import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227100000 extends Migration {

  override async up(): Promise<void> {
    // Booking deposits paid to the provider directly (providers outside the payout countries).
    this.addSql(`alter table if exists "booking" add column if not exists "direct_pay" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "booking" drop column if exists "direct_pay";`);
  }

}
