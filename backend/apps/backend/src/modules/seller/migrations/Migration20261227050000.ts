import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227050000 extends Migration {

  override async up(): Promise<void> {
    // Product suggestions from a photo used this month and today: { month, used, day, day_used }.
    this.addSql(`alter table if exists "seller" add column if not exists "photo_ai_usage" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "photo_ai_usage";`);
  }

}
