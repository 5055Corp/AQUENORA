import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261229120000 extends Migration {

  override async up(): Promise<void> {
    // Sellers outside Nigeria are paid through Flutterwave: their subaccount.
    this.addSql(`alter table if exists "seller" add column if not exists "flutterwave" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "flutterwave";`);
  }

}
