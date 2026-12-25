(() => {
  'use strict';

  // Public GA4 web stream ID (property 567561554, stream 16490761903). Enhanced Measurement is off.
  const GA4_PUBLIC_MEASUREMENT_ID = 'G-KTE50YPT4T';
  if (!/^G-[A-Z0-9]+$/.test(GA4_PUBLIC_MEASUREMENT_ID) || window.sacredAnalytics) return;

  const origin = 'https://raindeercoffee.com';
  const googleReferrerOrigins = new Set(['https://www.google.com', 'https://www.google.com.tw']);
  const base = '/sacred-tarot';
  const moonlightPath = base + '/moonlight/';
  // Hand-written documents without the app: they count their own first page view.
  const articleSlugs = [
    'thoth-tarot-beginner',
    'online-tarot-reading-guide',
    'how-to-ask-tarot-questions',
    'three-card-tarot-spread',
    'thoth-major-arcana',
    'thoth-minor-arcana',
    'thoth-vs-rider-waite',
    'scary-tarot-cards',
    'ai-tarot-reading',
    'i-ching-beginner',
    'how-to-ask-i-ching',
    'how-to-read-64-hexagrams',
    'plum-blossom-numerology',
    'bach-flower-remedies-beginner',
    'bach-flowers-and-emotions',
    'yuan-chen-palace-beginner',
    'seven-chakras-beginner',
    'chakra-card-reading',
    'oracle-cards-vs-tarot',
    'new-year-tarot-2027',
    'christmas-gift-tarot-2026',
    'year-end-cabin-flower-2026',
    'challenge-tarot-iching-2027',
    'goodbye-2026-tarot',
  ];
  const standalonePaths = new Set([moonlightPath, ...articleSlugs.map((slug) => moonlightPath + slug + '/')]);
  const paths = new Set([
    base + '/',
    base + '/quote/',
    base + '/healing/',
    base + '/draw/',
    base + '/draw/tarot/',
    base + '/draw/iching/',
    base + '/draw/chakra/',
    base + '/draw/cabin/',
    ...standalonePaths,
  ]);
  const drawKinds = new Set(['quote', 'healing', 'tarot', 'iching', 'chakra', 'cabin']);
  const maxDrawCount = 12; // The cabin has the largest set of selectable results.

  function currentPath() {
    const { origin: currentOrigin, pathname } = window.location;
    return currentOrigin === origin && paths.has(pathname) ? pathname : '';
  }

  const landingPath = currentPath();
  if (!landingPath) return;

  function landingReferrer() {
    if (!document.referrer) return '';
    try {
      const { protocol, origin: referrerOrigin, pathname } = new URL(document.referrer);
      if (protocol !== 'https:') return '';
      if (googleReferrerOrigins.has(referrerOrigin)) return referrerOrigin + '/';
      return referrerOrigin === origin && paths.has(pathname) ? origin + pathname : '';
    } catch {
      return '';
    }
  }

  let previousPath = '';
  let pageReferrer = landingReferrer();

  function pageFields(path) {
    return { page_location: origin + path, page_referrer: pageReferrer };
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () {
    window.dataLayer.push(arguments);
  };
  const gtag = window.gtag;
  gtag('js', new Date());
  gtag('set', { ...pageFields(landingPath), page_title: '神聖抽牌' });
  gtag('config', GA4_PUBLIC_MEASUREMENT_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  function sendEvent(name, path, fields = {}) {
    gtag('event', name, {
      ...pageFields(path),
      ...fields,
      send_to: GA4_PUBLIC_MEASUREMENT_ID,
    });
  }

  function pageView() {
    const path = currentPath();
    if (!path) {
      previousPath = '';
      pageReferrer = '';
      return;
    }
    if (path === previousPath) return;
    if (previousPath) pageReferrer = origin + previousPath;
    previousPath = path;
    gtag('set', pageFields(path));
    sendEvent('page_view', path);
  }

  function drawComplete(kind, count) {
    const path = currentPath();
    if (!path || !drawKinds.has(kind) || !Number.isInteger(count) || count < 1 || count > maxDrawCount) return;
    sendEvent('draw_complete', path, { draw_kind: kind, draw_count: count });
  }

  function onMoonlightClick(event) {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return;
    const path = currentPath();
    if (!path || standalonePaths.has(path)) return; // Already inside the Moonlight box.
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor || anchor.hasAttribute('download')) return;
    if (anchor.origin === origin && anchor.pathname === moonlightPath) {
      sendEvent('moonlight_click', path);
    }
  }

  window.sacredAnalytics = Object.freeze({ pageView, drawComplete });
  document.addEventListener('click', onMoonlightClick);

  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_PUBLIC_MEASUREMENT_ID;
  document.head.append(script);

  // Queue the landing page view before the Google tag loads. If it waits for the app, the tag
  // sends its own automatic landing page view first and the landing is counted twice.
  // The app's later call for the same path is skipped; later SPA routes still count.
  pageView();
})();
