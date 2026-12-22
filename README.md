# Ashish Kitchen (RestaurantOS)

Multi-surface restaurant operations and online ordering platform built with **Next.js 16**, **React 19**, **Express 5**, **Socket.IO**, **PostgreSQL 17 (Drizzle ORM + RLS)**, and **Better Auth**.

## Surfaces & Ports

| Surface | URL | Purpose |
| :--- | :--- | :--- |
| **Customer Website** | `http://localhost:3000` | Menu, Veg/Non-Veg filtering, Dine-in / Takeaway / Delivery, Cart, Checkout, Order Tracking, Customer Account |
| **Admin Console** | `http://localhost:3001` | Dashboard, Orders, POS Billing, Tables & QR, Delivery & Partner App, Dishes & Categories, Stock, Coupons, Staff / Attendance / Payroll, Reports, Settings |
| **Shared API + Socket.IO** | `http://localhost:4000` | REST API (`/api/v1/*`), Better Auth (`/api/auth/*`), real-time order & table updates |

## Tech Stack

- **Frontend**: Next.js 16 (App Router), React 19, Tailwind CSS v4, Lucide Icons
- **Backend**: Express 5, Socket.IO, Pino logger, Zod
- **Database**: PostgreSQL 17, Drizzle ORM, Row-Level Security (RLS) multi-tenant isolation
- **Auth**: Better Auth (Email/Password + optional Google & Facebook OAuth)
- **Payments**: Manual / Counter + Razorpay online & card checkout (`PAYMENT_PROVIDER`)
- **Testing**: Vitest (`npm test`), Playwright (`npm run test:e2e`)

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   Update `BETTER_AUTH_SECRET` (32+ chars) and optional OAuth / Razorpay keys if needed.

3. **Start PostgreSQL, migrate, and seed**
   ```bash
   npm run db:up
   npm run db:migrate
   npm run db:seed
   ```

4. **Run in development**
   ```bash
   npm run dev
   ```
   Or build and run in production mode:
   ```bash
   npm run build
   npm run start
   ```

## Default Seeded Accounts

Default password for seeded accounts: `ChangeMe123!`

| Surface | Role | Email |
| :--- | :--- | :--- |
| Admin (`:3001`) | Owner | `owner@spicegarden.in` |
| Admin (`:3001`) | Manager | `manager@spicegarden.in` |
| Admin (`:3001`) | Chef | `chef@spicegarden.in` |
| Admin (`:3001`) | Staff | `staff@spicegarden.in` |
| Admin (`:3001`) | Delivery Partner | `delivery@spicegarden.in` |
| Customer (`:3000`) | Customer | `customer@spicegarden.in` |

## Optional Social Sign-In (Google & Facebook)

Add these keys to `.env` and restart the server to enable OAuth redirects on `/login` and `/register`:

- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (Redirect URI: `http://localhost:3000/api/auth/callback/google`)
- `FACEBOOK_CLIENT_ID` & `FACEBOOK_CLIENT_SECRET` (Redirect URI: `http://localhost:3000/api/auth/callback/facebook`)

## Useful Scripts

```bash
npm run typecheck   # TypeScript check (tsc --noEmit)
npm run lint        # ESLint
npm run test        # Vitest unit & integration tests
npm run db:verify   # Verify PostgreSQL RLS policies
```
