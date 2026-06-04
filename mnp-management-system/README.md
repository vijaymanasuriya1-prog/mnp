# MNP Management System
### Mobile Number Portability — Botad District, Gujarat

A full-stack web application for managing Mobile Number Portability (MNP) requests across Botad District. Includes a customer portal with GPS capture, a staff field dashboard, and a secure admin panel.

---

## Features

| Portal | Description |
|--------|-------------|
| **Customer Portal** | Submit MNP requests with mandatory GPS location capture |
| **Staff Portal** | Field staff dashboard — view and manage assigned requests |
| **Admin Panel** | Full CRUD for staff, operators, requests, and settings; secured by Email OTP |

---

## Tech Stack

- **Runtime:** Node.js 20+ (ES Modules)
- **Frontend:** React 18 + Vite (pre-built SPA)
- **Backend:** Express 5 (bundled — no `npm install` needed)
- **Database:** PostgreSQL (Drizzle ORM)
- **Auth:** Email OTP (admin) / Mobile number (staff)

---

## Project Structure

```
mnp-management-system/
├── start.mjs                ← Startup entry point (set this as your startup file)
├── admin-auth.mjs           ← Email OTP logic for admin login
├── package.json             ← App manifest
├── setup.sql                ← Run once in your PostgreSQL provider to create tables
├── .env.example             ← Copy to .env and fill in your values
├── ecosystem.config.cjs     ← PM2 config (VPS deployments)
├── nginx.conf               ← Nginx reverse-proxy template (VPS deployments)
├── DEPLOYMENT_GUIDE.md      ← Detailed deployment instructions
├── server/
│   └── index.mjs            ← Bundled Express API (all deps included)
└── public/
    ├── index.html           ← React SPA shell
    ├── admin-login.html     ← Standalone admin login (Email OTP)
    ├── favicon.svg
    └── assets/              ← Pre-built JS + CSS bundles
```

---

## Quick Start (Local)

### 1. Prerequisites

- Node.js 20+ → [nodejs.org](https://nodejs.org)
- A PostgreSQL database (local or cloud)

### 2. Clone & Configure

```bash
git clone https://github.com/YOUR_USERNAME/mnp-management-system.git
cd mnp-management-system

cp .env.example .env
# Edit .env — fill in DATABASE_URL and SESSION_SECRET
```

### 3. Create Database Tables

Open your PostgreSQL database and run `setup.sql`:

```bash
psql $DATABASE_URL -f setup.sql
```

Or paste the contents of `setup.sql` into your provider's SQL editor (Neon, Supabase, etc.).

### 4. Start the App

```bash
npm start
# App runs at http://localhost:3000
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in these values:

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ Yes | PostgreSQL connection string |
| `SESSION_SECRET` | ✅ Yes | Random secret for session signing |
| `ADMIN_EMAIL` | ✅ Yes | Email allowed to access Admin Panel |
| `PORT` | No | Web server port (default: `3000`) |
| `NODE_ENV` | No | Set to `production` on live servers |
| `SMTP_HOST` | No | SMTP host for real email OTP delivery |
| `SMTP_PORT` | No | SMTP port (usually `587`) |
| `SMTP_USER` | No | SMTP username / Gmail address |
| `SMTP_PASS` | No | SMTP password / Gmail App Password |
| `SMTP_FROM` | No | From address for OTP emails |

> **Note:** If `SMTP_*` variables are not set, the app runs in **demo mode** — the OTP is displayed on-screen instead of emailed.

Generate a secure `SESSION_SECRET`:
```bash
openssl rand -hex 32
```

---

## Deployment

### Option 1 — Hostinger Node.js Hosting ⭐ Recommended

1. Get a free PostgreSQL database from [neon.tech](https://neon.tech) or [supabase.com](https://supabase.com)
2. Run `setup.sql` in the database SQL editor
3. Upload all files to Hostinger File Manager (keep folder structure intact)
4. Set environment variables in hPanel → Node.js → Environment Variables
5. Set **startup file** to `start.mjs`
6. Click **Start / Restart**

See `DEPLOYMENT_GUIDE.md` for step-by-step screenshots.

### Option 2 — Railway.app (1-click deploy)

1. Create a project on [railway.app](https://railway.app)
2. Add a **PostgreSQL** service → copy the `DATABASE_URL`
3. Add a **web service** from this GitHub repo
4. Set environment variables: `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`
5. Railway auto-detects `npm start` and deploys

### Option 3 — Render.com

1. Create a **Web Service** on [render.com](https://render.com) pointing to this repo
2. Set **Start Command** to `npm start`
3. Set **Environment Variables**: `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`
4. Add a free PostgreSQL database from Render's dashboard

### Option 3 — Vercel

1. Push this repo to GitHub
2. Go to [vercel.com](https://vercel.com) → **New Project** → import your GitHub repo
3. Vercel auto-detects `vercel.json` — no framework config needed
4. Add **Environment Variables** in the Vercel dashboard:

| Variable | Value |
|----------|-------|
| `DATABASE_URL` | Your PostgreSQL connection string |
| `SESSION_SECRET` | A 64-char random string |
| `ADMIN_EMAIL` | `vijaymanasuriya1@gmail.com` |

5. Click **Deploy** — done. Your app will be live at `your-project.vercel.app`.

> **Database:** Vercel works great with [Neon](https://neon.tech) (free PostgreSQL). After creating a Neon database, run `setup.sql` in the Neon SQL editor.

### Option 4 — VPS with PM2 + Nginx

```bash
# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
npm install -g pm2

# Deploy
cd /var/www/mnp-app
cp .env.example .env && nano .env   # fill in values

# Start
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup
```

See `nginx.conf` and `DEPLOYMENT_GUIDE.md` for Nginx and HTTPS setup.

> **Netlify:** Not compatible — Netlify's serverless functions cannot handle the required persistent routing. Use Vercel, Railway, Render, or Hostinger instead.

---

## URLs

| Page | Path |
|------|------|
| Home | `/` |
| Customer Portal | `/customer` |
| Staff Login | `/staff/login` |
| **Admin Login** (Email OTP) | `/admin-login` |
| Admin Dashboard | `/admin/dashboard` |

---

## Admin Login

1. Visit `/admin-login`
2. Enter your admin email (`ADMIN_EMAIL` from `.env`)
3. Click **Send OTP** — check your email (or screen in demo mode)
4. Enter the 6-digit OTP → you're in

---

## Database Schema

Run `setup.sql` to create:

| Table | Purpose |
|-------|---------|
| `operators` | Telecom operators (Jio, Airtel, Vi, BSNL…) |
| `staff` | Field staff accounts |
| `mnp_requests` | Customer MNP submissions with GPS data |
| `access_logs` | Login and activity audit trail |
| `settings` | Portal name, theme, logo |
| `admins` | Admin accounts |

---

## API Reference

All endpoints are under `/api/`:

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/operators` | List all operators |
| POST | `/api/operators` | Create operator |
| PATCH | `/api/operators/:id` | Update operator |
| DELETE | `/api/operators/:id` | Delete operator |
| GET | `/api/staff` | List all staff |
| POST | `/api/staff` | Create staff (auto-activated) |
| PATCH | `/api/staff/:id` | Update staff |
| DELETE | `/api/staff/:id` | Delete staff |
| GET | `/api/requests` | List MNP requests |
| POST | `/api/requests` | Submit MNP request |
| PATCH | `/api/requests/:id` | Update request status |
| GET | `/api/admin/stats` | Dashboard statistics |
| GET | `/api/settings` | Get portal settings |
| PATCH | `/api/settings` | Update portal settings |

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `DATABASE_URL must be set` | Add `DATABASE_URL` to your environment variables |
| White screen / blank page | Check Node.js startup log; verify `public/` folder is uploaded |
| Admin login "email not authorized" | Set `ADMIN_EMAIL` env variable to your email |
| Staff 401 Unauthorized | Admin must activate the staff account in the admin panel |
| HTTP 500 on form submit | Run `setup.sql` — tables may not exist yet |
| Port conflicts | Do not hardcode ports — app reads `process.env.PORT` automatically |

---

*MNP Management System — Botad District, Gujarat*  
*Version 2.0 — June 2026*
