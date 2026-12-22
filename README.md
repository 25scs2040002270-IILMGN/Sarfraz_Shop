# SARFRAZ Tyres Resole and Repair Shop — Management System

A production-oriented, single-owner shop management web application for **SARFRAZ Tyres Resole and Repair Shop** (Sir Sayyad Colony, Ramgarh, Jharkhand, India).

## Features
- **Owner Authentication**: `bcryptjs` password hashing, `httpOnly` JWT cookie sessions, login rate limiting, protected routes, and password update.
- **Dashboard & Analytics**:
  - Live KPI cards calculated from PostgreSQL (Today's Sales, Monthly Sales, Total Inventory Items, Low Stock Items, Total Bills Generated, Estimated Monthly Profit).
  - Sales Analytics (Daily / Weekly / Monthly / Yearly graphs + period-over-period comparisons).
  - Financial Analytics (Product Sales, Service Income, COGS from linked products, Purchases, Shop Expenses, Estimated Operating Profit & Net Cash Flow with transparent manual-inventory notes).
  - Inventory Analytics (By Category, By Brand, By Product Quantity, and Low-Stock Alerts).
  - Service Analytics (Tyres Sold, Total Repair Jobs, Puncture Repair Jobs, Tyre Resole Jobs, Other Services).
- **Billing & Invoices**:
  - Non-GST Cash Memo / Bill enforcement while unregistered, with configurable future GST support.
  - Atomic, duplicate-free invoice number generation (`FOR UPDATE` row locking).
  - Inline `+ Custom / Add New` dropdowns for Tyre Category, Brand, Type, Size, and Job/Service Types persisted in PostgreSQL.
  - A4 printable view, server-generated A4 PDF downloads (`pdfkit`), WhatsApp shareable PDF links, invoice editing with full audit trail, and payment tracking (`Cash`, `UPI`, `Card`, `Bank Transfer`, `Other`).
- **Manual Inventory Management**:
  - Add/edit/delete products (tyres, tubes, repair materials, other items), manual increase/decrease/set stock updates, per-product minimum stock thresholds, `LOW STOCK ALERT` notifications, and stock adjustment history.
  - **Strict Rule**: Neither billing nor purchase recording automatically modifies inventory counts.
- **Purchase Management**: Record supplier purchases, partial/unpaid/paid balances, and supplier payments.
- **Shop Expenses**: Full CRUD for operating expenses feeding into profit and financial analytics.
- **Customer & Sales History**: Search by invoice number, customer name, mobile number, vehicle number, date range, and payment status.
- **10 Business Reports (PDF & CSV)**: Daily, Weekly, Monthly, Yearly Sales, Purchases, Expenses, Inventory, Low-Stock, Profit & Loss Summary, and Customer Payment reports.

## Folder Structure
```text
sarfraz tyres/
├── .env.example
├── package.json
├── render.yaml                  # Render backend deployment blueprint
├── scripts/
│   └── run-simultaneous.mjs     # Runs Dev (5173/5000) + Prod (4000) locally
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── app.ts
│       ├── index.ts
│       ├── config/env.ts
│       ├── db/
│       │   ├── embedded.ts
│       │   ├── migrate.ts
│       │   ├── pool.ts
│       │   ├── seed.ts
│       │   └── migrations/
│       │       ├── 001_initial_schema.sql
│       │       ├── 002_stage2_schema.sql
│       │       └── 003_stage3_schema.sql
│       ├── middleware/
│       ├── controllers/
│       ├── routes/
│       └── utils/
└── client/
    ├── package.json
    ├── vercel.json              # Vercel SPA rewrite configuration
    ├── .env.example
    └── src/
        ├── App.tsx
        ├── context/AuthContext.tsx
        ├── lib/
        ├── types/
        ├── components/
        └── pages/
```

## Local Development

1. Copy `.env.example` to `.env` and customize `JWT_SECRET`, `OWNER_PASSWORD`, and database settings.
   - If PostgreSQL is not installed system-wide, set `USE_EMBEDDED_PG=true` in `.env` for local development.
2. Install all dependencies:
   ```bash
   npm run install:all
   ```
3. Run database migrations and seed initial owner & shop settings:
   ```bash
   npm run db:setup
   ```
4. Start Development (or both Development + Local Production preview):
   ```bash
   npm run dev        # Dev frontend (5173) + Dev API (5000)
   npm run build      # Build production bundles
   npm run dev:all    # Dev (5173/5000) + Production build (4000) simultaneously
   ```

## Production Deployment Guide

### 1. Production PostgreSQL Database
Create a managed PostgreSQL database (e.g., **Neon**, **Supabase**, or **Render PostgreSQL**) and copy its `DATABASE_URL` connection string.

Run migrations and initial seed against your production `DATABASE_URL`:
```bash
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DB_NAME?sslmode=require" npm --prefix server run db:migrate
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DB_NAME?sslmode=require" OWNER_PASSWORD="StrongPasswordHere" npm --prefix server run db:seed
```

### 2. Backend on Render
1. Push this repository to GitHub/GitLab (do **not** commit `.env`).
2. Create a new **Web Service** on Render using root directory `server` (or deploy both the PostgreSQL database and Web Service together via **New + → Blueprint** using `render.yaml`).
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm run start`
   - **Health Check Path**: `/api/health`
3. Configure Environment Variables on Render:
   - `NODE_ENV=production`
   - `USE_EMBEDDED_PG=false`
   - `SERVE_CLIENT=false`
   - `DATABASE_URL=<your production PostgreSQL URL>`
   - `JWT_SECRET=<strong random 32+ char secret>`
   - `CLIENT_URL=https://<your-vercel-domain>.vercel.app`
   - `CORS_ORIGINS=https://<your-vercel-domain>.vercel.app`
   - `COOKIE_SECURE=true`
   - `COOKIE_SAME_SITE=none` (required when Vercel and Render are on different domains)

### 3. Frontend on Vercel
1. Import the repository into Vercel with **Root Directory** set to `client`.
2. Build settings:
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variable on Vercel:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
4. `client/vercel.json` is included so React Router paths work on refresh.

## Database Backup & Restore
Run regular backups against your production PostgreSQL database using `pg_dump`:
```bash
# Backup (compressed custom format)
pg_dump "$DATABASE_URL" -Fc -f sarfraz_tyres_backup_$(date +%F).dump

# Restore into a fresh database
pg_restore --clean --if-exists -d "$DATABASE_URL" sarfraz_tyres_backup_YYYY-MM-DD.dump
```
For local embedded-PG development, back up the `.pgdata/` directory while the server is stopped or use `pg_dump` while running.
