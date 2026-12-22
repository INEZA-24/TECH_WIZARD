const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

// Use the app's pinned compiler and an in-memory Storage adapter. No credentials or writes.
function load(file, storage, globals = {}) {
  const js = ts.transpileModule(readFileSync(join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const out = {};
  function dependency(path) {
    if (path.endsWith('/document-key')) return keys;
    assert.ok(path.endsWith('/supabase-client'));
    return { supabase: { storage: { from(bucket) {
      assert.equal(bucket, 'portfolio-documents');
      return storage;
    } } } };
  }
  new Function('exports', 'require', ...Object.keys(globals), js)(out, dependency, ...Object.values(globals));
  return out;
}
const keys = load('lib/document-key.ts');

test('PDF is preserved, never overwritten, and gets a distinct path on each upload', async () => {
  const file = new File(['%PDF-1.4\nexample\n%%EOF'], 'Résumé / 2026.PDF');
  const { uploadDocument } = load('lib/document-upload.ts', {
    async upload(key, blob, options) {
      assert.ok(keys.isUpload(key));
      assert.equal(options.upsert, false);
      assert.equal(blob.type, 'application/pdf');
      assert.equal(await blob.text(), await file.text());
      return { error: null };
    },
  });
  const key = await uploadDocument(file);
  assert.match(keys.documentLabel(key), /2026.pdf/);
  assert.notEqual(key, await uploadDocument(file));
});

test('rejects empty, oversize, mislabeled and unsupported files before upload', async () => {
  const { prepareDocument } = load('lib/document-upload.ts');
  await assert.rejects(prepareDocument(new File([], 'empty.pdf')), /non-empty/);
  await assert.rejects(prepareDocument(new File(['%PDF-', new Uint8Array(4999996)], 'a.pdf')), /5 MB/);
  await prepareDocument(new File(['%PDF-', new Uint8Array(4999995)], 'a.pdf'));
  for (const name of ['fake.pdf', 'x.svg', 'fake.jpg', 'fake.webp', 'fake.png']) {
    await assert.rejects(prepareDocument(new File(['<html>'], name)), /valid PDF/);
  }
});

test('images use a bounded canvas and WebP output, and release their local URLs', async () => {
  let revoked = false;
  const canvas = {
    getContext: () => ({ drawImage() {} }),
    toBlob: (done, type) => done(new Blob(['fixture'], { type })),
  };
  const { prepareDocument } = load('lib/document-upload.ts', {}, {
    Image: class { naturalWidth = 4000; naturalHeight = 2000; async decode() {} },
    URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL: () => { revoked = true; } },
    document: { createElement: () => canvas },
  });
  const result = await prepareDocument(new File([Uint8Array.of(255, 216, 255)], 'photo.jpg'));
  assert.equal(result.body.type, 'image/webp');
  assert.match(result.key, /-photo.webp$/);
  assert.deepEqual([canvas.width, canvas.height, revoked], [2560, 1280, true]);
});

test('viewer signs only valid uploaded keys and never caches redirects or exposes private failures', async () => {
  const published = keys.documentKey('test.pdf', 'pdf');
  let calls = 0;
  const { GET } = load('app/api/documents/[file]/route.ts', {
    async createSignedUrl(key, ttl) {
      calls++;
      assert.equal(ttl, 120);
      return key === published ? { data: { signedUrl: 'https://example.org/file' } } : { error: 'private' };
    },
  });
  const get = file => GET(null, { params: Promise.resolve({ file }) });
  for (const file of ['../file.pdf', 'old.pdf', 'https://example.com/test', published + '.svg']) {
    assert.equal((await get(file)).status, 404);
  }
  assert.equal(calls, 0);
  const response = await get(published);
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('Location'), 'https://example.org/file');
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const draft = await get(keys.documentKey('draft.pdf', 'pdf'));
  assert.equal(draft.status, 404);
  assert.equal(draft.headers.get('Location'), null);
});
