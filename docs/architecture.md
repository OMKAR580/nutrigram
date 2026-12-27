# Nutrigram – Architecture Overview

This document describes the Nutrigram monorepo architecture, backend foundation, and deployment topology.

## 1. Monorepo Structure

```text
nutrigram/
├── frontend/          # Next.js (App Router, React, TypeScript)
├── backend/           # Node.js + Express REST API (ES Modules)
├── docs/              # Architecture and technical documentation
└── package.json       # Root workspace scripts
```

## 2. Frontend Architecture (`frontend/`)

- **Framework:** Next.js (App Router) with React and TypeScript.
- **Styling & Typography:** Global CSS with `Bricolage Grotesque` (headings) and `Figtree` (body) loaded via `next/font/google`.
- **API Communication (Same-Domain Routing):** Frontend requests call `/api/*` on the same origin. `next.config.mjs` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*`, enabling first-party HTTP-only cookies without CORS. In production (`NODE_ENV === "production"`), `BACKEND_URL` is strictly required.
- **Planned Portals (Phase 3+):**
  - **Customer Portal:** Product catalogue, search/category filters, persistent cart, checkout, order history, and TOTP-based authentication.
  - **Admin Portal (`/admin`):** Order status management, inventory CRUD, customer management, and store logo upload.

## 3. Backend Architecture (`backend/`)

- **Runtime & Framework:** Node.js 20+ with Express (ES Modules).
- **Security & Middleware:**
  - `helmet` for security headers.
  - `express-rate-limit` (`120` requests/minute per visitor IP, `trust proxy` enabled).
  - `express.json({ limit: "1mb" })` and `cookie-parser` for first-party HTTP-only cookies.
  - No CORS middleware is used because Next.js proxies `/api/*` on the same domain.
- **Modular Layout:**
  - `src/config/env.js` – Zod-validated environment configuration (fails fast on invalid config).
  - `src/config/db.js` – Reusable Mongoose connection cache (`globalThis.__nutrigramDbCache`) for serverless invocations.
  - `src/routes/` – Express route definitions (`health.routes.js`).
  - `src/controllers/` – Request handlers (`health.controller.js`).
  - `src/middleware/` – Rate limiter (`rateLimit.middleware.js`), Zod request validator (`validate.middleware.js`), 404 and centralized error handlers (`error.middleware.js`).
  - `src/utils/` – Standardized response helpers (`apiResponse.js`) and `AppError` (`appError.js`).
  - `src/models/` & `src/services/` – Reserved for Phase 3+ domain models and services.
  - `src/app.js` – Express application export (used by both local server and Vercel serverless).
  - `src/index.js` – Local HTTP server entry point.

### Environment Variables

Validated via Zod in `backend/src/config/env.js`:

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `4000` | Integer `1–65535` |
| `MONGODB_URI` | Production only | `""` | Must start with `mongodb://` or `mongodb+srv://` when set |
| `CLOUDINARY_URL` | Production only | `""` | Format `cloudinary://<api_key>:<api_secret>@<cloud_name>` from Cloudinary Dashboard (never commit real credentials) |
| `JWT_SECRET`, `TOTP_ENCRYPTION_KEY` | Production only | `""` | 32+ char JWT secret; 64-hex AES-256-GCM key |
| `OWNER_WHATSAPP_NUMBER`, `ADMIN_IDENTIFIER` | No | `""` | Reserved placeholders in `backend/.env.example` |

### Database Connection Behavior

- **Serverless & Local Reuse:** `connectDatabase()` caches both the Mongoose connection and in-flight connection promise on `globalThis`, preventing duplicate connections across repeated serverless invocations.
- **Local Development:** When `MONGODB_URI` is unset, startup logs a warning and skips connecting so `/api/health` can be tested locally without Atlas credentials.
- **Failure Handling:** Connection errors are logged safely (without credentials) and reset the cached promise.

### API Response & Validation Conventions

- **Success Envelope:** `{ "success": true, "data": { ... } }`
- **Error Envelope:** `{ "success": false, "error": { "code": "ERROR_CODE", "message": "...", "details": [...] } }` (never exposes stack traces or secrets).
- **Request Validation:** `validateRequest({ body, query, params })` validates inputs with Zod and automatically discards unknown fields.
- **Health Endpoint (`GET /api/health`):**
  - Returns `200` with `{ success: true, data: { status: "ok", service: "nutrigram-api", database, timestamp } }` when healthy (or when `MONGODB_URI` is unset locally).
  - Returns `503` (`DATABASE_UNAVAILABLE`) when `MONGODB_URI` is configured and the database is not `connected`.

## 4. Startup & Testing Commands

```bash
# Local backend startup
npm run dev:backend      # Watch mode on http://localhost:4000
npm run start:backend    # Standard startup

# Tests & verification
npm run test:backend     # Runs backend/tests/*.test.js via node --test
npm run lint:frontend    # Runs ESLint on frontend
npm run typecheck:frontend
BACKEND_URL=http://localhost:4000 npm run build:frontend
```

## 5. Planned Deployment Structure

- **Frontend (Vercel Project 1):** Deployed from `frontend/` (`Root Directory = frontend`), configured with `BACKEND_URL` pointing to the deployed backend URL so Next.js rewrites `/api/:path*` to the backend.
- **Backend (Vercel Project 2):** Deployed from `backend/` (`Root Directory = backend`) using `vercel.json` (`@vercel/node`) routing all requests to `src/app.js`.
- **Database & Media:** MongoDB Atlas (`nutrigram` database) and Cloudinary (Phase 3+).
