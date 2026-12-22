import { DOCUMENT_BUCKET, documentKey } from './document-key';
import { supabase } from './supabase-client';

export const MAX_BYTES = 5_000_000;
export const STORAGE_BUDGET = 1_000_000_000;

export type Inventory = { bytes: number; count: number; files: string[] };
export async function documentInventory(includeFiles = false): Promise<Inventory> {
  const { data, error } = await supabase.rpc('portfolio_document_inventory', { include_files: includeFiles });
  if (error || !data) throw new Error('Upload inventory unavailable.');
  return data;
}

function asWebP(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === 'image/webp') resolve(blob);
    else reject(new Error('This browser could not create WebP. Try another browser or use a PDF.'));
  }, 'image/webp', quality));
}

async function compressImage(file: File): Promise<Blob> {
  const image = new Image();
  const source = URL.createObjectURL(file);
  try {
    image.src = source;
    try { await image.decode(); } catch { throw new Error('Cannot read the image. Choose a valid JPG, PNG or WebP.'); }
    const factor = Math.min(1, 2560 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Cannot process this image in this browser.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob = await asWebP(canvas, 0.9);
    if (blob.size > MAX_BYTES) blob = await asWebP(canvas, 0.76);
    if (file.type === 'image/webp' && file.size <= blob.size && factor === 1) return file;
    return blob;
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function prepareDocument(file: File) {
  if (!file.size) throw new Error('Choose a non-empty file.');
  if (file.size > MAX_BYTES) throw new Error('The file exceeds 5 MB. Choose a smaller file or select an existing one.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...bytes: number[]) => bytes.every((byte, i) => header[i] === byte);
  const signature = String.fromCharCode(...header);
  if (/\.pdf$/i.test(file.name) && signature.startsWith('%PDF-')) {
    return { key: documentKey(file.name, 'pdf'), body: file, type: 'application/pdf' };
  }
  const image = (/\.png$/i.test(file.name) && starts(137,80,78,71,13,10,26,10))
    || (/\.jpe?g$/i.test(file.name) && starts(255,216,255))
    || (/\.webp$/i.test(file.name) && signature.startsWith('RIFF') && signature.slice(8) === 'WEBP');
  if (!image) throw new Error('Choose a valid PDF, PNG, JPG or WebP file with the correct extension.');
  const body = await compressImage(file);
  if (!body.size || body.size > MAX_BYTES) throw new Error('Encoded image exceeds 5 MB. Try a smaller image.');
  return { key: documentKey(file.name, 'webp'), body, type: 'image/webp' };
}

export async function uploadDocument(file: File) {
  const { key, body, type } = await prepareDocument(file);
  try {
    const { error } = await supabase.storage.from(DOCUMENT_BUCKET).upload(key, body.slice(0, body.size, type), {
      contentType: type, cacheControl: '60', upsert: false,
    });
    if (error) throw error;
  } catch {
    throw new Error('Upload failed. Check your connection and storage allowance, or select an existing file.');
  }
  return key;
}
