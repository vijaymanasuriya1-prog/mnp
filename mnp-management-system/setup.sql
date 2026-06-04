-- ============================================================
-- MNP Management System — Database Setup Script
-- Run this once in your PostgreSQL provider's SQL editor
-- Providers: Neon (neon.tech), Supabase (supabase.com),
--            Railway (railway.app), Render (render.com)
-- ============================================================

CREATE TABLE IF NOT EXISTS operators (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL UNIQUE,
  email TEXT,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  current_latitude REAL,
  current_longitude REAL,
  last_location_update TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mnp_requests (
  id SERIAL PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  mobile_number TEXT NOT NULL,
  operator_id INTEGER NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  gps_accuracy REAL NOT NULL,
  address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  assigned_staff_id INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_logs (
  id SERIAL PRIMARY KEY,
  mobile TEXT NOT NULL,
  user_name TEXT,
  role TEXT,
  action TEXT NOT NULL,
  device_info TEXT,
  browser TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  id SERIAL PRIMARY KEY,
  portal_name TEXT NOT NULL DEFAULT 'MNP Management System',
  theme TEXT NOT NULL DEFAULT 'blue',
  logo_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Seed Data ──────────────────────────────────────────────

-- Default settings row
INSERT INTO settings (id, portal_name, theme)
VALUES (1, 'MNP Management System', 'blue')
ON CONFLICT (id) DO NOTHING;

-- Telecom operators
INSERT INTO operators (name, code, is_enabled) VALUES
  ('Jio',               'JIO',    TRUE),
  ('Airtel',            'AIRTEL', TRUE),
  ('Vi (Vodafone Idea)','VI',     TRUE),
  ('BSNL',              'BSNL',  TRUE)
ON CONFLICT (code) DO NOTHING;
