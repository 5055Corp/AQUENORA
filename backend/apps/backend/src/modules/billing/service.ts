import { MedusaService } from "@medusajs/framework/utils"
import BillingSettings from "./models/billing-settings"
import PlanPrice from "./models/plan-price"
import ProPayment from "./models/pro-payment"
import EmailPurchase from "./models/email-purchase"
import AiSpend from "./models/ai-spend"

export type Settings = {
  free_commission_percent: number
  pro_commission_percent: number
  trial_days: number
  booking_fee_percent: number
  free_emails_per_month: number
  extra_email_price_ngn: number
}

export const DEFAULT_SETTINGS: Settings = {
  free_commission_percent: 3,
  pro_commission_percent: 1,
  trial_days: 14,
  booking_fee_percent: 3,
  free_emails_per_month: 100,
  extra_email_price_ngn: 20,
}

/**
 * Starting Pro prices: about USD 25 a month, rounded to friendly local amounts (Nov 2026 rates).
 * The AQUENORA team changes them in the admin dashboard ("Plans & pricing").
 */
export const DEFAULT_PRICES: Record<string, { currency_code: string; monthly_price: number }> = {
  NG: { currency_code: "ngn", monthly_price: 38500 },
  GH: { currency_code: "ghs", monthly_price: 375 },
  ZA: { currency_code: "zar", monthly_price: 450 },
  CI: { currency_code: "xof", monthly_price: 15000 },
  SN: { currency_code: "xof", monthly_price: 15000 },
  KE: { currency_code: "kes", monthly_price: 3200 },
  UG: { currency_code: "ugx", monthly_price: 92000 },
  TZ: { currency_code: "tzs", monthly_price: 65000 },
  RW: { currency_code: "rwf", monthly_price: 35000 },
  CM: { currency_code: "xaf", monthly_price: 15000 },
  ZM: { currency_code: "zmw", monthly_price: 650 },
  MW: { currency_code: "mwk", monthly_price: 43000 },
  DI: { currency_code: "usd", monthly_price: 25 },
}

class BillingModuleService extends MedusaService({ PlanPrice, BillingSettings, ProPayment, EmailPurchase, AiSpend }) {
  async getSettings(): Promise<Settings> {
    const [row] = await this.listBillingSettings({}, { take: 1 })
    if (!row) {
      return { ...DEFAULT_SETTINGS }
    }
    return {
      free_commission_percent: Number(row.free_commission_percent),
      pro_commission_percent: Number(row.pro_commission_percent),
      trial_days: Number(row.trial_days),
      booking_fee_percent: Number(row.booking_fee_percent ?? DEFAULT_SETTINGS.booking_fee_percent),
      free_emails_per_month: Number(row.free_emails_per_month ?? DEFAULT_SETTINGS.free_emails_per_month),
      extra_email_price_ngn: Number(row.extra_email_price_ngn ?? DEFAULT_SETTINGS.extra_email_price_ngn),
    }
  }

  /** AI spend so far in a month ("2026-12"), in US dollars. */
  async getAiSpend(month: string): Promise<number> {
    const [row] = await this.listAiSpends({ month }, { take: 1 })
    return row ? Number(row.cost_usd) || 0 : 0
  }

  /** Adds one AI request's cost to the month's total. */
  async addAiSpend(month: string, cost_usd: number): Promise<void> {
    const [row] = await this.listAiSpends({ month }, { take: 1 })
    if (row) {
      await this.updateAiSpends({ id: row.id, cost_usd: (Number(row.cost_usd) || 0) + cost_usd, requests: (Number(row.requests) || 0) + 1 })
    } else {
      await this.createAiSpends({ month, cost_usd, requests: 1 })
    }
  }

  /** Every country's Pro price: saved ones, else the defaults. */
  async getPrices(): Promise<{ country_code: string; currency_code: string; monthly_price: number; is_default: boolean }[]> {
    const saved = new Map((await this.listPlanPrices({})).map((p) => [p.country_code, p]))
    return Object.entries(DEFAULT_PRICES).map(([country_code, d]) => {
      const s = saved.get(country_code)
      return s
        ? { country_code, currency_code: s.currency_code, monthly_price: Number(s.monthly_price), is_default: false }
        : { country_code, ...d, is_default: true }
    })
  }
}

export default BillingModuleService
