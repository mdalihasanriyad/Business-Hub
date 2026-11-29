# Baby Food Gallery Business Hub

Private internal business-management dashboard (ERP, orders, Facebook/Instagram tools). **Not** a public site.
React + TypeScript + Vite + Tailwind on the front; Vercel Serverless Functions + MongoDB Atlas on the back. One repository.

## Status

| Checkpoint | Scope | State |
|---|---|---|
| **1A** | Foundation, secure auth, first-admin setup, protected routes, layout, Bengali/English | **Delivered & approved** |
| **1B** | Products, inventory transactions, batches/expiry, alerts, image upload | **Delivered** |
| **1C** | Customers, orders (exactly-once stock deduction/restoration), payments, invoices | **Approved** |
| **1D** | Suppliers, purchases (stock receipt), supplier payments, expenses + categories | **Delivered — awaiting your local test** |
| **1E** | Dashboard, reports, settings, user accounts (admin/staff) | **Approved — Phase 1 complete** |
| **2A** | Meta connection: secure Facebook/Instagram login, connected Pages & Instagram accounts, verified webhook receiver | **Delivered — awaiting your local test** |
| **2B** | Unified publisher (Facebook + Instagram, cross-posting, scheduling) | **Delivered — awaiting your local test** |
| 2C | Unified inbox (Messenger + Instagram DMs) | Planned |
| 2D | Comment management (Facebook + Instagram) | Planned |
| 2E | Social analytics | Planned |

## Architecture

```
api/[...path].ts     single Vercel function → server/router.ts (REST dispatcher)
server/              env, db (cached MongoClient + indexes), auth (scrypt, sessions), rateLimit, routes/
src/                 components, layouts, pages, features, i18n, lib (api client, query client)
vercel.json          SPA rewrite (excludes /api), security headers + CSP
```

Why one catch-all function instead of one file per endpoint: Vercel Hobby allows 12 functions, each with its own cold start and DB connection. A single router scales to every module with one shared connection. Server code lives in `server/` (not `api/lib/`) because every file under `api/` is deployed as a function.

### Security model
- Passwords: Node `scrypt` (N=16384, r=8, p=1, random salt); policy ≥12 chars with upper, lower, digit.
- Sessions: random 256-bit token in an **HttpOnly, SameSite=Strict, Secure** cookie (`__Host-` prefix in production). Only a SHA-256 hash is stored in MongoDB; sessions expire via a TTL index.
- CSRF: SameSite=Strict **plus** required `X-BFG-Client` header on all mutating requests.
- Rate limiting (MongoDB-backed, works across instances): login 8/15 min per account+IP and 30/15 min per IP; setup 10/15 min per IP.
- Login does a full hash comparison even for unknown emails (no user enumeration by timing) and returns one generic error.
- First admin: no hardcoded credentials. `POST /api/auth/setup` needs the server-only `SETUP_TOKEN`, works only while no admin exists, and uses an atomic lock so concurrent requests cannot create two admins. **Delete `SETUP_TOKEN` from Vercel afterwards** to disable the endpoint.
- Every API input is validated with Zod; unexpected errors return a generic 500 (details only in server logs).

## Local development (no Vercel needed)

Requirements: Node 20+, and a MongoDB (Atlas free cluster, or local `mongod`).

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
#   edit .env → MONGODB_URI, SETUP_TOKEN (generate one with the command inside the file)
npm run typecheck && npm run lint && npm run build     # optional sanity pass
npm run dev
```
- Web app: http://localhost:5173  ·  local API: http://127.0.0.1:3001 (Vite proxies `/api` to it)
- First run: open http://localhost:5173/setup, enter your `SETUP_TOKEN`, create the admin, then delete `SETUP_TOKEN` from `.env`.
- `npm run dev` starts two processes (`scripts/dev-api.ts` runs the same router the Vercel function uses). `npm run dev:vercel` (needs the Vercel CLI) is optional.

MongoDB options (see `.env.example`): Atlas; local standalone (works, transactions use the built-in guarded fallback); local replica set (full transactions, identical to Atlas).

## Deploy (Vercel + GitHub)
1. Push to GitHub, import the repo in Vercel (framework: Vite is auto-detected).
2. Add env vars: `MONGODB_URI`, `MONGODB_DB`, `SETUP_TOKEN`, `SESSION_TTL_DAYS`.
3. In Atlas → Network Access, allow Vercel's egress (`0.0.0.0/0` on the free tier, with a strong DB password and a least-privilege DB user).
4. Open `/setup`, create the admin, then remove `SETUP_TOKEN` and redeploy.

## Conventions for upcoming phases
- Money is stored as **integer poisha** (BDT × 100) to avoid floating-point errors.
- Stock changes only through inventory transactions, inside a MongoDB transaction (Atlas supports them); atomic `$inc` with a `stock >= qty` guard is the fallback for standalone servers.
- New route modules are registered in `server/router.ts`; new pages in `src/App.tsx`; strings go in `src/i18n/translations.ts` (Bengali first, English must have the same keys — enforced by the type checker).

## Checkpoint 1B — Products & Inventory

### API (all require a session; mutations also need the `X-BFG-Client` header)
| Method & path | Purpose |
|---|---|
| `GET /api/products` | search (name/SKU/barcode/brand), filter (category, brand, status, stock, expiry), sort, paginate |
| `GET /api/products/facets` · `GET /api/products/:id` | filter values · product + batches + last 20 transactions |
| `POST /api/products` · `PUT /api/products/:id` | create (optional opening stock) · edit (never touches stock) |
| `DELETE /api/products/:id` | **archive** (admin only) — products with history are never hard-deleted |
| `POST /api/inventory/stock-in` · `stock-out` · `adjust` | the only ways to change stock |
| `GET /api/inventory/transactions` · `batches` · `summary` · `alerts` | ledger, batch list, totals, low-stock/expiry alerts |
| `POST /api/files/product-image` · `GET /api/files/:id` | image upload (≤400 KB, magic-byte checked, stored in MongoDB GridFS) · cached image delivery |

### Stock integrity rules
- `server/inventory.ts → applyStockChange()` is the **only** code that writes `stockQuantity`. In one MongoDB transaction it updates the product (guarded against negative), updates batches, refreshes `nearestExpiry` and appends an immutable `inventory_transactions` record. Orders and purchases in 1C/1D must call it too.
- Removals use **FEFO** (earliest expiry first) unless an explicit batch is chosen. Stock additions go to a batch (`DEFAULT` when none is given); a batch number re-used with a different expiry is rejected.
- Negative stock is refused (`insufficient_stock`). Only an **admin** can pass `allowNegative`; the shortfall is booked to an `UNALLOCATED` batch so product total = sum of batches always holds.
- Without transaction support (standalone MongoDB) the same function runs with guarded single-document updates and reverses applied steps on failure.
- Quantities are whole numbers (pcs, pack, box, bottle, jar, can, sachet, carton, dozen). Money is integer poisha.
- Expiry dates and "today" use Asia/Dhaka (UTC+6).

### Manual test checklist
1. Create a product with opening stock 10, batch `B1`, expiry in 20 days → ledger shows one *Opening* entry; stock 10.
2. Stock in 5 with batch `B2` and a later expiry → two batches; product expiry = B1's.
3. Stock out 12 → B1 emptied first, then 2 from B2 (see batch list on the product page).
4. Stock out 100 → refused (insufficient stock). As admin tick *Allow negative* → allowed, `UNALLOCATED` batch appears.
5. Stock in again with the same batch number but a different expiry → refused (batch expiry mismatch).
6. Sign in as a non-admin (needs a staff user — user management arrives later) → no archive button, no negative option.
7. Upload a large photo → it is resized below 400 KB; replace/remove deletes the old file.

## Checkpoint 1C — Customers & Orders

### Rules the code enforces
- **Order lifecycle:** `pending → confirmed → processing → ready_to_ship → shipped → delivered`; `cancelled` is possible until shipped; `returned` from shipped/delivered. Forward-only; cancelled/returned are final.
- **Stock moves only on confirmation** (`pending → confirmed`): one `sale` ledger entry per product via `applyStockChange()` (FEFO batches). Cancelling or returning a confirmed order puts the stock back into **the exact batches it came from** (`sale_return`), even if the product was archived since.
- **Exactly once:** the order is updated with a filter on its current status + `stockDeducted` flag (a repeat/concurrent request matches nothing → 409), and the ledger has a unique index on (order, product, movement type).
- **Money:** order totals are recomputed on the server (client totals are never trusted). `total = Σ(price − unit discount) × qty − order discount + delivery charge`. Items and prices freeze after confirmation.
- **Customer balance:** `due` goes up by the order total when it becomes billable (confirmed…delivered) and down when cancelled/returned; payments reduce it (it can go negative = credit; shown as "credit"). Payments can be general or applied to one order (cannot exceed the outstanding amount). Refunds are admin-only.
- **Roles:** staff can create customers/orders, confirm, progress orders, cancel *pending* orders and take payments. Admin only: archive customer, cancel a confirmed order, mark returned, refunds, negative-stock override (inventory).
- Customers who owe money cannot be archived. Phone numbers are normalised to `01XXXXXXXXX` and unique.
- Delivery defaults (70 / 120 BDT) and the invoice header are now managed in **Settings** (checkpoint 1E); each order can still override its delivery charge.

### Manual test checklist
1. Create customer `+880 1712-345678`; create another with the same number → refused.
2. New order for that customer: add two products, change a unit price and a unit discount, set an order discount; the summary matches the saved totals. Save **without** confirming → stock and customer due unchanged.
3. Open the order → **Confirm**: product stock drops (Products page / Inventory ledger shows *Sale* linked to the order), customer due = order total. The Confirm button is gone; calling the status API again returns 409.
4. Record a partial payment → order *Partial*, due falls; pay the rest → *Paid*, due 0.
5. As admin cancel a confirmed order → stock returns to the same batches (product page batch table), ledger shows *Sale return*, due decreases; earlier payments remain as credit.
6. Mark another order shipped → delivered → returned (admin): stock restored, *total purchase* adjusts.
7. Order more units than in stock and confirm → fails naming the product; nothing changed (stock, ledger, due).
8. Edit a pending order (items change); edit a confirmed one (only address/notes/method editable).
9. Invoice page → Print preview: sidebar/header hidden, A4-friendly.
10. Archive a customer who owes money → blocked; after paying → allowed. Switch Bengali/English on every new page.

## Checkpoint 1D — Suppliers, Purchases & Expenses

### Rules the code enforces
- **Purchase lifecycle:** `draft → received` or `cancelled`; a `received` purchase can only be reversed (cancelled) by an **admin**. Drafts can be edited freely; after receipt lines and totals are frozen (only supplier invoice no., payment method and notes stay editable).
- **Receiving stock** (`draft → received`) uses `applyStockChange()`: one `purchase` ledger entry per product, with one batch per line (batch number + expiry). The same product may appear on several lines with different batches; the same product + batch twice is rejected. A batch number that already exists with a different expiry date is refused.
- **Exactly once:** the purchase is updated with a filter on its current status + `stockReceived` flag (a repeat request matches nothing → 409), plus the ledger's unique index on (purchase, product, movement type).
- **Cancelling a received purchase** removes exactly those batch quantities again (`purchase_return`). This only works while that stock is still on the shelf; if some was already sold the request fails naming the product and nothing changes (adjust or return first).
- **Supplier balance:** `payable` (what we owe) rises by the purchase total when received and falls when a received purchase is cancelled; payments reduce it (negative = prepaid, shown as "prepaid"). Payments can be general or against one purchase (cannot exceed the outstanding amount); refunds *from* a supplier are admin-only. Suppliers we owe money cannot be archived; supplier names are unique.
- **Cost:** optional "update product purchase price" (default on) sets each product's purchase price to this purchase's unit cost when received (last-cost method). Reversing a purchase does not roll the price back.
- **Expenses:** amounts are positive poisha; categories are editable (seeded once with 9 defaults, Bengali + English names); records are **voided, never deleted** (admin), voided expenses are excluded from totals; the Summary tab shows totals by category and by month for any date range (Dhaka dates).
- Roles: staff can create suppliers/purchases/expenses, receive and edit drafts, pay suppliers. Admin only: archive supplier, reverse a received purchase, supplier refunds, void/restore expenses.
- No new environment variables.

### Manual test checklist
1. Add a supplier; add the same name again → refused.
2. New purchase: pick the supplier, add a product twice with different batch numbers and expiry dates, add a discount and shipping cost; the totals match the saved purchase. Save as draft → stock and supplier payable unchanged; Print invoice works.
3. Open it → **Receive goods**: product stock rises (two batches visible on the product page), Inventory ledger shows *Purchase* linked to the purchase, supplier payable = purchase total, product purchase price = last unit cost (if the option was on). The Receive button disappears; the status API called again returns 409.
4. Make a partial payment → purchase *Partial*, payable falls; pay the rest → *Paid*.
5. Create another purchase with "Receive now" and "Paid now" filled in → received and partly paid in one step.
6. Sell some of that stock (an order), then as admin cancel the received purchase → refused with the product named; nothing changed. Cancel a purchase whose stock is untouched → stock removed, payable reduced, ledger shows *Purchase cancelled*.
7. Receive a purchase using an existing batch number with a different expiry → refused.
8. Expenses: add several across categories and dates; filter by category/date; void one (admin) → it disappears from the totals and the Summary; restore it. Add and rename a category; deactivate it → it vanishes from the add-expense list but old expenses keep their label.
9. Edit a received purchase (only invoice no./method/notes); archive a supplier we owe → blocked; after paying → allowed.
10. Switch Bengali/English on every new page; check the layout on a phone-width window.

## Checkpoint 1E — Dashboard, Reports, Settings & user accounts

### Sign-in and accounts ("admin login")
- Everyone signs in at `/login` with email + password. The **first admin** is still created once at `/setup` with `SETUP_TOKEN` (delete the token afterwards).
- **Settings → Users** (admin): create admin or staff accounts with an initial password, edit name/role, deactivate, reset a password. Deactivating, changing a role or resetting a password signs that user out everywhere. An admin cannot demote or deactivate themselves, so one active admin always remains.
- **Settings → My profile** (everyone): change display name, change password (other devices are signed out, this one stays), or "sign out of all devices".
- Staff cannot open **Reports** or **Settings** (other than their own profile); the dashboard hides cost, expense and profit figures from staff. The server enforces all of this.

### Dashboard
Today's sales, total/pending/delivered orders, total products, stock value*, low-stock and expiring counts, this month's revenue*, expenses* and estimated profit* (*admin only), a 30-day sales chart, orders by status, recent orders, low-stock and expiry alerts. Everything comes from MongoDB in one request.

### Reports (admin) — definitions
- **Revenue** = Σ totals of counted orders (goods after discounts + delivery charges). Counted orders = confirmed … delivered by order date (default) or delivered only — switchable per report.
- **Cost of goods sold** = Σ unit-cost snapshot × quantity (the product's purchase price when the order was created).
- **Gross profit** = revenue − cost of goods sold. **Expenses** = non-voided expenses. **Estimated net profit** = gross profit − expenses.
- Purchases are *not* expenses (that would double-count): their cost reaches profit through cost of goods sold. The profit & loss tab shows stock purchased as information only.
- Tabs: Sales (daily/monthly/yearly), Product sales, Inventory valuation (cost and selling price), Purchases (by supplier and month), Expenses (by category and month), Profit & loss (by month). Every report can be printed.
- Product-level profit excludes delivery charges and order-level discounts (noted on screen).

### Settings (admin)
Business information (printed on invoices, plus footer text), currency code + symbol (changes the sign on every page), default language (applies only to browsers whose user never picked one), delivery charges (inside/outside Dhaka), default minimum stock for new products and the expiry-alert window in days (used by dashboard, inventory and product filters).

### Manual test checklist
1. Sign in as the admin. Open **Settings → Users**, create a staff user, sign out, sign in as that user: no Reports/Settings→business tabs, dashboard shows no profit/cost cards, `/reports` shows "access denied".
2. As admin reset that user's password while they are signed in elsewhere → their old session stops working. Try to deactivate or demote yourself → refused.
3. Change your own password with a wrong current password → refused; with the right one → success; a second browser session is signed out.
4. Settings → Business: set name, address, phone and a footer; open an order invoice and a purchase invoice → they show it.
5. Settings → Delivery: change inside-Dhaka to 80; start a new order for a Dhaka customer → charge 80.00 pre-filled. Change the currency symbol (e.g. `Tk`) → amounts and ৳ labels change everywhere. Set default minimum stock → new product form is pre-filled.
6. Set the expiry window to 10 days → dashboard/inventory/product "expiring soon" use 10 days.
7. Dashboard: numbers match what you see in Orders, Products and Inventory; the chart's bars match recent sales; Pending-orders card opens Orders filtered to pending.
8. Reports → Sales (day/month/year), Product sales, Inventory, Purchases, Expenses, Profit & loss: spot-check against a couple of orders you know. Switch basis to "Delivered only" and confirm totals drop until orders are delivered. Print preview hides menus.
9. Void an expense (admin) → disappears from profit & loss; restore it → returns.
10. Switch Bengali/English on every new page; resize to phone width.

## Checkpoint 2A — Meta (Facebook & Instagram) connection

Everything is optional: without the Meta variables the rest of the app works unchanged and **Settings → Integrations** explains what is missing.

### What it does
- **Settings → Integrations (admin):** *Connect Facebook & Instagram* opens Facebook's consent screen; on return the app imports every Page you granted and the Instagram professional account linked to each, with health checks, *Refresh Page list*, per-account *Disconnect* and *Disconnect everything* (which also revokes the permissions at Meta).
- **Security:** access tokens are encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) before they are stored and are never sent to the browser. Every Graph call carries `appsecret_proof`. The OAuth `state` is single-use, bound to the signed-in admin and expires in 10 minutes (the session cookie is not sent on Facebook's cross-site redirect, so the state is what authorises the callback). Webhooks are accepted only with a valid `X-Hub-Signature-256` HMAC, computed over the raw request bytes, and are de-duplicated.
- **Webhook receiver:** `GET /api/webhooks/meta` (verification handshake) and `POST` (signed events stored in `meta_events`, kept 90 days). It is its own function with body parsing disabled so the signature can be checked; processing of messages/comments arrives in 2C/2D.
- Graph API version defaults to **v25.0** (`META_GRAPH_VERSION`; v26.0 is the newest). Instagram uses *Instagram API with Facebook Login*: the Instagram account must be a professional (Business/Creator) account **linked to a Facebook Page**; it uses that Page's token.

### Meta setup (once)
1. At developers.facebook.com create an app (type **Business**). You are its admin; for your *own* Pages and Instagram account the default **Standard Access** is enough — no App Review is needed while you only use accounts of people with a role on the app (add team members under *App roles*).
2. *Settings → Basic*: copy **App ID** and **App Secret** into `.env` (`META_APP_ID`, `META_APP_SECRET`).
3. Add the **Facebook Login** product (classic) *or* **Facebook Login for Business**. With the latter, create a *Configuration* (token type: user access token; assets: Pages + Instagram accounts; the permissions listed under *Permissions requested* in the Integrations tab) and put its ID into `META_CONFIG_ID`. Leave `META_CONFIG_ID` empty for classic login.
4. Under *Facebook Login → Settings → Valid OAuth Redirect URIs* add the **OAuth Redirect URI** shown in Settings → Integrations. Locally that is `http://localhost:5173/api/meta/callback` (Meta allows `http://localhost` for apps in development mode).
5. Generate `TOKEN_ENCRYPTION_KEY` and `META_WEBHOOK_VERIFY_TOKEN` (commands/notes are in `.env.example`), restart `npm run dev`.
6. Link your Instagram professional account to your Facebook Page (Page → Settings → Linked accounts) if it is not linked yet.
7. Add **Webhooks** to the app and subscribe the *Page* and *Instagram* objects with the **Webhook Callback URL** shown in Integrations plus your verify token. Meta must reach that URL over public HTTPS, so locally you need a tunnel (e.g. `cloudflared tunnel --url http://localhost:5173` or ngrok) — only needed from 2C on, when events matter. Use `npm run test:webhook` to test the receiver without any tunnel.

### Tokens and re-connecting
The ~60-day user token is stored so the Page list can be refreshed; Page tokens obtained from it normally do not expire. The Integrations tab shows the expiry and flags any Page or Instagram account that needs reconnecting (token revoked, password changed, access removed).

### Manual test checklist
1. With no Meta variables: Settings → Integrations lists the missing variables and still shows the two URLs; nothing else in the app changes.
2. Fill the variables, restart: *Connect* → Facebook consent (choose your Page + Instagram) → back on Integrations with a success message; the Page and its Instagram account appear with names and pictures, token expiry is shown, and no missing-permission warning appears.
3. *Check connection* on a Page and on its Instagram account → healthy. *Refresh Page list* works.
4. Run `npm run test:webhook` while `npm run dev` is running: all five checks pass and the *Webhook events received* counter increases by one. (With a tunnel, Meta's *Verify and save* and *Send to my server* do the same.)
5. Disconnect one Page → it and its Instagram account disappear; reconnect restores them. *Disconnect everything* clears the tab (and the app disappears from Facebook → Settings → Business integrations).
6. Try the flow as a non-admin user: the Integrations tab and `/api/meta/*` are not available.
7. Switch Bengali/English; check the tab at phone width.

## Checkpoint 2B — Unified publisher (Facebook + Instagram)

**Social** (menu) lists every post with its status; **New post** opens the composer. The same screen is reachable from a product (**Share on social**), which pre-fills the text and imports the product photo.

### How it works
- **Cross-posting:** tick any connected Pages and Instagram accounts; one post goes to all of them, with an optional separate Instagram caption. Each account has its own result (published / failed with Meta's reason / link to the live post). *Publish now* also works as **Retry**: accounts that already succeeded are never posted to twice.
- **Content rules enforced before anything is sent:** Instagram needs at least one image, caption ≤ 2200 characters, ≤ 30 hashtags, ≤ 10 images (carousel); a Facebook link cannot be combined with photos. Images are converted in the browser to **JPEG** (the only format Instagram accepts) and centre-cropped into Instagram's 4:5 … 1.91:1 range; in a carousel every image is cropped to the first image's shape (Instagram does this anyway). Facebook: text, link, one photo or a multi-photo post.
- **Scheduling:** pick a date/time (Dhaka time, up to 75 days ahead). Scheduled posts are published by `GET|POST /api/cron/publish`, protected by `CRON_SECRET`. Vercel's free plan only allows a daily cron, so `.github/workflows/publish-scheduler.yml` (free GitHub Actions) calls it every 5 minutes — add the repository secrets `SITE_URL` and `CRON_SECRET`; expect a few minutes of delay. `vercel.json` also keeps a daily safety-net cron. Locally, `npm run dev` checks for due posts every minute.
- **Images need a public address:** Meta downloads the pictures itself, so `PUBLIC_BASE_URL` must be your public https site (locally: your tunnel URL). Images are served through signed links (`/api/media/<id>.jpg?sig=…`), so drafts stay private until publishing.
- **Safety:** a post interrupted mid-publish (e.g. a crashed function) is marked failed instead of being silently repeated — check the Page, then retry. If a token has been revoked, the account is flagged *needs reconnecting* in Integrations.
- Staff and admins can both use Social; connecting accounts stays admin-only.

### Manual test checklist
1. Settings → Integrations shows your Page and Instagram account as *Active* (checkpoint 2A).
2. **New post**: tick the Page only, write text, *Publish now* → status *Published*, with a *View post* link that opens the live post.
3. Tick Page + Instagram, add one photo (try a very wide or very tall picture — it is cropped to fit), publish → both accounts show *Published* (needs `PUBLIC_BASE_URL` reachable by Meta). Try a PNG/WebP photo: it is converted to JPEG.
4. Add 3 photos → Facebook gets a multi-photo post, Instagram a carousel.
5. Try to publish to Instagram without an image, with a 2300-character caption, or a link plus photos on Facebook → blocked with a clear message.
6. **Schedule** a post 5 minutes ahead → it shows *Scheduled*; it is published by the scheduler (locally within a minute of the time; in production by the GitHub workflow, a few minutes late). *Cancel schedule* returns it to a draft.
7. Break one target (e.g. disconnect the Instagram account in Integrations, then publish both) → the Page succeeds, Instagram shows the reason, the post is *Partly published*; reconnect and press *Retry* → only Instagram is posted.
8. From a product page press **Share on social** → text and photo are pre-filled.
9. Switch Bengali/English; check the composer at phone width.

### Known limits
- Videos, Reels and Stories are not supported yet.
- Instagram allows a limited number of API-published posts per 24 hours (Meta documents roughly 50–100); the app does not count them.
- Deleting a post here removes only the local record; a live post must be deleted on Facebook/Instagram.
- The publishing code has been checked statically only and has never run against Meta.
# Business-Hub
