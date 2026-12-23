# Star Hub POS + Online Store

Next.js + Supabase. Free hosting: Vercel + Supabase free tier.

## Setup
1. Create a Supabase project. In SQL editor run every file in `supabase/migrations/`, in number order.
2. Settings > API > **Exposed schemas**: add `app`, `inventory`, `orders`.
3. Authentication > Users: add your own user first — the **first user becomes super_admin**; later users are cashiers (change role in Admin > Users).
4. Copy `.env.example` to `.env.local`, fill URL + anon key. `npm run dev`.
5. Deploy: import the repo in Vercel, set the same two env vars. Camera scanning needs HTTPS (Vercel provides it).

## Three separate areas
| Area | Address | Who |
|---|---|---|
| Online shop | `/` | Customers, no account needed |
| POS | `/pos` | Staff |
| Admin | `/admin` | admin and super_admin; cashiers see online orders and reports only |

Staff share one sign-in (`/login`), which opens the area for their role.

## Roles
- **cashier**: /pos (scan, invoice), view online orders and standard reports. Never sees real cost (DB-enforced: `inventory.product_costs` and `orders.sale_item_costs` are admin-only).
- **admin** (shown as Owner): products & pricing (real cost / shown cost / selling price), print stickers, reports with real + standard profit, manage online orders, refunds and voids (Admin > Sales).
- **super_admin** (shown as Developer): everything + receipt and sticker designs, shop details, users/roles.

## Devices
USB/Bluetooth scanners work as keyboard input in the POS box — no change needed. The sticker printer prints through the browser at the template's mm size.

## Notes
- Online checkout validation is in the database (prices come from the server, stock is locked). Add Vercel/Supabase rate limiting or a CAPTCHA if spam appears.
- "Standard" exports use the shown (declared) cost only.

## Drizzle (database browser and typed schema)
Set `DATABASE_URL` in `.env.local` first (see `.env.example`).
- `npm run db:studio`: browse the database at https://local.drizzle.studio
- `npm run db:pull`: refresh `drizzle/schema.ts` after a new Supabase migration

Structure changes still go in `supabase/migrations/`. Do not run `drizzle-kit push`. A Drizzle connection skips the row-level role rules, so only use it in trusted server code.
