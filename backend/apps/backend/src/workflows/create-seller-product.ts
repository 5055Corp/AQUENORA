import { randomBytes } from "node:crypto"
import { Modules } from "@medusajs/framework/utils"
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import {
  createProductsWorkflow,
  createRemoteLinkStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { SELLER_MODULE } from "../modules/seller"
import { optionMetadata, type ProductOptions } from "../lib/product-options"
import type { Parcel } from "../lib/parcel"
import { syncLowAlerted } from "../lib/low-stock"

/** A new product that starts low (e.g. 1 in stock) isn't alerted until a sale takes it lower. */
const withLowAlerted = (metadata: Record<string, unknown>) => {
  syncLowAlerted(metadata)
  return metadata
}

function productHandle(title: string): string {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item"
  return `${base}-${randomBytes(3).toString("hex")}`
}

export type CreateSellerProductInput = {
  seller_id: string
  title: string
  /** Price in the seller's currency, in whole units (e.g. 28000 for NGN 28,000). */
  price: number
  description?: string
  /** How many the seller has. Kept in product metadata until real inventory is set up. */
  stock?: number
  /** What one item costs the seller to make or buy (for profit). */
  cost_price?: number
  /** Photo addresses (already uploaded); the first is the main photo. */
  images?: string[]
  /** Sizes, lengths, colours... (see lib/product-options). */
  options?: ProductOptions | null
  made_to_order_days?: number | null
  note_prompt?: string | null
  digital?: { files: { id: string; name: string; size: number; mime: string }[]; link?: string | null } | null
  collections?: string[]
  category?: string | null
  subcategory?: string | null
  /** Weight and box size for couriers; null = the shop's usual parcel. */
  parcel?: Parcel | null
  /** "Warn me at" number for low stock alerts (0 or null = off). */
  warn_at?: number | null
}

/**
 * Adds a product to a seller's store: one variant, priced in the seller's currency,
 * published in the default sales channel, and linked to the seller.
 */
export const createSellerProductWorkflow = createWorkflow(
  "create-seller-product",
  function (input: CreateSellerProductInput) {
    const { data: sellers } = useQueryGraphStep({
      entity: "seller",
      fields: ["id", "currency_code"],
      filters: { id: input.seller_id },
      options: { throwIfKeyNotFound: true },
    }).config({ name: "get-seller" })

    const { data: stores } = useQueryGraphStep({
      entity: "store",
      fields: ["id", "default_sales_channel_id"],
    }).config({ name: "get-store" })

    const productInput = transform({ input, sellers, stores }, ({ input, sellers, stores }) => {
      const stock = input.stock ?? 1
      const salesChannelId = stores[0]?.default_sales_channel_id
      return {
        products: [
          {
            title: input.title,
            // Product web handles are unique across all of AQUENORA, so two shops (or one shop
            // twice) can sell something called "Wrap": add a short random ending.
            handle: productHandle(input.title),
            description: input.description,
            images: (input.images ?? []).map((url) => ({ url })),
            thumbnail: input.images?.[0] ?? null,
            status: "published" as const,
            options: [{ title: "Default", values: ["Default"] }],
            variants: [
              {
                title: "Default",
                options: { Default: "Default" },
                manage_inventory: false,
                prices: [{ amount: input.price, currency_code: sellers[0].currency_code }],
              },
            ],
            sales_channels: salesChannelId ? [{ id: salesChannelId }] : [],
            metadata: withLowAlerted({
              stock,
              ...(input.cost_price != null ? { cost_price: input.cost_price } : {}),
              ...optionMetadata(input),
              ...(input.collections?.length ? { collections: input.collections } : {}),
            }),
          },
        ],
      }
    })

    const products = createProductsWorkflow.runAsStep({ input: productInput })

    const links = transform({ input, products }, ({ input, products }) => [
      {
        [SELLER_MODULE]: { seller_id: input.seller_id },
        [Modules.PRODUCT]: { product_id: products[0].id },
      },
    ])
    createRemoteLinkStep(links)

    const product = transform({ products }, ({ products }) => products[0])
    return new WorkflowResponse(product)
  }
)
