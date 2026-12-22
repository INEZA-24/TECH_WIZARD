(function () {
    'use strict';

    const store = window.PortfolioContentStore;
    const byId = id => document.getElementById(id);
    const labels = { recognition: 'Recognition', competition: 'Competition', leadership: 'Leadership' };

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function symbol(icon) {
        const name = /^fa-[a-z0-9-]+$/.test(icon) ? icon : 'fa-award';
        const node = element('i', 'fas ' + name);
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    function addLinks(parent, item) {
        const actions = element('div', 'achievement-actions');
        const file = item.certificate_file;
        // Only accept a filename. The content store routes uploads and GitHub files separately.
        if (file && /^[^/\\]+[.](pdf|webp|png|jpe?g)$/i.test(file)) {
            const button = element('button', 'achievement-document-link', 'View Award');
            button.type = 'button';
            button.prepend(symbol('fa-award'));
            button.setAttribute('aria-label', 'View award for ' + item.title);
            button.addEventListener('click', () => {
                const url = store.resolveCertificateAsset(file);
                showCredential({
                    title: item.title, issuer: item.organization, issuedAtLabel: item.date_label,
                    assetUrl: url, isPdf: store.isPdfCertificate(url)
                });
            });
            actions.append(button);
        }
        if (item.external_url && /^https?:\/\/\S+$/i.test(item.external_url)) {
            const link = element('a', 'achievement-document-link', 'Learn more');
            link.href = item.external_url;
            link.rel = 'noopener noreferrer';
            link.target = '_blank';
            link.setAttribute('aria-label', 'Learn more about ' + item.title);
            actions.append(link);
        }
        if (actions.childElementCount) parent.append(actions);
    }

    function feature(item) {
        const primary = item.featured_position === 1;
        const card = element('article', primary ? 'featured-achievement-major' : 'featured-achievement-card');
        const copy = primary ? element('div', 'featured-achievement-copy') : card;
        if (primary) {
            const artwork = element('div', 'featured-achievement-symbol');
            artwork.setAttribute('aria-hidden', 'true');
            artwork.append(element('span', 'symbol-ring'), symbol(item.icon));
            card.append(artwork, copy);
        }
        const label = item.featured_label || item.categories.map(key => labels[key]).join(' & ');
        const meta = element('div', 'achievement-meta');
        if (item.organization) meta.append(element('span', '', item.organization));
        meta.append(element('span', '', item.date_label));
        copy.append(element('span', 'achievement-type', label), element('h3', '', item.title),
            element('p', '', item.description), meta);
        addLinks(copy, item);
        return card;
    }

    function renderHighlights(items) {
        const primary = items.find(item => item.featured_position === 1);
        const supporting = items.filter(item => [2, 3].includes(item.featured_position))
            .sort((a, b) => a.featured_position - b.featured_position);
        const cards = byId('featuredAchievementCards');
        cards.replaceChildren();
        if (primary) cards.append(feature(primary));
        if (supporting.length) {
            const grid = element('div', 'featured-achievement-grid');
            grid.append(...supporting.map(feature));
            cards.append(grid);
        }
        byId('featuredAchievements').hidden = !cards.childElementCount;
    }

    function listEntry(item, leadership) {
        const row = element('article', leadership ? 'leadership-timeline-item' : 'achievement-list-item');
        const copy = element('div', leadership ? '' : 'achievement-list-copy');
        copy.append(element('h3', '', item.title), element('p', '', item.description));
        if (item.organization) copy.append(element('span', 'achievement-organization', item.organization));
        addLinks(copy, item);

        if (leadership) {
            const node = element('span', 'leadership-timeline-node');
            node.setAttribute('aria-hidden', 'true');
            row.append(element('time', '', item.date_label), node, copy);
        } else {
            const icon = element('span', 'achievement-list-icon');
            icon.append(symbol(item.icon));
            row.append(icon, copy, element('span', 'achievement-list-marker', item.date_label));
        }
        return row;
    }

    function renderSection(items, category, target, total, countLabel) {
        const rows = items.filter(item => item.categories.includes(category));
        byId(total).textContent = String(rows.length);
        if (countLabel) byId(countLabel).textContent = rows.length + (rows.length === 1 ? ' item' : ' items');
        const list = byId(target);
        list.replaceChildren(...rows.map(item => listEntry(item, category === 'leadership')));
        if (!rows.length) list.append(element('p', 'achievements-empty', 'No published entries yet.'));
    }

    async function load() {
        const status = byId('achievementsStatus');
        status.textContent = 'Loading achievements…';
        try {
            const items = await store.loadAchievements();
            renderHighlights(items);
            renderSection(items, 'recognition', 'recognitionList', 'totalRecognition', 'recognitionCountLabel');
            renderSection(items, 'competition', 'competitionList', 'totalCompetitions', 'competitionCountLabel');
            renderSection(items, 'leadership', 'leadershipTimeline', 'totalLeadership');
            status.textContent = '';
        } catch (error) {
            console.warn('Could not load achievements.', error);
            const retry = element('button', 'achievement-document-link', 'Retry');
            retry.type = 'button';
            retry.addEventListener('click', load);
            status.replaceChildren('Could not load achievements. ', retry);
        }
    }

    load();
})();
