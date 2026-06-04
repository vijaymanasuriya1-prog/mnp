/**
 * MNP Management System — Vercel Serverless API Handler
 *
 * Handles all /api/* and /auth/* routes as a single serverless function.
 * Uses pg (node-postgres) to connect directly to PostgreSQL.
 *
 * Required env vars: DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL
 */

import { Pool } from "pg";
import crypto from "crypto";

// ── Database Pool ────────────────────────────────────────────────────────────

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("localhost")
    ? false
    : { rejectUnauthorized: false },
});

// ── OTP Store (in-memory — resets on cold start, fine for 5-min OTPs) ───────

const otpStore = new Map();
const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || "vijaymanasuriya1@gmail.com"
).toLowerCase();
const OTP_EXPIRY = 5 * 60 * 1000;

// ── Helpers ──────────────────────────────────────────────────────────────────

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function extractId(path, base) {
  const rest = path.slice(base.length);
  const match = rest.match(/^\/(\d+)/);
  return match ? parseInt(match[1]) : null;
}

function toCamel(row) {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    out[camel] = v;
  }
  return out;
}

function getQueryParams(url) {
  try {
    return Object.fromEntries(new URL("http://x" + url).searchParams);
  } catch {
    return {};
  }
}

async function generateRequestId() {
  const { rows } = await pool.query(
    "SELECT COUNT(*) as count FROM mnp_requests"
  );
  const next = parseInt(rows[0].count) + 1;
  return `MNP-${String(next).padStart(4, "0")}`;
}

// ── Main Handler ─────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  const method = (req.method || "GET").toUpperCase();
  const url = req.url || "/";
  const path = url.split("?")[0];

  // CORS preflight
  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end();
  }

  try {
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Admin OTP Auth
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (
      method === "POST" &&
      (path === "/auth/admin/send-otp" ||
        path === "/api/auth/admin/send-otp")
    ) {
      const body = await parseBody(req);
      const email = (body.email || "").trim().toLowerCase();
      if (!email) return json(res, 400, { error: "Email address is required." });
      if (email !== ADMIN_EMAIL)
        return json(res, 403, {
          error: `This email is not authorized. Only the configured ADMIN_EMAIL has access.`,
        });

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      otpStore.set(email, { otp, expires: Date.now() + OTP_EXPIRY, attempts: 0 });
      console.log(`[DEMO] Admin OTP for ${email}: ${otp}`);

      return json(res, 200, {
        success: true,
        demo: true,
        demoOtp: otp,
        message: "OTP sent (demo mode — shown below).",
        expiresInMinutes: 5,
      });
    }

    if (
      method === "POST" &&
      (path === "/auth/admin/verify-otp" ||
        path === "/api/auth/admin/verify-otp")
    ) {
      const body = await parseBody(req);
      const email = (body.email || "").trim().toLowerCase();
      const otp = String(body.otp || "").trim();
      if (!email || !otp)
        return json(res, 400, { error: "Email and OTP are required." });
      if (email !== ADMIN_EMAIL)
        return json(res, 403, { error: "Email not authorized." });

      const record = otpStore.get(email);
      if (!record)
        return json(res, 400, {
          error: "No OTP found. Please request a new one.",
        });
      if (Date.now() > record.expires) {
        otpStore.delete(email);
        return json(res, 400, {
          error: "OTP has expired. Please request a new one.",
        });
      }

      record.attempts++;
      if (record.attempts > 5) {
        otpStore.delete(email);
        return json(res, 429, {
          error: "Too many failed attempts. Please request a new OTP.",
        });
      }
      if (otp !== record.otp)
        return json(res, 400, {
          error: `Invalid OTP. ${5 - record.attempts} attempts remaining.`,
        });

      otpStore.delete(email);
      const token = crypto.randomBytes(32).toString("hex");
      return json(res, 200, {
        success: true,
        token,
        user: {
          id: 1,
          name: "Administrator",
          email: ADMIN_EMAIL,
          mobile: ADMIN_EMAIL,
          role: "admin",
          isActive: true,
        },
      });
    }

    // Block old mobile admin login
    if (method === "POST" && path === "/api/auth/admin/login") {
      return json(res, 403, {
        error: "Mobile login disabled. Use /admin-login for Email OTP login.",
        redirect: "/admin-login",
      });
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Staff Auth
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (method === "POST" && path === "/api/auth/staff/login") {
      const body = await parseBody(req);
      const mobile = (body.mobile || "").trim();
      if (!mobile)
        return json(res, 400, { error: "Mobile number is required." });

      const { rows } = await pool.query(
        "SELECT * FROM staff WHERE mobile = $1",
        [mobile]
      );
      if (!rows.length)
        return json(res, 401, {
          error:
            "This mobile number is not registered as staff. Please contact admin.",
        });

      const staff = rows[0];
      if (!staff.is_active)
        return json(res, 401, {
          error:
            "Your account is inactive. Please ask the admin to activate your account.",
        });

      const token = crypto.randomBytes(32).toString("hex");
      return json(res, 200, {
        token,
        user: { ...toCamel(staff), role: "staff" },
      });
    }

    if (method === "GET" && path === "/api/auth/staff/me") {
      return json(res, 200, { ok: true });
    }

    if (method === "POST" && path === "/api/auth/staff/logout") {
      return json(res, 200, { success: true });
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Operators CRUD
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (path === "/api/operators") {
      if (method === "GET") {
        const { rows } = await pool.query(
          "SELECT * FROM operators ORDER BY name ASC"
        );
        return json(res, 200, rows.map(toCamel));
      }
      if (method === "POST") {
        const body = await parseBody(req);
        const { name, code } = body;
        if (!name || !code)
          return json(res, 400, { error: "name and code are required" });
        const { rows } = await pool.query(
          "INSERT INTO operators (name, code) VALUES ($1, $2) RETURNING *",
          [name, code.toUpperCase()]
        );
        return json(res, 201, toCamel(rows[0]));
      }
    }

    if (path.startsWith("/api/operators/")) {
      const id = extractId(path, "/api/operators");
      if (!id) return json(res, 400, { error: "Invalid operator id" });

      if (method === "PATCH") {
        const body = await parseBody(req);
        const sets = [];
        const vals = [];
        let i = 1;
        if (body.name !== undefined) { sets.push(`name=$${i++}`); vals.push(body.name); }
        if (body.code !== undefined) { sets.push(`code=$${i++}`); vals.push(body.code.toUpperCase()); }
        if (body.isEnabled !== undefined) { sets.push(`is_enabled=$${i++}`); vals.push(body.isEnabled); }
        if (!sets.length) return json(res, 400, { error: "No fields to update" });
        vals.push(id);
        const { rows } = await pool.query(
          `UPDATE operators SET ${sets.join(",")} WHERE id=$${i} RETURNING *`,
          vals
        );
        if (!rows.length) return json(res, 404, { error: "Operator not found" });
        return json(res, 200, toCamel(rows[0]));
      }
      if (method === "DELETE") {
        await pool.query("DELETE FROM operators WHERE id=$1", [id]);
        res.statusCode = 204;
        return res.end();
      }
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Staff CRUD
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (path === "/api/staff") {
      if (method === "GET") {
        const { rows } = await pool.query(`
          SELECT s.*,
            (SELECT COUNT(*) FROM mnp_requests
             WHERE assigned_staff_id = s.id
               AND status NOT IN ('completed','cancelled')
            ) AS assigned_requests_count
          FROM staff s
          ORDER BY s.created_at DESC
        `);
        return json(res, 200, rows.map(toCamel));
      }
      if (method === "POST") {
        const body = await parseBody(req);
        const { name, mobile, email, address } = body;
        if (!name || !mobile)
          return json(res, 400, { error: "name and mobile are required" });
        const { rows } = await pool.query(
          `INSERT INTO staff (name, mobile, email, address, is_active)
           VALUES ($1, $2, $3, $4, TRUE) RETURNING *`,
          [name, mobile, email || null, address || null]
        );
        return json(res, 201, { ...toCamel(rows[0]), assignedRequestsCount: 0 });
      }
    }

    if (path.startsWith("/api/staff/")) {
      // /api/staff/:id/location
      const locMatch = path.match(/^\/api\/staff\/(\d+)\/location$/);
      if (locMatch && method === "PATCH") {
        const id = parseInt(locMatch[1]);
        const body = await parseBody(req);
        const { latitude, longitude } = body;
        const { rows } = await pool.query(
          `UPDATE staff SET current_latitude=$1, current_longitude=$2,
           last_location_update=NOW() WHERE id=$3 RETURNING *`,
          [latitude, longitude, id]
        );
        if (!rows.length) return json(res, 404, { error: "Staff not found" });
        return json(res, 200, toCamel(rows[0]));
      }

      const id = extractId(path, "/api/staff");
      if (!id) return json(res, 400, { error: "Invalid staff id" });

      if (method === "GET") {
        const { rows } = await pool.query(
          "SELECT * FROM staff WHERE id=$1",
          [id]
        );
        if (!rows.length) return json(res, 404, { error: "Staff not found" });
        return json(res, 200, toCamel(rows[0]));
      }
      if (method === "PATCH") {
        const body = await parseBody(req);
        const sets = [];
        const vals = [];
        let i = 1;
        if (body.name !== undefined) { sets.push(`name=$${i++}`); vals.push(body.name); }
        if (body.mobile !== undefined) { sets.push(`mobile=$${i++}`); vals.push(body.mobile); }
        if (body.email !== undefined) { sets.push(`email=$${i++}`); vals.push(body.email); }
        if (body.address !== undefined) { sets.push(`address=$${i++}`); vals.push(body.address); }
        if (body.isActive !== undefined) { sets.push(`is_active=$${i++}`); vals.push(body.isActive); }
        if (!sets.length) return json(res, 400, { error: "No fields to update" });
        vals.push(id);
        const { rows } = await pool.query(
          `UPDATE staff SET ${sets.join(",")} WHERE id=$${i} RETURNING *`,
          vals
        );
        if (!rows.length) return json(res, 404, { error: "Staff not found" });
        const s = toCamel(rows[0]);
        const { rows: cnt } = await pool.query(
          `SELECT COUNT(*) AS c FROM mnp_requests
           WHERE assigned_staff_id=$1 AND status NOT IN ('completed','cancelled')`,
          [id]
        );
        return json(res, 200, { ...s, assignedRequestsCount: parseInt(cnt[0].c) });
      }
      if (method === "DELETE") {
        await pool.query("DELETE FROM staff WHERE id=$1", [id]);
        res.statusCode = 204;
        return res.end();
      }
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // MNP Requests CRUD
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (path === "/api/requests") {
      if (method === "GET") {
        const qs = getQueryParams(url);
        const where = [];
        const vals = [];
        let i = 1;
        if (qs.status) { where.push(`r.status=$${i++}`); vals.push(qs.status); }
        if (qs.staffId) { where.push(`r.assigned_staff_id=$${i++}`); vals.push(parseInt(qs.staffId)); }
        const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
        const { rows } = await pool.query(
          `SELECT r.*, o.name AS operator_name, s.name AS assigned_staff_name
           FROM mnp_requests r
           LEFT JOIN operators o ON o.id = r.operator_id
           LEFT JOIN staff s ON s.id = r.assigned_staff_id
           ${whereClause}
           ORDER BY r.created_at DESC`,
          vals
        );
        return json(res, 200, rows.map(toCamel));
      }
      if (method === "POST") {
        const body = await parseBody(req);
        const { customerName, mobileNumber, operatorId, latitude, longitude, gpsAccuracy, address } = body;
        if (!customerName || !mobileNumber || !operatorId || latitude == null || longitude == null || gpsAccuracy == null || !address)
          return json(res, 400, {
            error: "All fields required: customerName, mobileNumber, operatorId, latitude, longitude, gpsAccuracy, address",
          });

        const requestId = await generateRequestId();
        const { rows } = await pool.query(
          `INSERT INTO mnp_requests
             (request_id, customer_name, mobile_number, operator_id, latitude, longitude, gps_accuracy, address, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending')
           RETURNING *`,
          [requestId, customerName, mobileNumber, operatorId, latitude, longitude, gpsAccuracy, address]
        );
        const r = rows[0];
        const { rows: ops } = await pool.query(
          "SELECT name FROM operators WHERE id=$1",
          [r.operator_id]
        );
        return json(res, 201, {
          ...toCamel(r),
          operatorName: ops[0]?.name || null,
          assignedStaffName: null,
        });
      }
    }

    if (path.startsWith("/api/requests/")) {
      const id = extractId(path, "/api/requests");
      if (!id) return json(res, 400, { error: "Invalid request id" });

      if (method === "GET") {
        const { rows } = await pool.query(
          `SELECT r.*, o.name AS operator_name, s.name AS assigned_staff_name
           FROM mnp_requests r
           LEFT JOIN operators o ON o.id = r.operator_id
           LEFT JOIN staff s ON s.id = r.assigned_staff_id
           WHERE r.id=$1`,
          [id]
        );
        if (!rows.length) return json(res, 404, { error: "Request not found" });
        return json(res, 200, toCamel(rows[0]));
      }
      if (method === "PATCH") {
        const body = await parseBody(req);
        const sets = [];
        const vals = [];
        let i = 1;
        if (body.status !== undefined) { sets.push(`status=$${i++}`); vals.push(body.status); }
        if (body.assignedStaffId !== undefined) { sets.push(`assigned_staff_id=$${i++}`); vals.push(body.assignedStaffId); }
        if (body.notes !== undefined) { sets.push(`notes=$${i++}`); vals.push(body.notes); }
        if (!sets.length) return json(res, 400, { error: "No fields to update" });
        sets.push(`updated_at=NOW()`);
        vals.push(id);
        const { rows } = await pool.query(
          `UPDATE mnp_requests SET ${sets.join(",")} WHERE id=$${i} RETURNING *`,
          vals
        );
        if (!rows.length) return json(res, 404, { error: "Request not found" });
        return json(res, 200, toCamel(rows[0]));
      }
      if (method === "DELETE") {
        await pool.query("DELETE FROM mnp_requests WHERE id=$1", [id]);
        res.statusCode = 204;
        return res.end();
      }
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Admin Stats & Charts
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (method === "GET" && path === "/api/admin/stats") {
      const [total, active, ops, pending, completed, inProgress] =
        await Promise.all([
          pool.query("SELECT COUNT(*) AS c FROM mnp_requests"),
          pool.query("SELECT COUNT(*) AS c FROM staff WHERE is_active=TRUE"),
          pool.query("SELECT COUNT(*) AS c FROM operators WHERE is_enabled=TRUE"),
          pool.query("SELECT COUNT(*) AS c FROM mnp_requests WHERE status='pending'"),
          pool.query("SELECT COUNT(*) AS c FROM mnp_requests WHERE status='completed'"),
          pool.query("SELECT COUNT(*) AS c FROM mnp_requests WHERE status='in_progress'"),
        ]);
      return json(res, 200, {
        totalRequests: parseInt(total.rows[0].c),
        activeStaff: parseInt(active.rows[0].c),
        activeOperators: parseInt(ops.rows[0].c),
        pendingRequests: parseInt(pending.rows[0].c),
        completedRequests: parseInt(completed.rows[0].c),
        inProgressRequests: parseInt(inProgress.rows[0].c),
      });
    }

    if (method === "GET" && path === "/api/admin/chart/daily") {
      const qs = getQueryParams(url);
      const days = Math.min(parseInt(qs.days || "7"), 90);
      const { rows } = await pool.query(
        `SELECT d.day::DATE AS day, COALESCE(COUNT(r.id), 0) AS count
         FROM generate_series(
           CURRENT_DATE - ($1 - 1) * INTERVAL '1 day',
           CURRENT_DATE,
           '1 day'
         ) AS d(day)
         LEFT JOIN mnp_requests r ON DATE(r.created_at) = d.day
         GROUP BY d.day ORDER BY d.day ASC`,
        [days]
      );
      return json(res, 200, rows.map((r) => ({ day: r.day, count: parseInt(r.count) })));
    }

    if (method === "GET" && path === "/api/admin/chart/monthly") {
      const { rows } = await pool.query(
        `SELECT d.month::DATE AS month, COALESCE(COUNT(r.id), 0) AS count
         FROM generate_series(
           DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months',
           DATE_TRUNC('month', CURRENT_DATE),
           '1 month'
         ) AS d(month)
         LEFT JOIN mnp_requests r ON DATE_TRUNC('month', r.created_at) = d.month
         GROUP BY d.month ORDER BY d.month ASC`
      );
      return json(res, 200, rows.map((r) => ({ month: r.month, count: parseInt(r.count) })));
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Access Logs
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (method === "GET" && path === "/api/logs") {
      const qs = getQueryParams(url);
      const limit = Math.min(parseInt(qs.limit || "100"), 500);
      const { rows } = await pool.query(
        "SELECT * FROM access_logs ORDER BY created_at DESC LIMIT $1",
        [limit]
      );
      return json(res, 200, rows.map(toCamel));
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Settings
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (path === "/api/settings") {
      if (method === "GET") {
        const { rows } = await pool.query("SELECT * FROM settings WHERE id=1");
        if (!rows.length)
          return json(res, 200, {
            id: 1,
            portalName: "MNP Management System",
            theme: "blue",
            logoUrl: null,
          });
        return json(res, 200, toCamel(rows[0]));
      }
      if (method === "PATCH") {
        const body = await parseBody(req);
        const sets = [];
        const vals = [];
        let i = 1;
        if (body.portalName !== undefined) { sets.push(`portal_name=$${i++}`); vals.push(body.portalName); }
        if (body.theme !== undefined) { sets.push(`theme=$${i++}`); vals.push(body.theme); }
        if (body.logoUrl !== undefined) { sets.push(`logo_url=$${i++}`); vals.push(body.logoUrl); }
        if (!sets.length) return json(res, 400, { error: "No fields to update" });
        sets.push(`updated_at=NOW()`);
        // Ensure row exists
        await pool.query(
          `INSERT INTO settings (id, portal_name, theme) VALUES (1, 'MNP Management System', 'blue')
           ON CONFLICT (id) DO NOTHING`
        );
        vals.push(1);
        const { rows } = await pool.query(
          `UPDATE settings SET ${sets.join(",")} WHERE id=$${i} RETURNING *`,
          vals
        );
        return json(res, 200, toCamel(rows[0]));
      }
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Health check
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (method === "GET" && path === "/api/healthz") {
      await pool.query("SELECT 1");
      return json(res, 200, { status: "ok" });
    }

    // 404
    return json(res, 404, { error: `Route not found: ${method} ${path}` });
  } catch (err) {
    console.error("API error:", err);
    return json(res, 500, { error: err.message || "Internal server error" });
  }
}
