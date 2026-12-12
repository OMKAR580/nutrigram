# Nutrigram – Architecture Overview

This document describes the initial monorepo architecture and planned deployment topology for the Nutrigram online store (Phase 1 initialization).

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
- **Planned Portals (Phase 2+):**
  - **Customer Portal:** Product catalogue, search/category filters, persistent cart, checkout, order history, and TOTP-based authentication.
  - **Admin Portal (`/admin`):** Order status management, inventory CRUD, customer management, and store logo upload.
- **API Communication (Same-Domain Routing):** Frontend requests call `/api/*` on the same origin. `next.config.mjs` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*`, enabling first-party HTTP-only cookies without CORS.

## 3. Backend Architecture (`backend/`)

- **Runtime & Framework:** Node.js 20+ with Express (ES Modules).
- **Security & Middleware:** `helmet` for security headers and `cookie-parser` for first-party HTTP-only cookies. No CORS middleware is used because Next.js proxies `/api/*` on the same domain.
- **Modular Layout:**
  - `src/config/` – Environment variable loading (`env.js`) and MongoDB connection helper (`db.js`).
  - `src/routes/` – Express route definitions (currently `health.routes.js`).
  - `src/controllers/` – Request handlers (currently `health.controller.js`).
  - `src/middleware/` – Error and 404 handlers (`error.middleware.js`).
  - `src/models/` – Mongoose schemas (Phase 2+).
  - `src/services/` – Business logic, Cloudinary, and TOTP helpers (Phase 2+).
  - `src/utils/` – Shared utility functions (Phase 2+).
  - `src/app.js` – Express application export (used by both local server and Vercel serverless).
  - `src/index.js` – Local development server entry point.

### Current Endpoint

- `GET /api/health` – Returns `{ status: "ok", service: "nutrigram-api", database, timestamp }`.

## 4. Planned Deployment Structure

Nutrigram is designed to run on free-tier hosted services with zero local disk persistence:

- **Frontend (Vercel Project 1):** Deployed from `frontend/` (`Root Directory = frontend`), configured with `BACKEND_URL` pointing to the deployed backend URL so Next.js rewrites `/api/:path*` to the backend.
- **Backend (Vercel Project 2):** Deployed from `backend/` (`Root Directory = backend`) using `vercel.json` (`@vercel/node`) routing all requests to `src/app.js`, configured with `MONGODB_URI`, `JWT_SECRET`, `TOTP_ENCRYPTION_KEY`, `CLOUDINARY_URL`, `OWNER_WHATSAPP_NUMBER`, and `ADMIN_IDENTIFIER`.
- **Database:** MongoDB Atlas (`nutrigram` database) connected via Mongoose with connection reuse across serverless invocations.
- **Media Storage:** Cloudinary for product photos and store logo.
- **Order Finalization:** Orders are persisted in MongoDB and opened in WhatsApp with pre-filled details for the store owner.

