const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Exercise the app's real TypeScript modules with an in-memory adapter.
function load(file, dependencies = {}) {
  const js = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../lib', file + '.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', js)(exports, (name) => {
    assert.ok(name in dependencies, 'Unexpected dependency ' + name);
    return dependencies[name];
  });
  return exports;
}
const study = load('case-study', { './document-key': load('document-key') });
const { emptyStudy, checkStudy, resolveStudy, saveProjectEdit, moveImage, galleryUrl, uploadedKey } = study;
const key = 'upload-18d81442-291d-4df8-a4df-1d10a395f461-schedule.webp';
const card = { id: 'sample', title: 'Room booking', published: true, featured: true, tags: ['Python'] };

function recorder() {
  const calls = [];
  const snapshots = [];
  const actions = {
    async saveCard(item, exists) {
      calls.push(exists ? 'edit card' : 'add card');
      return { ...item, updatedAt: 'new' };
    },
    async saveStudy(id, fields, previous) {
      assert.equal(id, card.id);
      calls.push(previous ? 'edit study' : 'add study');
      return { ...fields, updated_at: 'new' };
    },
    progress(item) {
      snapshots.push(item);
    },
  };
  return { calls, snapshots, actions };
}

test('editing a card alone never creates a case study or overwrites an existing one', async () => {
  const { actions, calls } = recorder();
  await saveProjectEdit(undefined, card, emptyStudy(), actions);
  const existing = study.readStudy({
    ...emptyStudy(),
    introduction: 'Private',
    updated_at: 'stamp',
    created_at: 'ignore',
    project_id: 'sample',
  });
  assert.equal(existing.created_at, undefined);
  const result = await saveProjectEdit(
    { ...card, study: existing },
    { ...card, title: 'Edit' },
    await resolveStudy(existing, assert.fail, new WeakMap()),
    actions,
  );
  assert.equal(result.study.introduction, 'Private');
  assert.deepEqual(calls, ['add card', 'edit card']);
});

test('draft and card visibility are independent, with safe write order on transitions', async () => {
  const { actions, calls } = recorder();
  const draft = { ...emptyStudy(), introduction: 'Summary' };
  const initial = await saveProjectEdit(card, card, draft, actions);
  assert.equal(initial.published, true);
  assert.equal(initial.study.published, false);
  assert.deepEqual(calls, ['add study']);
  const hidden = { ...card, published: false };
  const published = { ...draft, published: true };
  const second = await saveProjectEdit(initial, hidden, published, actions);
  assert.deepEqual(calls.slice(-2), ['edit card', 'edit study']);
  await saveProjectEdit(second, card, draft, actions);
  assert.deepEqual(calls.slice(-2), ['edit study', 'edit card']);
});

test('retry after a failed study insert uses the saved project without a duplicate insert', async () => {
  const { actions, calls, snapshots } = recorder();
  const draft = { ...emptyStudy(), introduction: 'Draft' };
  await assert.rejects(
    saveProjectEdit(undefined, card, draft, {
      ...actions,
      saveStudy: async () => {
        throw Error('Offline');
      },
    }),
    /Project card saved.*Offline/,
  );
  await saveProjectEdit(snapshots[0], card, draft, actions);
  assert.deepEqual(calls, ['add card', 'add study']);
});

test('if a hidden study cannot be updated the parent stays unpublished', async () => {
  const { actions, calls } = recorder();
  const previous = {
    ...card,
    published: false,
    study: { ...emptyStudy(), published: true, introduction: 'Private' },
  };
  await assert.rejects(
    saveProjectEdit(previous, card, emptyStudy(), {
      ...actions,
      saveStudy: async () => {
        throw Error('Conflict');
      },
    }),
    /Conflict/,
  );
  assert.deepEqual(calls, []);
});

test('validation permits private drafts and rejects broken gallery and video links', () => {
  assert.equal(checkStudy(emptyStudy()), null);
  assert.equal(checkStudy({ ...emptyStudy(), published: true }).tab, 'Story');
  for (const link of [
    'not-a-url',
    'http://example.org',
    'javascript:void(0)',
    'https://example.org/storage/v1/object/sign/abc?token=example',
    'https://example.org/a b',
  ]) {
    assert.equal(checkStudy({ ...emptyStudy(), demo_video_url: link }).tab, 'Media');
    assert.equal(checkStudy({ ...emptyStudy(), gallery: [{ url: link }] }).tab, 'Media');
  }
  assert.equal(checkStudy({ ...emptyStudy(), demo_video_url: 'https://youtu.be/example' }), null);
  assert.equal(uploadedKey(galleryUrl(key)), key);
  assert.throws(() => galleryUrl('upload-invalid.webp'), /WebP/);
  assert.throws(() => galleryUrl(key.replace('.webp', '.pdf')), /WebP/);
});

test('image order, metadata, newlines and completed uploads survive a retry', async () => {
  const first = { file: new File(['a'], 'a.webp'), url: 'pending-a', label: 'First' };
  const second = { file: new File(['b'], 'b.webp'), url: 'pending-b', alt: 'Second' };
  const original = [second, first];
  const draft = {
    ...emptyStudy(),
    gallery: moveImage(original, 1, 0),
    architecture_steps: ['Client ', ' ', 'Database'],
    updated_at: 'v1',
  };
  assert.equal(original[0], second);
  assert.equal(moveImage(original, 0, -1), original);
  const cache = new WeakMap();
  const uploaded = [];
  const upload = async (file) => {
    uploaded.push(file.name);
    if (uploaded.length === 2) throw Error('Offline');
    return key.replace('schedule.webp', file.name);
  };
  await assert.rejects(resolveStudy(draft, upload, cache), /Offline/);
  const result = await resolveStudy(draft, upload, cache);
  assert.deepEqual(uploaded, ['a.webp', 'b.webp', 'b.webp']);
  assert.equal(result.gallery[0].label, 'First');
  assert.equal(result.gallery[1].alt, 'Second');
  assert.equal(result.gallery[0].file, undefined);
  assert.deepEqual(result.architecture_steps, ['Client', 'Database']);
  assert.equal(result.updated_at, undefined);
});

test('Supabase reads the linked row and guards both updates with their own revisions', async () => {
  const calls = [];
  let response;
  const adapter = new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'then'
          ? (ok) => ok(response)
          : (...args) => {
              calls.push([name, ...args]);
              return adapter;
            },
    },
  );
  const service = load('content-service', {
    './case-study': study,
    './supabase-client': { supabase: adapter },
  });
  response = {
    data: [
      {
        ...card,
        updated_at: 'card-v1',
        study: { ...emptyStudy(), introduction: 'First', updated_at: 'study-v1' },
      },
    ],
  };
  const [loaded] = await service.listContent('projects');
  assert.equal(loaded.study.introduction, 'First');
  assert.deepEqual(calls[1], ['select', '*,study:project_case_studies(*)']);
  calls.length = 0;
  response = { data: null, error: null };
  await assert.rejects(service.saveContent('projects', loaded, true), /changed/);
  assert.deepEqual(calls.slice(2, 4), [
    ['eq', 'id', 'sample'],
    ['eq', 'updated_at', 'card-v1'],
  ]);
  assert.equal(calls[1][1].study, undefined);
  calls.length = 0;
  await assert.rejects(service.saveCaseStudy(card.id, loaded.study, loaded.study), /changed/);
  assert.deepEqual(calls.slice(2, 4), [
    ['eq', 'project_id', 'sample'],
    ['eq', 'updated_at', 'study-v1'],
  ]);
  assert.equal(calls[1][1].updated_at, undefined);
  calls.length = 0;
  response = { data: { ...emptyStudy(), updated_at: 'study-v2' } };
  await service.saveCaseStudy(card.id, emptyStudy());
  assert.equal(calls[1][0], 'insert');
  assert.equal(calls[1][1].project_id, card.id);
});
