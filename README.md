# AssetSphere — Cloud-Based Enterprise Asset Lifecycle Management

AssetSphere is a decoupled, cloud-native enterprise asset lifecycle management platform engineered to demonstrate practical **Cloud Computing** principles—centralized relational persistence, cloud object storage, stateless horizontal scalability, JWT-based RBAC authentication, automated cloud backups with disaster recovery, and live infrastructure telemetry.

---

## 1. Problem Statement
Organizations managing distributed physical infrastructure (laptops, servers, networking gear, and industrial machinery) often rely on fragmented spreadsheets or local-only software. These approaches suffer from data silos, lack of remote accessibility across locations, insecure local file attachments, missing audit trails, and high risk of permanent data loss when local storage fails.

## 2. Project Objectives
- Centralize asset registration, ownership transfers, maintenance schedules, and straight-line depreciation in a cloud-hosted relational database.
- Decouple the frontend SPA, stateless REST API, cloud database, authentication provider, and cloud object storage into independently scalable components.
- Store invoices, warranties, maintenance reports, and asset photos exclusively in cloud object storage (`asset-documents`), accessed via time-limited signed URLs.
- Enforce backend Role-Based Access Control (RBAC) across **Administrator**, **Asset Manager**, and **Employee** roles.
- Implement real, checksum-verified cloud backups to object storage (`asset-backups`) with documented disaster recovery procedures.
- Provide a dedicated **Cloud Infrastructure** telemetry view measuring live database, storage, auth, and API health without fabricated metrics.

---

## 3. System Architecture

```text
  [Remote Users / Any Browser]
               │  HTTPS + Bearer JWT
               ▼
  [Cloud Frontend — Vercel Edge CDN]
    React + TypeScript + Tailwind CSS + Recharts
               │  HTTPS REST API (/api/v1/*)
               ▼
  [Stateless Backend API — Render]
    Node.js + Express.js + TypeScript (Zero local disk/session state)
       ├──► [Supabase Auth]       (JWT validation & identity)
       ├──► [Supabase PostgreSQL] (Central relational DB, logs, backup metadata)
       └──► [Supabase Storage]    (Private buckets: asset-documents & asset-backups)
```

---

## 4. Cloud Services Used
| Layer | Cloud Provider | Responsibility |
| :--- | :--- | :--- |
| **Frontend Hosting** | **Vercel** (Free Tier) | Global CDN delivery of static React SPA; configured via `VITE_*` env vars. |
| **Backend Compute** | **Render** (Free Web Service) | Stateless Express REST API (`backend/`); handles RBAC, depreciation math, in-memory upload streaming, and backup orchestration. |
| **Cloud Database** | **Supabase PostgreSQL** | Managed relational database storing assets, lifecycle history, maintenance, departments, users, activity logs, and backup metadata. |
| **Object Storage** | **Supabase Storage** | Private object buckets (`asset-documents` and `asset-backups`) replacing local server disk storage. |
| **Authentication** | **Supabase Auth** | Managed user authentication issuing signed JWTs verified on every protected backend endpoint. |

---

## 5. Cloud Computing Concepts Demonstrated
1. **Cloud-Based Centralized Computing**: Single authoritative cloud backend & database accessible concurrently across sessions and devices.
2. **Cloud Database & Persistent Storage**: Normalized PostgreSQL schema with foreign keys, check constraints, triggers, and indexed queries.
3. **Object Storage**: Multipart files buffer strictly in server memory (`multer.memoryStorage()`) and stream directly to private Supabase Storage buckets; downloads use short-lived signed URLs.
4. **Cloud Authentication & Access Management**: Supabase Auth JWT validation paired with PostgreSQL RBAC (`administrator`, `asset_manager`, `employee`) enforced on backend routes.
5. **Service-Oriented Architecture (SOA)**: Clean separation between presentation (Vercel), business logic (Render REST API), relational data, auth, and blob storage (Supabase).
6. **Scalability & Stateless Backend Design**: Zero in-memory sessions or local filesystem state; all configuration lives in environment variables so multiple Render instances can run behind a load balancer without sticky sessions.
7. **Backup & Disaster Recovery**: Scheduled (`node-cron`) and manual `REPEATABLE READ` PostgreSQL snapshots compressed with gzip, hashed with SHA-256, uploaded to `asset-backups`, and restorable transactionally. See [docs/DISASTER_RECOVERY.md](docs/DISASTER_RECOVERY.md).
8. **Cloud Monitoring & Logging**: Persistent `activity_logs` for logins, CRUD, uploads, backups, and `403` RBAC denials, plus live probes on `/api/v1/health` and `/api/v1/cloud/status`.
9. **Remote Accessibility**: HTTPS-accessible responsive SaaS interface across desktop and mobile devices.
10. **Cloud Deployment**: Turnkey deployment blueprints (`render.yaml`, `vercel.json`, `.env.example`).

---

## 6. Technology Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Recharts, React Router, Lucide Icons, `@supabase/supabase-js`
- **Backend**: Node.js 22, Express.js, TypeScript, PostgreSQL (`pg`), Zod, Multer (memory storage), `node-cron`, Helmet, CORS
- **Testing**: Vitest, Supertest

---

## 7. Database Design
Schema defined in [database/migrations/001_initial_schema.sql](database/migrations/001_initial_schema.sql):
- `departments` — Organizational units and cost centers.
- `users` — User profiles linked to Supabase Auth UIDs, RBAC `role`, and `department_id`.
- `assets` — Hardware/infrastructure inventory, purchase info, warranty, and straight-line depreciation parameters (`useful_life_years`, `residual_value`).
- `asset_lifecycle_events` — Immutable chronological timeline (`registered`, `assigned`, `transferred`, `maintenance_*`, `retired`, `archived`).
- `maintenance_records` — Preventive/corrective schedules, costs, vendors, and overdue tracking.
- `asset_documents` — Metadata & `storage_path` pointers to `asset-documents` cloud object storage.
- `activity_logs` — Audit trail (`actor_user_id`, `action`, `resource_type`, `status`, `ip_address`, `metadata`).
- `backup_records` — Real backup execution history (`status`, `storage_path`, `size_bytes`, `checksum_sha256`, `row_counts`).

---

## 8. Deployment Procedure

### Step 1: Configure Supabase (Database, Auth & Object Storage)
1. Create a free-tier project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run both migrations in order:
   - `database/migrations/001_initial_schema.sql`
   - `database/migrations/002_demo_data_flag.sql`
   *(Optional: also run `database/seed.sql` for sample SQL records, or use `npm run seed:demo` from `backend/`.)*
3. Create two **private** Storage buckets (or let the backend auto-create them on first upload/backup):
   - `asset-documents`
   - `asset-backups`
4. Collect from **Project Settings → API & Database**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (**backend-only — never place in `frontend/.env`**)
   - `DATABASE_URL` (Transaction/Session Pooler or Direct Postgres URI)
5. Configure **Authentication** in Supabase Dashboard (required for email/password sign-up without email verification):
   - Open **Authentication → Providers → Email**, ensure **Enable Email provider** is **ON**, toggle **OFF** **Confirm email**, and click **Save**.
   - Open **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173` (or your Vercel URL), and add `http://localhost:5173` and `https://<your-app>.vercel.app` to **Redirect URLs**.
   - If any user was registered while **Confirm email** was still enabled, either delete and re-register that user or confirm them in Supabase **SQL Editor**:
     ```sql
     UPDATE auth.users SET email_confirmed_at = NOW() WHERE email = '<user-email>';
     ```

### Step 2: Deploy Backend to Render
1. Push repository to GitHub and create a **Blueprint** or **Web Service** on Render using `render.yaml`.
2. Set Root Directory to `backend`, Build Command `npm ci && npm run build`, Start Command `npm start`, Health Check `/api/v1/health`.
3. Configure environment variables (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGIN`, `FRONTEND_PUBLIC_URL`).

### Step 3: Deploy Frontend to Vercel
1. Import the repository into Vercel with **Root Directory** set to `frontend` (and root `vercel.json` or `frontend` SPA rewrite).
2. Add environment variables:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
   - `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<your-anon-key>`
3. Update `CORS_ORIGIN` and `FRONTEND_PUBLIC_URL` on Render with your live `https://<app>.vercel.app` URL.

### Local Development (Quick Start)

**Prerequisites**: Node.js `20+` (recommended `22`), `npm`, and a configured Supabase project (Step 1 above).

**Repository Layout**:
- `frontend/` — React + TypeScript + Vite SPA (`http://localhost:5173`)
- `backend/` — Express + TypeScript REST API (`http://localhost:4000`)
- `database/` — PostgreSQL migrations (`migrations/`) and SQL seed (`seed.sql`)
- `docs/` — Architecture & disaster recovery documentation

```bash
# 1. Start the Backend API (Terminal 1)
cd backend
cp .env.example .env   # On Windows PowerShell: copy .env.example .env
# Populate DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev            # Runs on http://localhost:4000

# Optional: Load or safely remove the TechNova Solutions demo dataset
npm run seed:demo
npm run seed:clear

# 2. Start the Frontend SPA (Terminal 2)
cd frontend
cp .env.example .env   # On Windows PowerShell: copy .env.example .env
# Populate VITE_API_BASE_URL=http://localhost:4000/api/v1, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev            # Runs on http://localhost:5173
```

Open **http://localhost:5173** in your browser once both servers are running.

> **Note**: Never commit `.env` files to Git; `.gitignore` already excludes all `.env` variants.

---

## 9. Testing Procedure
### Automated Tests & Typechecks
```bash
# Backend unit & API RBAC tests (Vitest + Supertest)
cd backend
npm test
npm run typecheck
npm run build

# Frontend TypeScript & production Vite bundle check
cd ../frontend
npm run typecheck
npm run build
```

### Live Cloud Verification Checklist
1. **Persistence**: Register an asset, refresh across a second browser/incognito session, confirm data loads from Supabase PostgreSQL.
2. **Object Storage**: Upload a PDF invoice on an asset, confirm file appears in Supabase Storage `asset-documents` bucket and opens via signed URL.
3. **RBAC**: Sign in as an `employee`, verify create/edit/backup controls are hidden and direct `POST /api/v1/assets` returns `403 Forbidden` and logs `access.denied`.
4. **Backup & Disaster Recovery**: As `administrator`, click **Trigger Cloud Backup** on **Cloud Infrastructure**, verify `.json.gz` appears in `asset-backups`, delete/modify an asset, and run **Restore** to confirm transactional recovery.

---

## 10. Limitations & Future Enhancements
- **Free-Tier Cold Starts**: Render free web services spin down after inactivity, causing a ~30–50s initial request warm-up.
- **In-Process Cron**: Automated backups run inside the Node process (`node-cron`); in multi-instance production deployments, offload scheduling to an external Render Cron Job or GitHub Actions to avoid duplicate triggers.
- **Future Enhancements**: Multi-region read replicas, QR/barcode label printing, SSO/SAML integration, and automated warranty expiration email alerts.
