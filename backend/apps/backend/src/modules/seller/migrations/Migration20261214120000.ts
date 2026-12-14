import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214120000 extends Migration {

  override async up(): Promise<void> {
    // The seller's city ("Ibadan"), shown as "Ibadan, Nigeria" on their store and in shopping.
    this.addSql(`alter table if exists "seller" add column if not exists "city" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "city";`);
  }

}
