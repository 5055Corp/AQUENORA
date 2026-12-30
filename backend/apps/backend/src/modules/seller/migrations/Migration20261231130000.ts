import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231130000 extends Migration {

  override async up(): Promise<void> {
    // Booking payments on Stripe: the seller's account and the checkout session, to look the payment up.
    this.addSql(`alter table if exists "booking_payment" add column if not exists "stripe" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "booking_payment" drop column if exists "stripe";`);
  }

}
