# RestaurantOS — Complete System & Operations Documentation

Dual-surface Next.js 16 + PostgreSQL 17 platform providing an independent **Customer Restaurant Website** (`http://localhost:3000`) and an independent **Restaurant Admin Dashboard** (`http://localhost:3001`) backed by a single shared business logic layer and database.

---

## A. Customer Website Documentation (`http://localhost:3000`)

The Customer Website (`APP_SURFACE=customer`) focuses exclusively on restaurant discovery, dish customization, cart management, checkout, and real-time order tracking. No admin navigation links, buttons, or `/admin` / `/dashboard` routes are exposed on port `3000`.

### 1. Customer Pages Reference

| Page | Route | Purpose | Available Functions & Behavior | API Endpoints Used | Database Tables Involved |
| --- | --- | --- | --- | --- | --- |
| **Homepage** | `/` | Commercial storefront overview showcasing brand identity, offers, categories, and popular dishes | Sticky navbar with live search autocomplete & order-mode selector (`dine_in`, `takeaway`, `delivery`); hero banner with promo quick-copy CTA; browse-by-category strip; Featured & Bestselling dish cards with 1-click add/customize; special promo coupon strip; restaurant hours, location, prep estimate, and footer (`src/app/(customer)/page.tsx`, `src/components/customer/home-view.tsx`) | SSR direct loader `getPublicStorefrontData()`, plus `GET /api/v1/storefront`, `POST /api/v1/coupons/validate` | `restaurants`, `restaurant_settings`, `operating_hours`, `operating_hour_overrides`, `categories`, `dishes`, `dish_inventory`, `dish_variants`, `modifier_groups`, `modifier_options`, `dish_modifier_groups`, `coupons` |
| **Menu / Browse Dishes** | `/menu` | Complete searchable, filterable dish catalog | Search by dish name/category/description; category pills; Pure Veg dietary filter; **Available Only / Including Out of Stock** toggle; sorting (`Featured`, `Price: Low to High`, `Price: High to Low`, `Fastest Prep Time`); orderability enforcement (sold-out / unavailable items display status badge and cannot be added) (`src/app/(customer)/menu/page.tsx`, `src/components/customer/menu-view.tsx`) | SSR `getPublicStorefrontData()`, `GET /api/v1/storefront` | `categories`, `dishes`, `dish_inventory`, `dish_variants`, `modifier_groups`, `modifier_options`, `dish_modifier_groups` |
| **Dish Details** | `/dishes/[slug]` | Detailed dish view with portion variants and add-on customization | High-res photo (`DishImage`), dietary badge, spice level, prep time, live stock countdown (`Only N left`), required single-select variant chooser (e.g. Half / Full), min/max validated add-on modifier groups, quantity stepper capped at live stock, **Add to Cart** (`src/app/(customer)/dishes/[slug]/page.tsx`, `src/components/customer/dish-detail-view.tsx`) | SSR `getPublicDishBySlug()`, `GET /api/v1/dishes/[slug]` | `dishes`, `categories`, `dish_inventory`, `dish_variants`, `modifier_groups`, `modifier_options`, `dish_modifier_groups` |
| **Cart (+ Slide-Over Drawer)** | `/cart` (and Cart Drawer in `CustomerShell`) | Review cart items, adjust quantities, and preview itemized pricing & promo discounts | Increase/decrease quantity or remove items; switch order mode (`delivery`, `takeaway`, `dine_in`); apply/remove promo coupon (`POST /api/v1/coupons/validate` evaluated server-side); displays live subtotal, promo discount, delivery fee (free threshold check), taxes, and estimated payable total (`src/app/(customer)/cart/page.tsx`, `src/components/customer/cart-page-view.tsx`, `src/components/customer/cart-provider.tsx`) | `POST /api/v1/coupons/validate`, `GET /api/v1/storefront` | `coupons`, `coupon_redemptions`, `dishes`, `dish_inventory`, `restaurant_settings` |
| **Step-Based Checkout** | `/checkout` | 3-step validated order placement (`Details -> Payment -> Review & Place`) | Step 1: Order mode (`Delivery`, `Takeaway`, `Dine-in`), customer name, phone, email, saved address pre-fill or delivery address/table selection + special instructions. Step 2: Shows configured payment options (`Cash on Delivery` when `PAYMENT_PROVIDER=manual`; online card stays explicitly disabled with `"Not Configured"` until provider keys are set — zero simulated card payments). Step 3: Final review + idempotent `POST /api/v1/orders` submission (`src/app/(customer)/checkout/page.tsx`, `src/components/customer/checkout-view.tsx`) | `POST /api/v1/orders`, `POST /api/v1/coupons/validate`, `GET /api/v1/account` | `orders`, `order_items`, `order_item_modifiers`, `order_status_events`, `dishes`, `dish_inventory`, `inventory_movements`, `coupons`, `coupon_redemptions`, `dining_tables`, `restaurant_settings`, `outbox_events` |
| **Orders Hub & Lookup** | `/orders` | Quick lookup and access to active & past orders | Authenticated customers see server-fetched order history; guest customers see browser-saved recent orders (with tracking tokens) plus manual lookup form by order number (`SG-xxxx`) and phone number (`src/app/(customer)/orders/page.tsx`, `src/components/customer/orders-hub-view.tsx`) | `GET /api/v1/orders`, `GET /api/v1/orders/[orderNumber]` | `orders`, `order_items`, `order_item_modifiers`, `order_status_events` |
| **Order Confirmation & Live Tracking** | `/orders/[orderNumber]` | Order confirmation summary, itemized receipt, live timeline, and policy-driven cancellation | Unique order number badge (`SG-xxxx`), status timeline (`Placed -> Confirmed -> Preparing -> Ready -> Out for Delivery -> Delivered`), assigned delivery rider snapshot (when out for delivery), manual refresh + 8-second live polling while active, and policy-enforced self-cancellation within customer grace window (`customerCancelGraceSeconds`, pending/confirmed before prep) restoring stock & coupons (`src/app/(customer)/orders/[orderNumber]/page.tsx`, `src/components/customer/order-tracking-view.tsx`) | `GET /api/v1/orders/[orderNumber]`, `POST /api/v1/orders/[orderNumber]/cancel` | `orders`, `order_items`, `order_item_modifiers`, `order_status_events`, `dish_inventory`, `inventory_movements`, `coupon_redemptions`, `coupons`, `outbox_events` |
| **Customer Sign In / Register / Account** | `/login`, `/register`, `/account` | Customer authentication, profile updates, saved addresses, and order history | Sign in / register via Better Auth (`ros_customer` session cookie); update customer name/phone/delivery instructions; save & delete delivery addresses; inspect all past orders (`src/app/(customer)/login/page.tsx`, `src/app/(customer)/register/page.tsx`, `src/app/(customer)/account/page.tsx`, `src/components/customer/customer-auth-views.tsx`) | `POST /api/auth/[...all]`, `GET / PATCH /api/v1/account`, `POST / DELETE /api/v1/account/addresses` | `"user"`, `"session"`, `"account"`, `customer_profiles`, `customer_addresses`, `orders`, `order_items` |

### 2. Customer End-to-End Journey

1. Customer opens `http://localhost:3000`, inspects live kitchen status, active offers (e.g. `WELCOME10`), categories, and featured items.
2. Navigates via Category cards, live Search Bar, or `/menu` to filter available dishes and sort by price or prep time.
3. Clicks **ADD +** or visits `/dishes/[slug]` to choose portion variants and modifier add-ons and add items into the persistent Cart Drawer / `/cart`.
4. Applies a promo code on `/cart`; the backend validates active dates, global usage caps, per-user limits, and minimum subtotal.
5. Completes the 3-step flow on `/checkout` (`Details -> Payment -> Review & Place`). `POST /api/v1/orders` runs inside an atomic tenant PostgreSQL transaction (`ORDER BY id FOR UPDATE` on `dish_inventory` + `dishes`) computing prices, discounts, delivery fee, and tax exclusively server-side, deducting stock exactly once, auto-marking zero-stock dishes unavailable, and saving a sequential `SG-xxxx` order.
6. Customer lands on `/orders/SG-xxxx?token=...`, sees live progress across `Placed -> Confirmed -> Preparing -> Ready -> Out for Delivery -> Delivered` (or cancels inside the configured grace policy before kitchen preparation).

---

## B. Admin Dashboard Documentation (`http://localhost:3001`)

The Admin Dashboard (`APP_SURFACE=admin`) runs independently on port `3001`. Every protected route enforces server-side staff role verification and redirects unauthenticated or non-staff users to `/login`. Every page includes the **"View Website"** link button (`target="_blank"`) in the top-right header opening `http://localhost:3000`.

### 1. Admin Navigation & Pages Reference

Main sidebar navigation is strictly limited to 8 items (`src/components/admin/admin-shell.tsx`):

| Page | Admin URL (`:3001`) | Internal App Route | Purpose | Available Functions & Behavior | API Endpoints Used | Database Tables Involved |
| --- | --- | --- | --- | --- | --- | --- |
| **Admin Sign In** | `/login` | `/admin/login` | Staff authentication gateway | Email/password sign-in via Better Auth (`ros_admin` cookie prefix); checks active staff membership (`owner`, `manager`, `kitchen`, `cashier`, `platform_admin`) before opening dashboard; rejects customer accounts (`src/app/admin/login/page.tsx`, `src/components/admin/admin-login-view.tsx`) | `POST /api/auth/sign-in/email`, `GET /api/v1/admin/session` | `"user"`, `"session"`, `"account"`, `restaurant_members` |
| **1. Dashboard** | `/` | `/admin` | Live restaurant operations overview | Real database metrics for `Today`, `7 Days`, or `30 Days`: Revenue, Orders count, Active/Pending count, Low-Stock count, interactive SVG **Sales Trend** area chart, interactive **Order Channels** stacked chart (`Dine-in`, `Delivery`, `Takeaway`), real Bestselling Dishes leaderboard, Low-Stock alerts, Recent Orders table (`src/app/admin/(protected)/page.tsx`, `src/components/admin/admin-overview-view.tsx`) | SSR `getAdminOverviewAnalytics()`, `GET /api/v1/admin/overview` | `orders`, `order_items`, `dishes`, `categories`, `dish_inventory` |
| **2. Orders** | `/orders` | `/admin/orders` | Live order queue & order lifecycle control | Filter tabs (`All`, `New / Pending`, `Confirmed`, `Preparing`, `Ready`, `Out for Delivery`, `Completed`, `Cancelled`), search by order `#` or customer phone/name, slide-over full order details drawer (items, modifiers, address, payment collection `"Mark Paid"`, event history), state-machine validated transitions (`pending -> confirmed -> preparing -> ready -> out_for_delivery/completed` + `cancelled`), automatic status updates reflected on Customer `:3000` (`src/app/admin/(protected)/orders/page.tsx`, `src/components/admin/admin-orders-view.tsx`) | SSR `listAdminOrders()`, `GET /api/v1/admin/orders`, `PATCH /api/v1/admin/orders/[id]` | `orders`, `order_items`, `order_item_modifiers`, `order_status_events`, `payments`, `dish_inventory`, `inventory_movements`, `outbox_events`, `audit_logs` |
| **3. Dishes** | `/dishes` | `/admin/dishes` | Menu & catalog management | Search & category filters; Create Category modal; Add/Edit Dish slide-over drawer with multipart photo upload (`POST /api/v1/admin/uploads` serving `/api/v1/media/dishes/[filename]`), price, category assignment, prep time, spice level, Pure Veg toggle, Featured flag, Availability toggle, Inventory tracking + initial stock; soft-delete confirmation preserving historical `order_items` snapshots (`src/app/admin/(protected)/dishes/page.tsx`, `src/components/admin/admin-dishes-view.tsx`) | `GET / POST /api/v1/admin/dishes`, `PATCH / DELETE /api/v1/admin/dishes/[id]`, `GET / POST /api/v1/admin/categories`, `PATCH /api/v1/admin/categories/[id]`, `POST /api/v1/admin/uploads` | `dishes`, `categories`, `dish_inventory`, `inventory_movements`, `dish_variants`, `modifier_groups`, `audit_logs` |
| **4. Stock** | `/stock` | `/admin/stock` | Inventory levels & movement ledger | Real-time dish stock overview, low-stock & out-of-stock indicators (`stock_quantity <= reorder_threshold` / `<= 0`), manual stock adjustments (`Restock +`, `Adjust Set / Delta`, reason, note) with `FOR UPDATE` locking, auto-disable at zero stock, and full `inventory_movements` ledger (`src/app/admin/(protected)/stock/page.tsx`, `src/components/admin/admin-stock-view.tsx`) | `GET / PATCH /api/v1/admin/inventory` | `dish_inventory`, `inventory_movements`, `dishes`, `audit_logs` |
| **5. Staff** | `/staff` | `/admin/staff` | Team roster & RBAC management | View staff roster (name, contact email/phone, role badge, active/inactive status — never exposing password hashes); create new staff account (`owner`, `manager`, `kitchen`, `cashier`); update staff role or activate/deactivate access cleanly (`src/app/admin/(protected)/staff/page.tsx`, `src/components/admin/admin-staff-view.tsx`) | `GET / POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/[id]` | `restaurant_members`, `"user"`, `"account"`, `audit_logs` |
| **6. Delivery** | `/delivery` | `/admin/delivery` | Delivery dispatch & courier handoff | Filtered queue of delivery orders showing customer contact, full delivery address & landmark, itemized list, courier dropdown populated from active staff, `"Out for Delivery"` dispatch trigger (requiring `ready` + courier/delivery status), and `"Mark Delivered"` completion (`src/app/admin/(protected)/delivery/page.tsx`, `src/components/admin/admin-delivery-view.tsx`) | `GET /api/v1/admin/orders?orderType=delivery`, `PATCH /api/v1/admin/orders/[id]` | `orders`, `order_items`, `order_status_events`, `restaurant_members`, `audit_logs` |
| **7. Coupons** | `/coupons` | `/admin/coupons` | Promo discount rules & lifecycle | View all coupons and usage counters; create/edit/toggle/remove promo codes supporting `percentage` (basis points, e.g. `1000` = `10%`) and `fixed_amount`, minimum order amount, max discount cap, validity window (`validFrom`..`validUntil`), global usage limit, and per-user limit (`src/app/admin/(protected)/coupons/page.tsx`, `src/components/admin/admin-coupons-view.tsx`) | `GET / POST /api/v1/admin/coupons`, `PATCH / DELETE /api/v1/admin/coupons/[id]` | `coupons`, `coupon_redemptions`, `audit_logs` |
| **8. Settings** | `/settings` | `/admin/settings` | Essential store, tax, delivery & schedule controls | Edit restaurant name, phone, address, description; toggle accepting orders, tax rate (`%` converted to bps), tax-inclusive flag, delivery fee, free delivery threshold, minimum delivery order, prep ETA, grace cancellation window (`seconds`), allowed order types, and 7-day kitchen operating hours (`src/app/admin/(protected)/settings/page.tsx`, `src/components/admin/admin-settings-view.tsx`) | `GET / PATCH /api/v1/admin/settings` | `restaurants`, `restaurant_settings`, `operating_hours`, `audit_logs` |

### 2. Admin Operational Workflow

1. **Menu & Inventory Setup**: Admin signs in on `:3001/login`, opens **Dishes**, uploads food photos, sets prices, categories, availability, and tracked stock in PostgreSQL.
2. **Promo Campaigns**: Configures discount coupons under **Coupons**; customers apply them on `:3000/cart`, validated server-side.
3. **Order Processing**: Incoming orders land under **Orders** (`pending`); authorized staff verify details, advance status (`Confirm Order -> Start Preparing -> Mark Ready`), and optionally mark manual Cash on Delivery paid (`Mark Paid`).
4. **Delivery Fulfillment**: Ready delivery orders appear in **Delivery**; staff assign a courier and click **Out for Delivery** and **Mark Delivered**, updating timestamps (`dispatched_at`, `delivered_at`) and completion metrics reflected on both `:3000/orders/[orderNumber]` and `:3001` **Dashboard** analytics.

---

## C. Technical Documentation

### 1. Architecture & Dual-Surface Design

Both Customer (`http://localhost:3000`) and Admin (`http://localhost:3001`) run from the shared repository via `scripts/run-surface.mjs`:

- **`APP_SURFACE=customer`** runs on `PORT=3000` with `distDir: ".next-customer"` (`next.config.ts`).
- **`APP_SURFACE=admin`** runs on `PORT=3001` with `distDir: ".next-admin"` (`next.config.ts`).
- **Route & API Surface Isolation (`src/proxy.ts`)**:
  - On `:3000`, `/admin/*`, `/dashboard/*`, and `/api/v1/admin/*` return `404` (`/surface-404` or JSON 404).
  - On `:3001`, `/` rewrites to `/admin`, clean admin routes (`/orders`, `/dishes`, `/stock`, `/staff`, `/delivery`, `/coupons`, `/settings`, `/login`) rewrite to `/admin/*`, legacy `/dashboard/*` paths redirect cleanly, and customer-only storefront pages (`/menu`, `/cart`, `/checkout`, `/dishes/[slug]`, `/register`, `/account`) return `404`.
- **Cookie Isolation (`src/server/auth.ts`)**: Dynamic Better Auth `cookiePrefix` per surface (`ros_customer` on `:3000`, `ros_admin` on `:3001`) ensures customer and staff browser sessions do not overwrite each other on `localhost`.
- **CORS Policy (`src/lib/cors.ts`)**: Explicit `ALLOWED_ORIGINS` allowlist (`http://localhost:3000,http://localhost:3001`) handles `OPTIONS` preflight requests with credentials while withholding `Access-Control-Allow-Origin` for untrusted origins.

### 2. Technology Stack

Verified from `package.json`:
- **Framework**: Next.js `^16.5.1` (App Router + Turbopack + `src/proxy.ts`), React `^19.3.1`, TypeScript `^6.0.3`
- **Styling & UI**: Tailwind CSS `^4.3.5`, `lucide-react` `^1.90.0`, `class-variance-authority`, `clsx`, `tailwind-merge`
- **Database & ORM**: PostgreSQL 17 (`postgres:17-alpine` via Docker Compose), Drizzle ORM `^0.45.4`, `pg` `^8.23.1`, `drizzle-kit` `^0.31.11`
- **Authentication & Validation**: Better Auth `^1.7.30` (PostgreSQL adapter + UUID generation), Zod `^4.6.7`, Pino `^10.4.0`
- **Testing**: Vitest `^5.1.2` + `tsx` `^4.23.15` (plus Playwright Chrome automation verified via `scratch/browser-e2e.mjs`)

### 3. Backend Service Modules & Security Architecture

Shared business logic lives under `src/modules/` and executes inside tenant-scoped PostgreSQL transactions (`withTenantTransaction`):
- **`src/modules/catalog/service.ts`**: Storefront DTO aggregation, admin category & dish CRUD, soft deletion (`deletedAt`), stock initialization.
- **`src/modules/inventory/service.ts`**: Atomic `SELECT ... FOR UPDATE` stock locking, `inventory_movements` audit entries, automatic unavailability when tracked stock reaches `0`.
- **`src/modules/coupons/service.ts`**: Server-side promo validation using basis-points percentage precision (`1000 bps = 10%`), minimum order checks, and redemption limits.
- **`src/modules/orders/service.ts`**: Transactional `placeOrder` with deterministic `ORDER BY id FOR UPDATE` locking preventing race-condition overselling, `idempotency_key` replay protection, server-computed totals (`subtotal + tax + deliveryFee - discount`), sequential `SG-xxxx` order numbers, order state transition validation (`ALLOWED_TRANSITIONS`), manual COD collection, delivery courier dispatch, and customer cancellation stock/coupon rollback.
- **`src/modules/analytics/service.ts`**: Live SQL aggregations for dashboard KPI cards, time-bucketed revenue & channel series, bestselling dishes, and low-stock counts (zero static mock data).
- **`src/modules/staff/service.ts`**, **`src/modules/settings/service.ts`**, **`src/modules/account/service.ts`**, **`src/modules/audit/service.ts`**, **`src/modules/rbac/permissions.ts`**, **`src/modules/auth/session.ts`**.

### 4. PostgreSQL 17 Database Schema Overview

Defined across `src/db/schema/` (34 tenant-scoped tables under `ENABLE` and `FORCE ROW LEVEL SECURITY` + 4 Better Auth core tables `"user"`, `"session"`, `"account"`, `"verification"`):
- **Tenancy & Schedule (`tenancy.ts`)**: `restaurants`, `restaurant_domains`, `restaurant_settings`, `operating_hours`, `operating_hour_overrides`, `restaurant_members`, `staff_invitations`
- **Catalog & Inventory (`menu.ts`)**: `categories`, `dishes`, `dish_variants`, `modifier_groups`, `modifier_options`, `dish_modifier_groups`, `dish_inventory`, `inventory_movements`
- **Orders & Tables (`orders.ts`, `tables.ts`)**: `dining_tables`, `orders` (extended in migration `0001_delivery_tracking_columns.sql` with `dispatched_at`, `delivered_at`, `assigned_staff_id`, `assigned_staff_name_snapshot`, `delivery_status`), `order_items`, `order_item_modifiers`, `order_status_events`
- **Cart & Customers (`cart.ts`, `customers.ts`)**: `carts`, `cart_items`, `cart_item_modifiers`, `customer_profiles`, `customer_addresses`
- **Promotions, Payments & System (`promotions.ts`, `payments.ts`, `system.ts`)**: `coupons`, `coupon_redemptions`, `restaurant_payment_configs`, `payments`, `payment_refunds`, `payment_webhook_events`, `outbox_events`, `push_subscriptions`, `notification_logs`, `audit_logs`

PostgreSQL operates with least-privilege roles verified by `src/db/rls/verify-privileges.sql`:
- `restaurantos_migrator` (migrations/schema)
- `restaurantos_app` (fail-closed RLS tenant context via `set_config('app.current_tenant', ...)`)
- `restaurantos_worker` & `restaurantos_platform` (hardened `SECURITY DEFINER` internal schema functions)

### 5. REST API Reference

| Scope | Endpoint | Methods | Purpose |
| --- | --- | --- | --- |
| Health | `/api/health/live`, `/api/health/ready` | `GET` | Liveness and live PostgreSQL readiness probes |
| Auth | `/api/auth/[...all]` | Better Auth handler | Sign in, sign up, sign out, session retrieval (`ros_customer` / `ros_admin`) |
| Customer Public | `/api/v1/storefront` | `GET` | Storefront details, categories, dishes, active coupons |
| Customer Public | `/api/v1/dishes/[slug]` | `GET` | Single dish detail, variants, modifiers, stock |
| Customer Public | `/api/v1/coupons/validate` | `POST` | Server-side coupon discount verification |
| Customer Public | `/api/v1/media/dishes/[filename]` | `GET` | Serves uploaded dish photos from storage directory cleanly on both surfaces |
| Customer Orders | `/api/v1/orders` | `GET`, `POST` | List authenticated customer orders (`GET`); atomic transactional order creation (`POST`) |
| Customer Orders | `/api/v1/orders/[orderNumber]` | `GET` | Guest tracking (with HMAC token / phone) or authenticated customer tracking |
| Customer Orders | `/api/v1/orders/[orderNumber]/cancel` | `POST` | Customer cancellation within grace policy & pre-prep states |
| Customer Account | `/api/v1/account`, `/api/v1/account/addresses` | `GET`, `PATCH`, `POST`, `DELETE` | Profile updates & saved delivery addresses (auth required) |
| Admin (Staff Only) | `/api/v1/admin/session` | `GET` | Authenticated staff profile + RBAC permissions |
| Admin (Staff Only) | `/api/v1/admin/overview` | `GET` | Live analytics KPIs, chart series, top dishes, low stock (`?period=today\|7d\|30d`) |
| Admin (Staff Only) | `/api/v1/admin/categories`, `/api/v1/admin/categories/[id]` | `GET`, `POST`, `PATCH` | Category list, create, rename/toggle |
| Admin (Staff Only) | `/api/v1/admin/dishes`, `/api/v1/admin/dishes/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Dish list, create, update, soft delete |
| Admin (Staff Only) | `/api/v1/admin/uploads` | `POST` | Validated dish image upload (`image/jpeg`, `image/png`, `image/webp`) |
| Admin (Staff Only) | `/api/v1/admin/inventory` | `GET`, `PATCH` | Inventory snapshot, movement ledger, atomic stock adjustments |
| Admin (Staff Only) | `/api/v1/admin/orders`, `/api/v1/admin/orders/[id]` | `GET`, `PATCH` | Admin order queue list/filtering; status transition, delivery assignment, manual payment mark paid |
| Admin (Staff Only) | `/api/v1/admin/staff`, `/api/v1/admin/staff/[id]` | `GET`, `POST`, `PATCH` | Staff list, create staff account, role / active state updates |
| Admin (Staff Only) | `/api/v1/admin/coupons`, `/api/v1/admin/coupons/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Promo code list, create, update, deactivate/delete |
| Admin (Staff Only) | `/api/v1/admin/settings` | `GET`, `PATCH` | Restaurant settings & operating hours updates |
| Webhooks | `/api/v1/webhooks/payments/[provider]/[restaurantId]` | `POST` | Existing HMAC-verified payment webhook processor scaffold |

### 6. Environment Variables (`.env.example`)

- **App / Dual Surface**: `NODE_ENV`, `APP_URL`, `CUSTOMER_APP_URL`, `ADMIN_APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_CUSTOMER_APP_URL`, `NEXT_PUBLIC_ADMIN_APP_URL`, `ALLOWED_ORIGINS`, `LOG_LEVEL`
- **Tenancy Defaults**: `TENANT_MODE`, `DEFAULT_RESTAURANT_SLUG`, `DEFAULT_COUNTRY_CODE`, `DEFAULT_CURRENCY`, `DEFAULT_TIMEZONE`
- **PostgreSQL 17**: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`, `DATABASE_MIGRATION_URL`, `DATABASE_URL`, `DATABASE_WORKER_URL`, `DATABASE_PLATFORM_URL`, `PG_POOL_MAX`
- **Auth & Seed**: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SEED_OWNER_NAME`, `SEED_OWNER_EMAIL`, `SEED_OWNER_PASSWORD`
- **Optional Integrations**: `PAYMENT_PROVIDER`, `FCM_ENABLED`, `AI_ENABLED`, `SMTP_ENABLED`

### 7. Running, Testing, Building & Deploying

```powershell
# 1. Start PostgreSQL 17 (Docker), migrate & verify RLS, seed initial restaurant data
npm run db:up
npm run db:migrate
npm run db:verify
npm run db:seed

# 2. Run BOTH apps independently in development:
npm run dev              # Runs Customer (:3000) & Admin (:3001) concurrently
# Or run separately in two terminals:
npm run dev:customer     # http://localhost:3000
npm run dev:admin        # http://localhost:3001

# 3. Static verification & automated integration/unit tests:
npm run typecheck
npm run lint
npm test

# 4. Build standalone production artifacts & launch production servers:
npm run build            # Builds .next-customer & .next-admin sequentially
npm run start            # Starts Customer (:3000) & Admin (:3001) in production mode
```

**Production Deployment Requirements**:
1. Replace `BETTER_AUTH_SECRET` with a 32+ byte cryptographic secret and enforce HTTPS URLs (`CUSTOMER_APP_URL`, `ADMIN_APP_URL`, `ALLOWED_ORIGINS`).
2. Store uploaded media on persistent volume or S3/object storage rather than container-local `public/uploads/dishes`.
3. Configure Stripe/Razorpay API & webhook secrets before switching `PAYMENT_PROVIDER` away from `manual`.
4. Provision SMTP / FCM credentials and run an external worker process polling `internal_worker.claim_outbox_batch` if email or push alerts are required.

---

## D. Testing & Verification Report

### 1. Summary of Executed Verification Suites

| Test Case / Check | Expected Result | Actual Result | Status |
| --- | --- | --- | --- |
| **PostgreSQL Migration & RLS Verification** (`npm run db:migrate`, `npm run db:verify`, `npm run db:seed`) | Applies `0001_delivery_tracking_columns.sql`, preserves FORCE RLS on all 34 tenant tables, idempotently seeds 5 categories, 7 dishes, 2 coupons, 3 staff | Applied cleanly; `verify-rls.ts` passed; seeded restaurant `Spice Garden`, coupons (`WELCOME10`, `FEAST150`), and staff accounts | **PASS** |
| **TypeScript & ESLint** (`npm run typecheck`, `npm run lint`) | Zero TypeScript compile errors and zero ESLint errors/warnings | `tsc --noEmit` exit `0`; `eslint .` exit `0` | **PASS** |
| **Vitest Unit & Integration Suite** (`npm test`) | All 5 files (`21` tests) pass against PostgreSQL 17 RLS database | **5/5 test files passed, 21/21 tests passed**: `db-security-rls.test.ts` (11), `payments-security.test.ts` (4), `order-lifecycle.test.ts` (1 full 21-step DB/RBAC flow), `better-auth.test.ts` (1), `foundation.test.ts` (4) | **PASS** |
| **Dual Production Build** (`npm run build`) | Both `.next-customer` and `.next-admin` standalone production bundles compile with exit `0` | Customer (`compiled in 6.8s`, 21 static/dynamic pages) & Admin (`compiled in 4.8s`, 21 pages) exited `0` | **PASS** |
| **Surface Separation & CORS** (`scratch/verify-http.mjs` + live Playwright inspection) | `:3000` returns 404 for `/admin*`, `/dashboard*`, `/api/v1/admin/*`, and renders 0 admin links; `:3001` redirects unauth to `/login`, enforces 401/403 on admin APIs, isolates cookies (`ros_admin`), and shows `"View Website"` link to `:3000`; CORS only allows `:3000` & `:3001` | All isolation, auth, cookie prefix, `"View Website"` popup target, and CORS checks passed | **PASS** |
| **Playwright Full Browser E2E & Multi-Breakpoint Visual Audit** (`scratch/browser-e2e.mjs`) | Complete browser journey: responsive inspection across **7 viewports** (`360px`, `390px`, `430px`, `768px`, `1024px`, `1440px`, `1920px`) with zero horizontal overflow (`scrollWidth <= innerWidth`), zero broken images (`complete && naturalWidth > 0`), zero console errors, and zero uncaught page/hydration errors | **PASSED** (`orderNumber: SG-1011`, `dishTitle: Browser Tikka 5384`, `breakpointsTested: 7`): Admin photo upload + dish create + price edit (`₹320 -> ₹350`), Customer cart + `WELCOME10` discount + 3-step COD checkout, stock exhaustion auto-hiding dish from available menu, Admin Orders state progression (`Confirm -> Preparing -> Ready`), mobile `390px` Admin queue, Admin Delivery rider dispatch + Delivered completion, Stock/Staff/Coupons/Settings & Customer `/orders`/`/account` verification, Customer live Delivered page verification, and test dish cleanup | **PASS** |

### 2. Implemented vs. Externally Unconfigured Capabilities

- **Completed & Verified End-to-End**:
  - Two independently runnable web applications on `:3000` (Customer Website) and `:3001` (Admin Dashboard) sharing one backend service layer and PostgreSQL 17 RLS schema.
  - Full dish lifecycle, photo upload/serving, stock locking & movement history, promo coupon validation, server-side totals, Cash-on-Delivery checkout, order cancellation with inventory rollback, staff CRUD, order workflow state machine, delivery rider assignment/completion, and database-driven admin analytics charts.
- **Requires External Configuration (Explicitly Guarded, Not Faked)**:
  - **Online Card Payment Gateway** (`PAYMENT_PROVIDER=manual`): No Stripe or Razorpay merchant credentials are configured in `.env`. Checkout Step 2 accurately disables online card payment with a `"Not Configured"` notice, and `placeOrder` on the backend explicitly rejects `card_online` attempts rather than simulating fake payment confirmation.
  - **Push Notifications** (`FCM_ENABLED=false`), **Transactional Email** (`SMTP_ENABLED=false`), and **AI Features** (`AI_ENABLED=false`): Disabled by `.env` flags; order events safely enqueue to `outbox_events` ready for external provider credentials and background worker activation.
