# Portfolio Admin Starter

This folder contains the private Next.js admin dashboard for managing Tech Wizard portfolio content. It connects to Supabase for authentication and persistent project, achievement and certificate management when Supabase environment variables are configured.

## Current status

The admin app includes:

- Supabase email/password authentication when environment variables are configured.
- Local mock authentication only when Supabase is not configured, for development previews.
- Protected admin layout for mock/real sessions.
- Dashboard overview with Supabase-backed totals when connected.
- Projects content manager with Supabase create, read, update, and delete.
- Achievements with multiple sections, draft publishing and three featured positions.
- Certificates content manager with Supabase create, read, update, and delete.
- Manual certificate file selection from `portfolio-admin-starter/public/certificates`.
- Responsive desktop sidebar and mobile navigation.
- Reusable UI primitives.
- Delete confirmations, inline validation, toast feedback, empty states, and search.
- Supabase SQL/schema files aligned with the admin content contract.

Without Supabase, projects and certificates use temporary demo data. The achievements editor requires Supabase.

## Admin routes

- `/admin/login`
- `/admin/dashboard`
- `/admin/projects`
- `/admin/achievements`
- `/admin/certificates`

## Quick start

```bash
cd portfolio-admin-starter
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Environment variables

Create `.env.local` from `.env.example`:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_for_secure_server_actions
```

Real Supabase values are required for persistent database CRUD. Without them, the app uses local demo data only.

## Achievements

Run [add-achievements.sql](supabase/add-achievements.sql) **once before deploying** the admin and portfolio updates. Use the SQL editor in the existing Supabase project. Verify that the Auth user ID in the migration matches the approved admin in your project. The script creates a separate table with row level security and seeds eight achievements in one transaction. It stops if the table already exists. It leaves projects and certifications alone. The public page uses the original eight entries from `data/achievements.json` only if the API reports that the table is missing. An empty published list stays empty.

1. Check that the admin preview lists eight achievements. The portfolio should show three recognitions, four competition milestones and three leadership entries. ICSC and FLL each appear in two sections.
2. Open the ICSC award. The PDF should open in the existing viewer. For new files, commit a PDF or supported image to `public/certificates` in the admin app and redeploy the admin before choosing it in the editor. These assets are public even when linked from a draft.
3. Create a draft and verify that a signed-out portfolio visitor cannot see it. Choose a section and tick Published to make it visible. To free a featured position, first move its current occupant to Standard or unpublish it. Standard entries remain in their selected sections.
4. Verify both previews before merging. To roll back the interface, redeploy the prior portfolio and admin versions. Leave the achievements table intact to preserve edits.

Run `node --test tests/achievements.test.cjs` from the repository root to check the public rendering with local fixtures.

## Manual certificate files

Place certificate images/documents manually in:

```text
portfolio-admin-starter/public/certificates/
```

Supported file extensions are configured in `lib/certificate-assets.ts`. The admin panel lists existing files from this folder and stores the selected filename/key in Supabase as `certificate_file`.

## Commands

```bash
npm run dev
npm run build
npm run lint
npm run typecheck
```

## Supabase preparation

The `supabase` folder contains SQL for the backend:

- `supabase/schema.sql` creates foundational `projects` and `certifications` tables.
- `supabase/rls.sql` enables Row Level Security and basic policies.
- `supabase/certificate-file-migration.sql` renames the old certificate `image` column to `certificate_file` for existing deployments.
- `supabase/project-image-migration.sql` adds the project `image` column for existing deployments.

Before production, review and tighten RLS so only approved admin users can write content.
