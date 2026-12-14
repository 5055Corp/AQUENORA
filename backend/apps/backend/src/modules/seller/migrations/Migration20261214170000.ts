import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214170000 extends Migration {

  override async up(): Promise<void> {
    // Free Pro months already given to an inviter (one for every 3 invited shops that went live).
    this.addSql(`alter table if exists "seller" add column if not exists "referral_bonus_months" integer not null default 0;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop column if exists "referral_bonus_months";`);
  }

}
