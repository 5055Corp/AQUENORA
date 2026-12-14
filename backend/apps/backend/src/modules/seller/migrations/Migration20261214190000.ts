import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214190000 extends Migration {

  override async up(): Promise<void> {
    // Where the appointment is, when the provider comes to the customer (cleaners, mobile spas).
    this.addSql(`alter table if exists "booking" add column if not exists "address" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "booking" drop column if exists "address";`);
  }

}
