import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214090000 extends Migration {

  override async up(): Promise<void> {
    // Reminders sent to sellers whose shop has no products yet: { sent: [{ step, at }] }.
    this.addSql(`alter table if exists "seller" add column if not exists "nudges" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "nudges";`);
  }

}
