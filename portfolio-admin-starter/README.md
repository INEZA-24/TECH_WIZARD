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
- Direct uploads, reusable documents and GitHub file selection in both editors.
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
```

Real Supabase values are required for persistent database CRUD. Without them, the app uses local demo data only.

## Achievements

Run [add-achievements.sql](supabase/add-achievements.sql) **once before deploying** the admin and portfolio updates. Use the SQL editor in the existing Supabase project. Verify that the Auth user ID in the migration matches the approved admin in your project. The script creates a separate table with row level security and seeds eight achievements in one transaction. It stops if the table already exists. It leaves projects and certifications alone. The public page uses the original eight entries from `data/achievements.json` only if the API reports that the table is missing. An empty published list stays empty.

1. Check that the admin preview lists eight achievements. The portfolio should show three recognitions, four competition milestones and three leadership entries. ICSC and FLL each appear in two sections.
2. Open the ICSC award. The PDF should open in the existing viewer. For new files, see the two options below.
3. Create a draft and verify that a signed-out portfolio visitor cannot see it. Choose a section and tick Published to make it visible. To free a featured position, first move its current occupant to Standard or unpublish it. Standard entries remain in their selected sections.
4. Verify both previews before merging. To roll back the interface, redeploy the prior portfolio and admin versions. Leave the achievements table intact to preserve edits.

Run `node --test tests/achievements.test.cjs` from the repository root to check the public rendering with local fixtures.

## Document uploads

After the achievements migration, verify the same admin Auth UUID and run [add-document-uploads.sql](supabase/add-document-uploads.sql) once. It creates the private `portfolio-documents` bucket and a read-only inventory function. The upload and signing paths use the existing public Supabase URL and anon key. No service role key is needed.

- **Select existing** lists GitHub files and previous uploads. GitHub files are public even when used only on a draft. Selection still works when the inventory is unavailable.
- **Upload new** accepts a PDF, PNG, JPEG or WebP up to 5,000,000 bytes. Save validates the form before sending a file. The browser fits images within 2560 pixels and encodes WebP. PDFs stay unchanged. Each upload gets a unique key. When a row save fails after an upload, retry with that file selected.
- The portfolio resolves upload keys through `/api/documents/[file]` on the admin site. Storage RLS checks for a published reference in either table before the anonymous client can issue a two-minute link. PDFs are requested only on opening the viewer. An already issued link may work until it expires.
- Unpublishing, replacing or deleting an entry leaves its file available for reuse. Only files referenced by a published entry remain available to new visitors. Check both tables before manually removing unused uploads in Supabase Storage.
- The dashboard measures this bucket against a 1 GB budget and warns at 80%. Check organization usage separately if you have other buckets or projects.

For verification run `node --test tests/*.test.cjs portfolio-admin-starter/tests/*.test.cjs` at the repository root after installing admin dependencies, then `npm run typecheck` and `npm run build` in the admin folder.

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

## Project case studies

Open Projects and edit a project. Overview controls the original card, including its own publish setting. Story, Media, Development and Impact are optional. Save with **Publish case study** off to keep a draft. A card-only edit leaves its case study alone. Deleting a project also deletes its linked case study.

The connected editor uses the existing Supabase migration `add_portfolio_project_case_studies`. It loads the optional one-to-one relationship by project ID. Timestamps guard against overwriting another editing session. Each table saves separately. After a partial save the dialog reports which part succeeded and keeps the other edits available for retry.

For a local review, run the app without Supabase variables. Demo changes last until the page reloads. Select existing and Upload use authenticated storage and are only available when connected. A preview with real Supabase variables writes to the configured database.

### Gallery

- Add a permanent HTTPS image link, select an existing WebP or upload JPG, PNG or WebP images up to 5 MB each. The first image is the cover. The existing card image remains separate.
- New files upload on save. After a failed save the open editor retains successful uploads for retry. Removing a gallery entry leaves the underlying object available for reuse.
- The administrator previews private uploads using temporary links. The database keeps the stable Wizadmin document URL. A direct external link retains its own access rules.
- The homepage and Projects list show **View Details** only when both the project and its case study are published. Direct links use `project.html?slug=<project-slug>`. Unpublishing the study keeps the original project card and its links.
- The viewer opens the first image, with a walkthrough available for multiple images. A permanent HTTPS video link takes precedence and opens in a new tab. The project image is the fallback when the gallery is empty.

### Public gallery access

After installing document uploads and the case study table, apply this policy update once through Supabase migrations. It keeps the bucket private and retains the existing certificate and achievement rules. It only enables the Wizadmin redirect for a gallery image when the stored URL matches the exact uploaded WebP key and both records are published. External gallery links work independently.

```sql
alter policy "Visitors read documents linked to published entries"
on storage.objects to anon
using (
  bucket_id = 'portfolio-documents' and (
    exists (select 1 from public.certifications c where c.published and c.certificate_file = objects.name)
    or exists (select 1 from public.achievements a where a.published and a.certificate_file = objects.name)
    or (
      objects.name ~ '^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9_-]{1,64}[.]webp$'
      and exists (
        select 1
        from public.project_case_studies s
        join public.projects p on p.id = s.project_id
        where p.published and s.published
          and s.gallery @> jsonb_build_array(jsonb_build_object(
            'url', 'https://wizadmin.vercel.app/api/documents/' || objects.name
          ))
      )
    )
  )
);
```

Verify with an uploaded WebP used only by the test gallery. In a signed-out session, request the permanent Wizadmin URL. Expect 404 for a draft, a temporary redirect when both records are published, and 404 again after unpublishing either one. An already issued signed link can remain valid for up to two minutes.
