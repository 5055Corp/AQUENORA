import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214230000 extends Migration {

  override async up(): Promise<void> {
    // Photos on a booking package (sample shots, the package's rate card), and the shop's rate card.
    this.addSql(`alter table if exists "booking_service" add column if not exists "images" jsonb null;`);
    this.addSql(`alter table if exists "seller" add column if not exists "rate_card" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "booking_service" drop column if exists "images";`);
    this.addSql(`alter table if exists "seller" drop column if exists "rate_card";`);
  }

}
