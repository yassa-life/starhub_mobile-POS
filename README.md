# Star Hub POS + Online Store

Next.js + Supabase. Free hosting: Vercel + Supabase free tier.

## Setup
1. Create a Supabase project. In SQL editor run every file in `supabase/migrations/`, in number order.
2. Settings > API > **Exposed schemas**: add `app`, `inventory`, `orders`.
3. Authentication > Users: add your own user first — the **first user becomes super_admin**; later users are cashiers and start switched off (set the role and tick Active in Admin > Users). Then, in Authentication > Sign In / Providers, turn off **Allow new users to sign up**, so strangers cannot create accounts, and set the minimum password length to 10.
4. Copy `.env.example` to `.env.local`, fill URL + anon key. `npm run dev`.
5. Deploy: import the repo in Vercel, set the same two env vars, and choose the function region closest to your Supabase project (each page asks the database at least once). Camera scanning needs HTTPS (Vercel provides it).

## Three separate areas
| Area | Address | Who |
|---|---|---|
| Online shop | `/` | Customers, no account needed. **On hold** until a developer opens it in Admin > Features |
| POS | `/pos` | Staff |
| Admin | `/admin` | admin and super_admin, by approved feature; cashiers see sales, reports and online orders |

Staff share one sign-in (`/login`), which opens the area for their role.

## Online orders and stock
- An online order takes its items out of stock at once. Confirm or cancel new orders soon: unconfirmed orders can hold at most 20 of one product together (`max_pending` in migration `0011`), after which shoppers are asked to call the shop.
- This limits fake orders but does not stop them. A product with 20 or fewer in stock can still be held until you cancel the order.

## Roles
- **cashier**: /pos (scan, invoice), look up and reprint sales, view online orders and standard reports. Never sees real cost (DB-enforced: `inventory.product_costs` and `orders.sale_item_costs` are admin-only).
- **admin** (shown as Owner): only the features a developer approved: products & pricing (real cost / shown cost / selling price), stickers, receipt and sticker designs, reports with real + standard profit, online orders, refunds and voids (Admin > Sales), discounts.
- **super_admin** (shown as Developer): everything, always + Features, shop details, users/roles.

### Features (Admin > Features)
Each switch is a row `feature:<name>` in `app.settings`; no row means not approved. The database enforces it (`app.can('<name>')` in the policies and functions), so hiding a menu item is never the only protection.
To add one: insert its row in a migration, check `app.can('<name>')` in the policies and functions it needs, add its label to `lib/features.ts` and guard the page with `requireFeature`.

## Stock warnings
Each product has a dot in the POS and in Admin > Products. It compares the stock with the units sold per day over the last 30 days (`selling_rates`, migration `0013`):
- **green**: enough for a week or more
- **yellow**: runs out within a week, or is at its reorder level
- **red**: runs out within 3 days, or is out of stock

The POS shows a popup when it opens and when a product gets closer to running out. The limits are in `lib/stock.ts`; the overview uses the same week in the database.

## Install as an app
Staff pages offer to install the POS as an app (Chrome, Edge, Android). On an iPhone or iPad: Share > Add to Home Screen. Installing needs HTTPS, and the app needs a connection to sell. After changing `app/icon.svg`, make `public/icon-192.png`, `public/icon-512.png` and `app/apple-icon.png` (180 px) again.

## Devices
USB/Bluetooth scanners work as keyboard input in the POS box — no change needed. The sticker printer prints through the browser at the template's mm size.

## Tests
They need the local Supabase containers. Run them one at a time: they set the same switches. The SQL tests roll back; the attack test removes what it made.
- Database rules: `docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/<name>.sql`
- Break-in attempts as visitor, cashier and owner: `node --env-file=.env.local --test supabase/tests/attack.test.mjs`. Run it after every change to a policy or function.

## Notes
- Records in `orders` and `inventory` can only be changed through the database functions, not directly, not even by an owner. New write features need a function too.
- `proxy.ts` sends a strict content security policy. A new outside service (analytics, maps, payments) must be added there, or the browser blocks it.
- Report totals come from `sales_report` and `overview` in the database. Never add them up in the browser: Supabase returns at most 1000 rows per request and stops after 8 seconds.
- Online checkout validation is in the database (prices come from the server, stock is locked). Add Vercel/Supabase rate limiting or a CAPTCHA if spam appears.
- A sale or order is sent with an id and the total on screen: a retry after a lost connection is saved once, and a total that changed is refused.
- The sale on screen and held sales are kept in that browser, so use one POS tab per till.
- Reports > Till cash-up shows what the cash drawer should hold, before your opening float.
- Product photos and pictures in designs go to the public `products` storage bucket (created by migration 0010). Replaced photos are not deleted.
- Receipts and stickers are designed by clicking their parts, in Admin > Receipt design and Admin > Stickers. A receipt made before migration 0014 keeps its HTML design (`invoice_templates.html`) until someone saves in the editor. Links print as QR codes, because paper cannot be clicked. The refund slip is fixed (`REFUND_SLIP` in `lib/template.ts`).
- "Standard" exports use the shown (declared) cost only.

## Drizzle (database browser and typed schema)
Set `DATABASE_URL` in `.env.local` first (see `.env.example`).
- `npm run db:studio`: browse the database at https://local.drizzle.studio
- `npm run db:pull`: refresh `drizzle/schema.ts` after a new Supabase migration

Structure changes still go in `supabase/migrations/`. Do not run `drizzle-kit push`. A Drizzle connection skips the row-level role rules, so only use it in trusted server code.
