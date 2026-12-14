import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214150000 extends Migration {

  override async up(): Promise<void> {
    // The store's size guide: { unit, columns, rows, note } (shown next to Size on product pages).
    this.addSql(`alter table if exists "seller" add column if not exists "size_guide" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "size_guide";`);
  }

}
