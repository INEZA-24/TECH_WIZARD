const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const code = readFileSync(join(__dirname, '..', 'script', 'content-store.js'), 'utf8');
const project = { id: 'one', slug: 'class-booking', published: true,
    github: 'https://github.com/example/project.git', demo: 'https://example.org/app' };
const study = { project_id: 'one', published: true, motivation: 'Make booking easier.' };

function fixture(...replies) {
    const calls = [];
    const window = {};
    vm.runInNewContext(code, { window, URL, console: { warn() {} },
        fetch: async (url, options) => {
            calls.push({ url, options });
            const reply = replies.shift();
            if (!reply) return { ok: false, status: 503 };
            return { ok: true, json: async () => reply };
        }
    });
    return { store: window.PortfolioContentStore, calls };
}

test('the list requests only the publication flag and keeps cards without a study', async () => {
    const { store, calls } = fixture([
        { ...project, study }, { ...project, study: null },
        { ...project, study: { ...study, published: false } },
        { ...project, published: false, study }, { ...project, study: [study] }
    ]);
    const cards = await store.loadProjects();
    assert.equal(cards.length, 4);
    assert.equal(cards[0].detailsUrl, 'project.html?slug=class-booking');
    assert.equal(cards[1].detailsUrl, '');
    assert.equal(cards[2].detailsUrl, '');
    assert.equal(cards[2].github, 'https://github.com/example/project');
    assert.equal(cards[2].demo, project.demo);
    assert.equal(cards[3].detailsUrl, cards[0].detailsUrl);
    assert.ok(cards.every(card => !('study' in card)));
    const params = new URL(calls[0].url).searchParams;
    assert.equal(params.get('select'), '*,study:project_case_studies(published)');
    assert.equal(params.get('published'), 'eq.true');
    assert.equal(params.get('study.published'), 'eq.true');
    assert.equal(calls[0].options.cache, 'no-store');
});

test('a direct link fetches only its published project and case study', async () => {
    const { store, calls } = fixture([{ ...project, study: [study] }]);
    const result = await store.loadCaseStudy(project.slug);
    assert.equal(result.study.motivation, study.motivation);
    const params = new URL(calls[0].url).searchParams;
    assert.equal(params.get('slug'), 'eq.class-booking');
    assert.equal(params.get('published'), 'eq.true');
    assert.equal(params.get('study.published'), 'eq.true');
    assert.equal(params.get('select'), '*,study:project_case_studies!inner(*)');
    assert.equal(params.get('limit'), '1');
});

test('missing, mismatched and private details all stay unavailable', async () => {
    for (const rows of [[], [project], [{ ...project, study: [] }],
        [{ ...project, study: { ...study, published: false } }],
        [{ ...project, study, published: false }], [{ ...project, study, slug: 'different' }],
        [{ ...project, study: { ...study, project_id: 'two' } }]]) {
        const { store, calls } = fixture(rows);
        assert.equal(await store.loadCaseStudy(project.slug), null);
        assert.equal(calls.length, 1);
    }
});

test('unsafe links, slugs and malformed tags stay out of the UI', async () => {
    const { store, calls } = fixture([{ ...project, study, slug: 'x&limit=2',
        github: 'javascript:void(0)', demo: 'data:text/html,test', tags: [null, 1, 'Web'] }]);
    for (const slug of [null, undefined, '', '../path', 'a&published=eq.false', '*']) {
        assert.equal(await store.loadCaseStudy(slug), null);
    }
    assert.equal(calls.length, 0);
    const [card] = await store.loadProjects();
    assert.equal(card.detailsUrl + card.github + card.demo, '');
    assert.equal(card.tags.join(), 'Web');
});

test('failure of the relationship still allows cards, never a cached case study', async () => {
    const { store, calls } = fixture(null, [project]);
    assert.equal((await store.loadProjects())[0].detailsUrl, '');
    assert.equal(calls.length, 2);
    assert.doesNotMatch(calls[1].url, /project_case_studies/);
    const local = fixture(null, null, { projects: [{ ...project, study }] });
    assert.equal((await local.store.loadProjects())[0].detailsUrl, '');
    const failed = fixture(null);
    await assert.rejects(failed.store.loadCaseStudy(project.slug), /request failed/);
    assert.equal(failed.calls.length, 1);
});

test('empty public list never restores removed projects', async () => {
    const { store, calls } = fixture([], [project]);
    assert.equal((await store.loadProjects()).length, 0);
    assert.equal(calls.length, 1);
});
