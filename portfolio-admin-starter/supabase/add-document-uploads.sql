-- After add-achievements.sql. Use the same administrator as the two content tables.
-- Private even for files uploaded while saving a draft. Existing GitHub assets stay public.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio-documents', 'portfolio-documents', false, 5000000,
        array['application/pdf', 'image/webp']);

-- Each upload has a new immutable name. Keep both the old file and any other references.
create policy "Admin uploads portfolio documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'portfolio-documents'
  and (select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid
  and name ~ '^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9_-]{1,64}[.](pdf|webp)$'
);

create policy "Admin reads portfolio documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'portfolio-documents'
  and (select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid
);

-- The public viewer uses the anonymous role, never an administrator key.
create policy "Visitors read documents linked to published entries"
on storage.objects for select to anon
using (
  bucket_id = 'portfolio-documents' and (
    exists (select 1 from public.certifications c where c.published and c.certificate_file = objects.name)
    or exists (select 1 from public.achievements a where a.published and a.certificate_file = objects.name)
  )
);

-- A single aggregate avoids list pagination and downloading object metadata.
create function public.portfolio_document_inventory(include_files boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'bytes', coalesce(sum((metadata->>'size')::bigint), 0),
    'count', count(*),
    'files', coalesce(jsonb_agg(name order by created_at desc, name) filter (where include_files), '[]'::jsonb)
  )
  from storage.objects
  where bucket_id = 'portfolio-documents'
  having (select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid
$$;
revoke all on function public.portfolio_document_inventory(boolean) from public, anon, authenticated;
grant execute on function public.portfolio_document_inventory(boolean) to authenticated;

commit;
