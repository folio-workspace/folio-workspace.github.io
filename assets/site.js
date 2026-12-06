// Folio website: theme, motion, editor tabs, and the live download link and counter.
(() => {
  const REPO = 'EugeneDenteh/folio-updates';
  // First-time installers only. Update packages (FolioUpdateSetup) are downloaded by
  // existing installs automatically, so they would inflate the number.
  const INSTALLER = /^Folio(?:Offline)?Setup-[\d.]+-x64\.(?:exe|zip)$/i;
  const PRIMARY = /^FolioSetup-[\d.]+-x64\.(?:exe|zip)$/i;
  // Keep historical installer downloads after old releases become private drafts.
  const ARCHIVED_RELEASES = new Set([470574327,470555899,468776427,468329320,468252522,467451015,467113594,467074618,466648309,466542801,461845650,455317918,454603986]);
  const ARCHIVED_INSTALLER_DOWNLOADS = 6;
  const CACHE_KEY = 'folio-releases-v6';
  const CACHE_MS = 60 * 1000;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motion.matches;
  const motionListeners = new Set();
  motion.addEventListener('change', () => {
    reduced = motion.matches;
    if (reduced) document.querySelectorAll('.reveal').forEach(el => el.classList.add('seen'));
    motionListeners.forEach(update => update());
  });
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('motion-paused', document.hidden);
  });
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
  };
  document.documentElement.classList.add('js');

  // Theme: follows the system until the visitor picks one.
  const root = document.documentElement, saved = store.get('folio-theme');
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  document.getElementById('theme')?.addEventListener('click', () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    store.set('folio-theme', root.dataset.theme);
  });

  // Header shadow and the phone download bar.
  const header = document.getElementById('header'), bar = document.getElementById('mobile-bar'), hero = document.querySelector('.hero');
  const onScroll = () => {
    header?.classList.toggle('scrolled', scrollY > 8);
    bar?.classList.toggle('show', hero ? hero.getBoundingClientRect().bottom < 0 : scrollY > 600);
  };
  addEventListener('scroll', onScroll, {passive: true}); onScroll();

  // Reveal on scroll.
  const items = document.querySelectorAll('.reveal');
  if (reduced || !('IntersectionObserver' in window)) items.forEach(el => el.classList.add('seen'));
  else {
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), {rootMargin: '0px 0px -8% 0px', threshold: 0.12});
    items.forEach(el => io.observe(el));
  }

  // Editor tabs (WAI-ARIA tabs pattern) with a sliding indicator and cross-fading screenshots.
  const tabs = [...document.querySelectorAll('[role=tab]')], ink = document.querySelector('.tab-ink');
  const shots = document.querySelectorAll('[data-shot]');
  const moveInk = tab => { if (!ink || !tab) return; ink.style.width = tab.offsetWidth + 'px'; ink.style.transform = `translateX(${tab.offsetLeft}px)`; ink.style.top = tab.offsetTop + 'px'; };
  const select = (tab, focus) => {
    const copy = document.querySelector('.editor-copy'), oldHeight = copy?.getBoundingClientRect().height;
    tabs.forEach(t => {
      const on = t === tab, panel = document.getElementById(t.getAttribute('aria-controls'));
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      if (panel) { panel.hidden = !on; panel.classList.toggle('active', on); }
    });
    const id = tab.id.replace('tab-', '');
    shots.forEach(img => img.classList.toggle('active', img.dataset.shot === id));
    // The text column settles without jumping the surrounding layout.
    if (copy && !reduced && copy.animate && oldHeight) {
      copy.getAnimations().forEach(a => a.cancel());
      copy.animate([{height: oldHeight + 'px'}, {height: copy.scrollHeight + 'px'}], {duration: 350, easing: 'cubic-bezier(.2,.7,.2,1)'});
    }
    moveInk(tab); if (focus) tab.focus();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', e => {
      const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
      if (n === null) return; e.preventDefault(); select(tabs[(n + tabs.length) % tabs.length], true);
    });
  });
  const current = () => tabs.find(t => t.getAttribute('aria-selected') === 'true');
  addEventListener('resize', () => moveInk(current()));
  document.fonts?.ready.then(() => moveInk(current())); moveInk(current());

  // Keep native details semantics; hold it open only until the closing motion ends.
  const questions = [...document.querySelectorAll('.faq details')];
  const faqAnimations = new Map();
  const expand = (detail, open) => {
    const from = detail.getBoundingClientRect().height;
    faqAnimations.get(detail)?.cancel(); faqAnimations.delete(detail);
    delete detail.dataset.closing;
    if (reduced || !detail.animate) { detail.open = open; return; }
    detail.open = true;
    if (!open) detail.dataset.closing = '';
    const to = open ? detail.scrollHeight : detail.querySelector('summary').getBoundingClientRect().height + 1;
    const animation = detail.animate([{height: from + 'px'}, {height: to + 'px'}], {duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)'});
    faqAnimations.set(detail, animation);
    animation.onfinish = () => { detail.open = open; delete detail.dataset.closing; faqAnimations.delete(detail); };
  };
  questions.forEach(d => {
    d.querySelector('summary').addEventListener('click', e => {
      e.preventDefault();
      const open = !d.open || d.hasAttribute('data-closing');
      if (open) questions.filter(o => o !== d && o.open).forEach(o => expand(o, false));
      expand(d, open);
    });
  });
  motionListeners.add(() => {
    if (reduced) questions.forEach(d => {
      const closing = d.hasAttribute('data-closing');
      faqAnimations.get(d)?.cancel(); faqAnimations.delete(d);
      if (closing) d.open = false;
      delete d.dataset.closing;
    });
  });

  // Releases: version, date, installer link and download count from the public GitHub API.
  const fmt = n => n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'k' : n.toLocaleString('en-US');
  const countUp = (el, n) => {
    if (reduced) { el.textContent = fmt(n); return; }
    const start = performance.now(), dur = 1200;
    const step = t => { if (reduced) { el.textContent = fmt(n); return; } const p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(n * e)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const apply = data => {
    if (!data) return;
    if (data.version) {
      document.querySelectorAll('[data-version]').forEach(el => el.textContent = 'Version ' + data.version);
      document.querySelectorAll('[data-version-plain]').forEach(el => el.textContent = data.version);
    }
    if (data.date) document.querySelectorAll('[data-date]').forEach(el => el.textContent = new Date(data.date).toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric'}));
    if (data.installer) document.querySelectorAll('[data-download]').forEach(a => a.href = data.installer);
    if (Number.isSafeInteger(data.downloads) && data.downloads >= 0) {
      document.querySelectorAll('[data-count-wrap],[data-count-row]').forEach(el => el.hidden = false);
      document.querySelectorAll('[data-count]').forEach(el => { el.textContent = data.downloads.toLocaleString('en-US'); });
    }
  };
  const load = async () => {
    const releases = [];
    for (let page = 1; page <= 10; page++) {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`, {headers: {Accept: 'application/vnd.github+json'}});
      if (!r.ok) throw Error('GitHub ' + r.status);
      const batch = await r.json(); releases.push(...batch);
      if (batch.length < 100) break;
    }
    const published = releases.filter(r => !r.draft && !r.prerelease && !ARCHIVED_RELEASES.has(r.id));
    const latest = published.find(r => r.assets.some(a => PRIMARY.test(a.name)));
    const installer = latest?.assets.find(a => PRIMARY.test(a.name)) || latest?.assets.find(a => INSTALLER.test(a.name));
    const downloads = published.reduce((sum, r) => sum + r.assets.filter(a => INSTALLER.test(a.name)).reduce((s, a) => s + a.download_count, 0), ARCHIVED_INSTALLER_DOWNLOADS);
    return {version: latest?.tag_name?.replace(/^v/, '') || null, date: latest?.published_at || null, installer: installer?.browser_download_url || null, downloads, at: Date.now()};
  };
  let lastRefresh = Number(store.get(CACHE_KEY)?.at) || 0;
  let refreshPending = false;
  const refreshDownloads = () => {
    if (document.hidden || refreshPending || Date.now() - lastRefresh < CACHE_MS) return;
    refreshPending = true;
    lastRefresh = Date.now();
    load().then(data => { store.set(CACHE_KEY, data); apply(data); })
      .catch(() => {}).finally(() => { refreshPending = false; });
  };
  apply(store.get(CACHE_KEY));
  refreshDownloads();
  setInterval(refreshDownloads, CACHE_MS);
  window.addEventListener('focus', refreshDownloads);
  document.addEventListener('visibilitychange', refreshDownloads);

  // Scroll progress and hero depth, one rAF per frame.
  const bar2 = document.getElementById('progress'), heroVisual = document.getElementById('hero-visual');
  const heroWin = heroVisual?.querySelector('.window'), floats = heroVisual ? [...heroVisual.querySelectorAll('.float-card')] : [];
  let ticking = false;
  const frame = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar2) bar2.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    if (!reduced && heroWin && innerWidth > 760) {
      const k = Math.min(1, scrollY / 700);
      heroWin.style.transform = `perspective(1400px) translateY(${-k * 40}px) rotateX(${k * 9}deg) scale(${1 - k * 0.05})`;
      floats.forEach((f, i) => f.style.translate = `0 ${-Math.min(scrollY, 700) * (i ? 0.09 : 0.06)}px`);
    } else if (heroWin) {
      heroWin.style.transform = '';
      floats.forEach(f => f.style.translate = '');
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, {passive: true});
  frame();
  addEventListener('resize', frame);
  motionListeners.add(frame);

  // Count-ups for the template numbers.
  const counters = document.querySelectorAll('[data-countup]');
  if (!reduced && 'IntersectionObserver' in window) {
    const cio = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; cio.unobserve(e.target); const n = +e.target.dataset.countup; countUp(e.target, n); }), {threshold: 0.6});
    counters.forEach(el => { el.textContent = '0'; cio.observe(el); });
  }

  // Product film: plays muted while on screen, pauses when scrolled away.
  const video = document.getElementById('film-video'), play = document.getElementById('film-play'), frameBox = video?.closest('.film-frame');
  if (video) {
    const source = video.querySelector('source');
    const load = () => { if (!source.src) { source.src = innerWidth < 900 ? source.dataset.srcSmall : source.dataset.srcLarge; video.load(); } };
    let userPaused = false, userStarted = false, inView = false;
    const start = () => { load(); video.play().then(() => frameBox.classList.add('playing')).catch(() => {}); };
    play?.addEventListener('click', () => { userStarted = true; userPaused = false; video.controls = true; start(); });
    video.addEventListener('pause', () => { if (video.controls && !document.hidden && video.dataset.auto !== '1') userPaused = true; video.dataset.auto = ''; });
    video.addEventListener('play', () => frameBox.classList.add('playing'));
    const syncVideo = () => {
      if (inView && !document.hidden && !reduced && !userPaused) start();
      else if (!video.paused && (!inView || document.hidden || (reduced && !userStarted))) { video.dataset.auto = '1'; video.pause(); }
    };
    document.addEventListener('visibilitychange', syncVideo);
    motionListeners.add(() => { if (reduced && !video.paused) { video.dataset.auto = '1'; video.pause(); } else syncVideo(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => es.forEach(e => {
        inView = e.isIntersecting && e.intersectionRatio >= 0.5;
        syncVideo();
      }), {threshold: [0, 0.5]}).observe(video);
    }
  }

  // Editors: step through the tabs while the section is on screen, until the visitor takes over.
  const stage = document.querySelector('.editor-stage');
  if (stage && tabs.length && 'IntersectionObserver' in window) {
    let timer = null, taken = false, visible = false, hovered = false;
    const syncTabs = () => {
      clearInterval(timer);
      if (visible && !taken && !reduced && !document.hidden && !hovered && !stage.contains(document.activeElement) && !document.querySelector('[role=tablist]')?.contains(document.activeElement)) {
        timer = setInterval(() => { const i = tabs.indexOf(current()); select(tabs[(i + 1) % tabs.length]); }, 6000);
      }
    };
    const stop = () => { taken = true; syncTabs(); };
    tabs.forEach(t => { t.addEventListener('click', stop); t.addEventListener('keydown', stop); });
    [stage, document.querySelector('[role=tablist]')].filter(Boolean).forEach(el => {
      el.addEventListener('pointerenter', () => { hovered = true; syncTabs(); });
      el.addEventListener('pointerleave', () => { hovered = false; syncTabs(); });
      el.addEventListener('focusin', syncTabs);
      el.addEventListener('focusout', () => requestAnimationFrame(syncTabs));
    });
    document.addEventListener('visibilitychange', syncTabs);
    motionListeners.add(syncTabs);
    new IntersectionObserver(es => es.forEach(e => {
      visible = e.isIntersecting && e.intersectionRatio >= 0.45;
      syncTabs();
    }), {threshold: 0.45}).observe(stage);
  }

  const year = document.getElementById('year'); if (year) year.textContent = new Date().getFullYear();
})();
