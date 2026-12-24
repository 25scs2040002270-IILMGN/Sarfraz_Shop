# SARFRAZ Tyres Resole and Repair Shop — Management System

A lightweight, responsive, **100% local-first** single-owner shop management web application built for **SARFRAZ Tyres Resole and Repair Shop** (*Sir Sayyad Colony, Ramgarh, Jharkhand, India*).

> **Privacy & Storage Guarantee:** All business data is stored locally inside the user's phone or laptop browser (**IndexedDB**). **Zero shop records are stored in any online or cloud database.** Daily backups export cleanly as `.json` files for a pen drive and can be restored onto any new phone or laptop.

---

## Key Features

### 1. Local Device Storage & Daily Pen Drive Backup
- **Zero Cloud Database**: Works on mobile phones and laptops without any external database server.
- **1-Click Pen Drive Export (`.json`)**: Export all bills, service receipts, inventory, stock history, purchases, expenses, custom dropdowns, shop logo, settings, and owner credentials directly to a pen drive (or device Downloads folder) from the Dashboard, Sidebar, or Settings.
- **1-Click Import / Restore**: Restore any exported `.json` backup file from **Settings** or directly on the **Login screen** when switching to a new phone or laptop.
- **3-Month Practice / Sample Data**: Load realistic 3-month sample records to explore every graph and report, and delete all sample data anytime in one click without touching real records.

### 2. Service Receipt → Final Bill Lifecycle & Billing
- **Short Service Receipt (Drop-Off Slip)**: Issues a concise receipt containing shop logo/details, unique Receipt ID, drop-off & delivery dates, job/tyre details, and estimated/advance amounts—intentionally keeping Customer & Vehicle details off the receipt so the slip stays short.
- **Convert to Final Bill (Same Unique ID)**: On delivery day, convert any pending Service Receipt into the Final Bill keeping the **exact same Unique ID**, with full Customer Details, Vehicle Details, Non-GST notice, payment recording, and edit audit trail.
- **Client-Side A4 PDF, Printing & WhatsApp Share**: Generates printable A4 views and downloadable PDFs (`jsPDF`) completely offline on the device.
- **Non-GST Compliance**: Enforces Non-GST Cash Memo / Bill mode while unregistered, with configurable future GST settings.
- **Custom Dropdowns**: Inline `+ Custom / Add New` options for Tyre Category, Brand, Type, Size, and Job/Service Types with safe delete protection.

### 3. Manual Inventory, Purchases & Expenses
- **Strict Manual Inventory Control**: Neither billing nor purchase recording automatically modifies stock levels; all stock increases, decreases, and thresholds are controlled explicitly by the owner with adjustment logs and **LOW STOCK ALERT** banners.
- **Purchase Management**: Track supplier purchases, partial/unpaid/paid balances, and outgoing supplier payments.
- **Shop Expenses**: Track daily shop expenses across categories for accurate profit reporting.

### 4. Dashboard Analytics & 10 Business Reports
- **Interactive Dashboard (`Recharts`)**: Today's & Monthly Sales, Inventory counts, Low-Stock alerts, Bills/Pending Receipts count, Estimated Monthly Profit (`Revenue - COGS - Expenses`), Sales Analytics (Daily / Weekly / Monthly / Yearly + period comparison), Financial Analytics, Inventory Analytics, and Service Analytics.
- **10 Exportable Reports (PDF & CSV)**: Daily Sales, Weekly Sales, Monthly Sales, Yearly Sales, Purchases, Expenses, Inventory, Low-Stock, Profit & Loss Summary, and Customer Payments—exported locally without a backend server.

---

## Default Local Login Credentials

On a fresh device / browser:
- **Owner Name**: `Sarfraz Ansari`
- **Username**: `owner` (or email `sarfraztyres@gmail.com`)
- **Password**: `Sarfraz@123`

You can change the password anytime under **Settings → Owner Security** (the updated password is stored locally and preserved in pen-drive backups).

---

## Folder Structure

```text
sarfraz tyres/
├── package.json                          # Root convenience scripts forwarding to client/
├── README.md
└── client/
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── tsconfig.app.json
    ├── tsconfig.node.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── vite.config.ts
    ├── vercel.json                       # Vercel SPA routing rewrite
    ├── public/
    │   └── shop-logo.png                 # Official SARFRAZ Tyres shop logo & favicon
    └── src/
        ├── App.tsx
        ├── context/AuthContext.tsx
        ├── lib/
        │   ├── api.ts                    # Routes all app operations to local IndexedDB engine
        │   └── format.ts
        ├── local/
        │   ├── analytics.ts              # Dashboard KPIs, chart series & 10 report generators
        │   ├── backup.ts                 # Pen-drive JSON backup export, validation & restore
        │   ├── crypto.ts                 # Web Crypto PBKDF2 password hashing & SHA-256 fallback
        │   ├── db.ts                     # IndexedDB store, schema & default owner/shop seeding
        │   ├── demoData.ts               # Reversible 3-month sample data loader & cleaner
        │   ├── localApi.ts               # Complete offline REST-compatible handler
        │   └── pdfGenerator.ts           # Offline jsPDF invoice/receipt/report PDF & CSV export
        ├── components/
        │   ├── backup/                   # PenDriveBackupCard & login restore button
        │   ├── billing/                  # PrintableInvoiceModal (A4 print, PDF, WhatsApp share)
        │   ├── common/
        │   ├── dashboard/
        │   └── layout/                   # Sidebar, Topbar, AppLayout
        ├── pages/                        # Dashboard, Billing, Inventory, Purchases, Sales History, Expenses, Reports, Settings, Login
        └── types/index.ts
```

---

## Local Development

1. Install dependencies:
   ```bash
   npm run install:all
   ```
2. Start the development server (`http://localhost:5173`):
   ```bash
   npm run dev
   ```
3. Typecheck and build for production:
   ```bash
   npm run typecheck
   npm run build
   ```

---

## Install as a Mobile / Desktop App (Offline PWA)

1. Open the deployed site in Chrome (Android / Desktop) or Safari (iPhone).
2. Tap **Install Phone App** / **Add App Icon to Phone Home Screen** on the Login page or Sidebar (or use Chrome's **Install app** menu).
3. The app installs with your custom **SARFRAZ Tyres** icon, launches full-screen, works offline using IndexedDB, and automatically pulls new updates whenever you push changes to GitHub / Vercel.

---

## Static Hosting on Vercel (No Backend / No Database Required)

1. Push this repository to GitHub.
2. Import the project in **Vercel** with:
   - **Root Directory**: `client`
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. No environment variables or external backend/database services are required (`client/vercel.json` handles SPA refresh routing). All shop data stays strictly inside each user's local device browser.
