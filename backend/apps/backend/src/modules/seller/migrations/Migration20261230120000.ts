import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261230120000 extends Migration {

  override async up(): Promise<void> {
    // Seven more seller countries (paid through Flutterwave).
    this.addSql(`alter table if exists "seller" drop constraint if exists "seller_country_code_check";`);
    this.addSql(`alter table if exists "seller" add constraint "seller_country_code_check" check ("country_code" in ('NG', 'GH', 'ZA', 'CI', 'SN', 'KE', 'UG', 'TZ', 'RW', 'CM', 'ZM', 'MW', 'DI'));`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "seller" drop constraint if exists "seller_country_code_check";`);
    this.addSql(`alter table if exists "seller" add constraint "seller_country_code_check" check ("country_code" in ('NG', 'GH', 'ZA', 'CI', 'SN', 'DI'));`);
  }

}
