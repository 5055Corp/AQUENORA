import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261231120000 extends Migration {

  override async up(): Promise<void> {
    // Diaspora sellers take card payments through Stripe Connect: their connected account.
    this.addSql(`alter table if exists "seller" add column if not exists "stripe" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "stripe";`);
  }

}
