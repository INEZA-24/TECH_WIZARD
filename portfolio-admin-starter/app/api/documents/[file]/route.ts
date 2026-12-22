import { DOCUMENT_BUCKET, isUpload } from '../../../../lib/document-key';
import { supabase } from '../../../../lib/supabase-client';

// This server-side client has only the anonymous key and no browser session.
// Storage RLS checks both publication flags before signing. Never cache the redirect.
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (isUpload(file)) {
    const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(file, 120);
    if (!error && data?.signedUrl) {
      return new Response(null, { status: 307, headers: { ...headers, Location: data.signedUrl } });
    }
  }
  return new Response('Document unavailable.', { status: 404, headers });
}
