# Google Shopping free listings

AQUENORA sends shops' products to Google so they can show for free in Google Search, Images, Lens and (in South Africa) the Shopping tab. Shoppers who tap a listing land on the product in the seller's store.

## How it works

- **One account for all shops.** AQUENORA has one Google Merchant Center account, which Google converts to a marketplace (multi-seller) account. Each product carries its shop's ID (`external_seller_id`). If one shop breaks Google's rules, Google only takes down that shop's products.
- **One feed per country shops ship from**, priced in that country's currency:
  `https://app.aquenora.com/google-shopping/ng.xml`, `/gh.xml`, `/za.xml`, `/ke.xml` and so on.
  To see which countries have products: `https://api.aquenora.com/store/google-shopping` (needs the publishable key header).
- **Which products go in:** shops that show in AQUENORA search and can take orders, unless the seller turned off **Settings → Show my products on Google Shopping**. The products have to be published, have a photo, and be in stock or made to order. Digital downloads, bookings and services are left out because Google Shopping doesn't list them.
- **Prices:** the product's price in the shop's currency. For products with options, it's the lowest price (the "From" price on the store).
- **Delivery:** the cheapest delivery option the shop has set for its own country. For shops that sell abroad, also for the UK, US, Canada, Ireland, Germany, France, Netherlands, Italy, Belgium, UAE and Australia, where the shop delivers there.
- **Returns:** each shop can write its returns policy in **Settings → Returns and refunds**. It shows on the store under "Returns and refunds". Shops that haven't written one show AQUENORA's standard text. The AQUENORA-wide page is `https://app.aquenora.com/returns`.

Code: `backend/apps/backend/src/lib/google-shopping.ts` (which products, Google's fields) and `app/server.mjs` (the XML feed).

## Countries

Google lists these African countries as supported for free listings: Nigeria, Ghana, Kenya, South Africa, Egypt, Ethiopia, Tanzania, Uganda, Zambia, Zimbabwe and Mauritius. Côte d'Ivoire and Senegal aren't supported yet, so those feeds aren't worth adding. Check Google's current list: https://support.google.com/merchants/answer/160637

## Setting it up (one time, in Merchant Center)

1. **Create the account** at https://merchants.google.com with AQUENORA's business details. Sign in with the same Google account that owns aquenora.com in Search Console.
2. **Website:** enter `https://aquenora.com`. Because aquenora.com is already verified in Search Console as a Domain property, Merchant Center should verify and claim it without anything new. That covers app.aquenora.com and every shop's address (`<shop>.aquenora.com`).
3. **Business info:** add the support email, phone and address, and link the returns page (`https://app.aquenora.com/returns`).
4. **Shipping and returns settings:** the feed carries delivery prices per product. Add a return policy in Merchant Center that matches the returns page.
5. **Ask Google for a marketplace account:** Settings → General → Advanced account setup, then contact Google with the Merchant Center ID and say AQUENORA is a marketplace with many sellers (https://support.google.com/merchants/answer/15108683). It can take a few days.
6. **Add the feeds:** Products → Add products → Add products from a file → "Add a file link". Add one data source per country:
   - Nigeria: `https://app.aquenora.com/google-shopping/ng.xml`, country Nigeria, language English, fetched daily.
   - Ghana: `.../gh.xml` (Ghana). South Africa: `.../za.xml` (South Africa). Kenya: `.../ke.xml` (Kenya).
   - To reach diaspora buyers, add the UK, US, Canada and so on as extra countries on each data source. Google converts the price for buyers there, and only shows products whose shop delivers there.
7. **Turn on free listings:** Growth → Manage programs → Free listings.
8. **Check Diagnostics** after the first fetch. Fix what Google flags, such as a price mismatch on products with options.
