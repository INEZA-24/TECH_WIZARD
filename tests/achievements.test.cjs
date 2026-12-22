const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('certifications.html');

// A small DOM stand-in keeps this static site's tests dependency-free.
function element(tag) {
    return {
        tag, children: [], events: {}, textContent: '',
        get childElementCount() { return this.children.length; },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, callback) { this.events[name] = callback; },
        append(...nodes) { this.children.push(...nodes); },
        prepend(node) { this.children.unshift(node); },
        replaceChildren(...nodes) { this.children = nodes; },
    };
}
function find(root, tag) {
    return [root, ...root.children.flatMap(child => find(child, tag))].filter(node => node.tag === tag);
}
async function render(rows) {
    const nodes = Object.fromEntries(Array.from(html.matchAll(/id="([^"]+)"/g), ([, id]) => [id, element('div')]));
    const previews = [];
    const requests = [];
    const context = vm.createContext({
        window: {}, document: { createElement: element, getElementById: id => nodes[id] },
        showCredential: entry => previews.push(entry),
        fetch: async url => {
            requests.push(url);
            if (rows === 'missing') {
                if (url === 'data/achievements.json') return { ok: true, json: () => JSON.parse(read(url)) };
                return { ok: false, status: 404, json: () => ({ code: 'PGRST205' }) };
            }
            return { ok: !!rows, status: 503, json: async () => rows };
        },
    });
    for (const file of ['script/content-store.js', 'script/achievements-refinements.js']) {
        vm.runInContext(read(file), context);
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests.length, rows === 'missing' ? 2 : 1);
    assert.match(requests[0], /\/achievements\?.*published=eq.true&order=sort_order.asc/);
    return { nodes, previews };
}

const award = {
    published: true, title: 'Test award', date_label: '2026', categories: ['recognition', 'competition'],
    featured_position: 1, certificate_file: 'Award file.pdf', icon: 'fa-code',
};

test('one achievement can be featured and counted in two sections while drafts stay hidden', async () => {
    const { nodes, previews } = await render([
        award, { ...award, published: false, featured_position: 2 },
        { ...award, categories: ['leadership'], featured_position: null },
    ]);
    assert.equal(nodes.totalRecognition.textContent, '1');
    assert.equal(nodes.totalCompetitions.textContent, '1');
    assert.equal(nodes.totalLeadership.textContent, '1');
    assert.equal(nodes.recognitionCountLabel.textContent, '1 item');
    assert.equal(nodes.featuredAchievementCards.childElementCount, 1);
    find(nodes.featuredAchievementCards, 'button')[0].events.click();
    assert.equal(previews[0].isPdf, true);
    assert.equal(previews[0].assetUrl, 'https://wizadmin.vercel.app/certificates/Award%20file.pdf');
});

test('supporting positions are independent of section order, and images open in the viewer', async () => {
    const { nodes, previews } = await render([
        { ...award, title: 'Right', featured_position: 3 },
        { ...award, title: 'Left', featured_position: 2, certificate_file: 'Medal.webp' },
    ]);
    assert.deepEqual(find(nodes.featuredAchievementCards, 'h3').map(node => node.textContent), ['Left', 'Right']);
    assert.deepEqual(find(nodes.recognitionList, 'h3').map(node => node.textContent), ['Right', 'Left']);
    find(nodes.featuredAchievementCards, 'button')[0].events.click();
    assert.equal(previews[0].isPdf, false);
    assert.match(previews[0].assetUrl, /\/Medal.webp$/);
});

test('standard entries stay visible, use text, and only link to suitable destinations', async () => {
    const { nodes } = await render([
        { ...award, title: '<b>literal</b>', certificate_file: '../private.pdf', external_url: 'javascript:void(0)', featured_position: null },
        { ...award, external_url: 'https://example.org/event', certificate_file: '', featured_position: null },
    ]);
    assert.equal(nodes.featuredAchievements.hidden, true);
    assert.equal(find(nodes.recognitionList, 'h3')[0].textContent, '<b>literal</b>');
    assert.equal(find(nodes.recognitionList, 'button').length, 0);
    assert.deepEqual(find(nodes.recognitionList, 'a').map(a => a.href), ['https://example.org/event']);
});

test('an empty published list stays empty, and an outage offers a retry', async () => {
    const { nodes } = await render([]);
    assert.equal(nodes.featuredAchievements.hidden, true);
    assert.equal(nodes.totalRecognition.textContent, '0');
    assert.equal(nodes.achievementsStatus.textContent, '');
    const failed = await render(null);
    assert.equal(failed.nodes.achievementsStatus.children[1].textContent, 'Retry');
});

test('a preview without the new table keeps the previous public highlights and totals', async () => {
    const { nodes } = await render('missing');
    assert.equal(nodes.totalRecognition.textContent, '3');
    assert.equal(nodes.totalCompetitions.textContent, '4');
    assert.equal(nodes.totalLeadership.textContent, '3');
    assert.deepEqual(find(nodes.featuredAchievementCards, 'h3').map(node => node.textContent), [
        'ICSC 2026: Qualification Round Special Honour',
        'FTC Robotics: Certificate of Recognition',
        'FLL National Finals: Two Finalist Medals at 16',
    ]);
});

test('uploaded PDFs resolve only on opening the award and keep PDF viewer behavior', async () => {
    const key = 'upload-8e31a9ae-f076-4dff-bf34-b4a55798eb04-test-award.pdf';
    const { nodes, previews } = await render([{ ...award, certificate_file: key }]);
    assert.equal(previews.length, 0);
    find(nodes.recognitionList, 'button')[0].events.click();
    assert.equal(previews[0].assetUrl, 'https://wizadmin.vercel.app/api/documents/' + key);
    assert.equal(previews[0].isPdf, true);
});

test('certificate inventory can mix new uploads with original GitHub files', async () => {
    const upload = 'upload-8e31a9ae-f076-4dff-bf34-b4a55798eb04-test.webp';
    const context = vm.createContext({
        window: {}, fetch: async () => ({ ok: true, json: async () =>
            [upload, 'Award file.pdf', 'upload-old.webp'].map(certificate_file => ({ certificate_file })) }),
    });
    vm.runInContext(read('script/content-store.js'), context);
    const [photo, pdf, old] = await context.window.PortfolioContentStore.loadCertifications();
    assert.equal(photo.image, 'https://wizadmin.vercel.app/api/documents/' + upload);
    assert.equal(photo.isPdf, false);
    assert.equal(pdf.assetUrl, 'https://wizadmin.vercel.app/certificates/Award%20file.pdf');
    assert.equal(pdf.image, '');
    assert.equal(old.image, 'https://wizadmin.vercel.app/certificates/upload-old.webp');
});
