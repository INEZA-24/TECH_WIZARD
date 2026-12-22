export const DOCUMENT_BUCKET = 'portfolio-documents';
export const isUpload = (name: string) =>
  /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9_-]{1,64}[.](pdf|webp)$/.test(name);

export function documentKey(filename: string, extension: 'pdf' | 'webp') {
  const stem = filename.replace(/\.[^.]+$/, '').normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-').slice(0, 64).replace(/^-+|-+$/g, '');
  return 'upload-' + crypto.randomUUID() + '-' + (stem || 'document') + '.' + extension;
}

export function documentLabel(name: string) {
  // Keep the first eight characters of the ID to distinguish repeated filenames.
  return isUpload(name) ? name.slice(44) + ' · ' + name.slice(7, 15) : name;
}
