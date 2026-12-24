(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const text = value => typeof value === 'string' ? value.trim() : '';
  const list = value => Array.isArray(value) ? value : [];

  function mediaUrl(value) {
    try {
      const url = new URL(text(value));
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  }

  function setupMenu() {
    const menu = byId('navLinks');
    const button = byId('hamburger');
    function setOpen(open) {
      menu.classList.toggle('active', open);
      button.classList.toggle('active', open);
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
      document.body.classList.toggle('no-scroll', open);
    }
    button.onclick = () => setOpen(!menu.classList.contains('active'));
    document.addEventListener('click', event => {
      if (menu.classList.contains('active') && !button.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.classList.contains('active')) {
        setOpen(false);
        button.focus();
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 768 && menu.classList.contains('active')) setOpen(false);
    });
  }

  function renderIntro(project) {
    const title = text(project.title) || 'Project';
    document.title = title + ' | Fidele';
    const words = title.split(/\s+/);
    const split = words.length < 3 ? words.length : Math.ceil(words.length / 2);
    byId('title').textContent = words.slice(0, split).join(' ');
    if (split < words.length) {
      const accent = document.createElement('span');
      accent.textContent = words.slice(split).join(' ');
      byId('title').append(document.createElement('br'), accent);
    }
    byId('summary').textContent = text(project.study.introduction) || text(project.description);
    byId('summary').hidden = !byId('summary').textContent;
    for (const tag of project.tags.slice(0, 4)) {
      const item = document.createElement('span');
      item.textContent = tag;
      byId('tags').append(item);
    }
    for (const [id, link] of [['live', project.demo], ['code', project.github]]) {
      byId(id).hidden = !link;
      if (link) byId(id).href = link;
    }
    byId('actions').hidden = !project.github && !project.demo;
  }

  function renderStory({ study, tags }) {
    const fields = {
      role: study.my_role, school: study.built_for, stack: tags.join(', '),
      story: study.motivation, process: study.how_it_works,
      behind: study.development_challenges, result: study.impact,
      lesson: study.lessons_learned, next: study.future_improvements
    };
    for (const [id, value] of Object.entries(fields)) {
      byId(id).textContent = text(value);
      byId(id + 'Row').hidden = !text(value);
    }
    document.querySelector('.facts').hidden = !document.querySelector('.facts dl > div:not([hidden])');

    const steps = list(study.architecture_steps).map(text).filter(Boolean);
    const architecture = text(study.architecture);
    const show = study.show_architecture === true && (steps.length || architecture);
    byId('architecture').hidden = !show;
    if (!show) return;

    byId('tech').textContent = architecture;
    byId('steps').hidden = !steps.length;
    steps.forEach((label, index) => {
      const item = document.createElement('div');
      const icon = document.createElement('i');
      icon.setAttribute('aria-hidden', 'true');
      icon.className = 'ic fas fa-' + (steps.length === 3
        ? ['laptop', 'server', 'database'][index] : 'layer-group');
      item.append(icon, label);
      byId('steps').append(item);
    });
  }

  function renderGallery({ study, image, title }) {
    const slides = list(study.gallery).filter(item => mediaUrl(item?.url));
    const video = mediaUrl(study.demo_video_url);
    const cover = mediaUrl(image);
    const usingCover = !slides.length && !!cover;
    if (usingCover) {
      slides.push({ url: cover, label: title, alt: title });
      byId('picture').classList.add('cover');
    }
    const play = byId('play');
    if (!slides.length) {
      byId('gallery').hidden = true;
      if (video) {
        const link = document.createElement('a');
        link.href = video;
        link.className = 'cta';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Watch demo';
        byId('actions').hidden = false;
        byId('actions').append(link);
      }
      return;
    }

    const multiple = slides.length > 1;
    const tabs = byId('slides');
    const viewer = byId('viewer');
    const toggle = byId('toggle');
    let index = 0;
    let timer = null;

    function paint(target, slide) {
      const img = new Image();
      img.alt = text(slide.alt) || text(slide.caption) || text(slide.label) || title;
      img.onerror = () => {
        if (target.firstChild !== img) return;
        if (cover && img.src !== cover) {
          img.src = cover;
          img.alt = title;
          img.style.objectFit = 'contain';
          return;
        }
        const message = document.createElement('p');
        message.textContent = 'Image unavailable';
        target.replaceChildren(message);
      };
      target.replaceChildren(img);
      img.src = mediaUrl(slide.url);
    }

    function select(next) {
      index = (next + slides.length) % slides.length;
      const slide = slides[index];
      Array.from(tabs.children).forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === index));
      });
      paint(byId('picture'), slide);
      if (!viewer.open) return;
      byId('viewerTitle').textContent = text(slide.label) || title;
      byId('caption').textContent = text(slide.caption);
      byId('footnote').textContent = multiple ? (index + 1) + ' of ' + slides.length : '';
      paint(byId('fullPicture'), slide);
    }

    function schedule(playing) {
      clearTimeout(timer);
      timer = null;
      const bar = byId('elapsed');
      bar.classList.remove('running');
      toggle.setAttribute('aria-label', playing ? 'Pause walkthrough' : 'Play walkthrough');
      toggle.firstElementChild.className = playing ? 'ic fas fa-pause' : 'ic fas fa-play';
      if (!playing) return;
      // Restart the progress bar for each slide, stopping at the final image.
      void bar.offsetWidth;
      bar.classList.add('running');
      timer = setTimeout(() => {
        select(index + 1);
        schedule(index < slides.length - 1);
      }, 6000);
    }

    function open(autoplay) {
      viewer.showModal();
      document.body.classList.add('no-scroll');
      select(autoplay ? 0 : index);
      schedule(autoplay);
    }

    function step(delta) {
      schedule(false);
      select(index + delta);
    }

    tabs.hidden = !multiple;
    viewer.querySelector('.tourControls').hidden = !multiple;
    viewer.querySelector('.tourline').hidden = !multiple;
    viewer.querySelector('.tourRow').hidden = !multiple && !text(slides[0].caption);
    if (multiple) slides.forEach((slide, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text(slide.label) || 'Image ' + (i + 1);
      button.onclick = () => select(i);
      tabs.append(button);
    });
    byId('expand').onclick = () => open(false);
    if (video) {
      const link = document.createElement('a');
      link.className = 'play';
      link.href = video;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.append(play.firstElementChild, 'Watch demo');
      play.replaceWith(link);
    } else if (multiple) {
      play.hidden = false;
      play.onclick = () => open(true);
    }

    byId('previous').onclick = () => step(-1);
    byId('following').onclick = () => step(1);
    toggle.onclick = () => {
      if (!timer && index === slides.length - 1) select(0);
      schedule(!timer);
    };
    viewer.onkeydown = event => {
      if (!multiple) return;
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    };
    viewer.querySelector('.dismiss').onclick = () => viewer.close();
    viewer.onclose = () => {
      schedule(false);
      byId('fullPicture').replaceChildren();
      document.body.classList.remove('no-scroll');
      tabs.children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    select(0);
  }

  async function init() {
    byId('year').textContent = new Date().getFullYear();
    setupMenu();
    try {
      const slug = new URLSearchParams(location.search).get('slug');
      const project = await window.PortfolioContentStore.loadCaseStudy(slug);
      if (!project) {
        byId('message').textContent = 'This project page is unavailable.';
        return;
      }
      renderIntro(project);
      renderStory(project);
      renderGallery(project);
      byId('state').hidden = true;
      byId('details').hidden = false;
      window.dispatchEvent(new Event('resize'));
    } catch (error) {
      console.error('Unable to load project', error);
      byId('message').textContent = 'Couldn’t load this project.';
      byId('retry').hidden = false;
      byId('retry').onclick = () => location.reload();
    }
  }

  init();
})();
