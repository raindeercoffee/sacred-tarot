const assert = require('node:assert/strict');
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'analytics.js'), 'utf8');
const measurementSetting = /^([ \t]*const GA4_PUBLIC_MEASUREMENT_ID[ \t]*=[ \t]*)(['"])(?:G-[A-Z0-9]+)?\2;[ \t]*$/gm;
const fakeId = 'G-FAKELOCALTEST';
const origin = 'https://raindeercoffee.com';
const home = origin + '/sacred-tarot/';
const moonlight = home + 'moonlight/';

function fakeBrowser(href = home, referrer = '', { stub = true } = {}) {
  const calls = [];
  const scripts = [];
  const listeners = [];
  const window = { location: new URL(href) };
  if (stub) window.gtag = (...args) => calls.push(args);
  const document = {
    referrer,
    title: 'private DOM title',
    createElement(name) {
      assert.equal(name, 'script');
      return {};
    },
    head: { append: script => scripts.push(script) },
    addEventListener(type, listener) {
      assert.equal(type, 'click');
      listeners.push(listener);
    },
  };
  const context = createContext({ window, document, URL });

  return {
    window,
    calls,
    scripts,
    load(id = '') {
      assert.equal([...source.matchAll(measurementSetting)].length, 1, 'expected exactly one public measurement setting');
      const code = source.replace(measurementSetting, (_, declaration) => declaration + JSON.stringify(id) + ';');
      runInContext(code, context);
    },
    navigate(url) {
      window.location = new URL(url, window.location);
    },
    click(uri, eventFields = {}) {
      const anchor = uri == null ? null : new URL(uri, window.location);
      if (anchor) anchor.hasAttribute = () => false;
      for (const listener of listeners) {
        listener({
          isTrusted: true,
          button: 0,
          defaultPrevented: false,
          target: { closest: selector => selector === 'a[href]' ? anchor : null },
          ...eventFields,
        });
      }
    },
    events() {
      return calls.filter(([command]) => command === 'event')
        .map(([, name, fields]) => ({ name, ...fields }));
    },
  };
}

// 月光寶盒裡真的有的文章：直接看資料夾，新增文章時這裡不用改。
const articlesDir = join(__dirname, '..', 'moonlight');
const ARTICLE_SLUGS = readdirSync(articlesDir)
  .filter((name) => existsSync(join(articlesDir, name, 'index.html')))
  .sort();

test('blank public ID never initializes the tag, even on canonical paths', () => {
  for (const location of [home, moonlight, 'http://localhost:8000/sacred-tarot/']) {
    const browser = fakeBrowser(location);
    browser.load();
    browser.window.sacredAnalytics?.pageView();
    browser.window.sacredAnalytics?.drawComplete('quote', 1);
    browser.click(moonlight);
    assert.equal(browser.window.sacredAnalytics, undefined);
    assert.equal(browser.window.dataLayer, undefined);
    assert.deepEqual(browser.calls, []);
    assert.deepEqual(browser.scripts, []);
  }
});

test('only the canonical HTTPS origin and the listed exact paths can initialize', () => {
  const allowed = [
    '', 'quote/', 'healing/', 'draw/', 'draw/tarot/', 'draw/iching/',
    'draw/chakra/', 'draw/cabin/', 'moonlight/',
    ...ARTICLE_SLUGS.map((slug) => 'moonlight/' + slug + '/'),
  ];
  for (const path of allowed) {
    const browser = fakeBrowser(home + path + '?utm_source=private#private');
    browser.load(fakeId);
    browser.window.sacredAnalytics.pageView();
    assert.deepEqual(browser.events().map(event => event.page_location), [home + path]);
  }
  for (const url of [
    'http://localhost:8000/sacred-tarot/',
    'file:///sacred-tarot/index.html',
    'http://raindeercoffee.com/sacred-tarot/',
    'https://raindeercoffee.com:9000/sacred-tarot/',
    'https://raindeercoffee.github.io/sacred-tarot/',
    origin + '/',
    origin + '/sacred-tarot',
    home + 'draw/tarot',
    home + 'draw/tarot/index.html',
    home + 'draw/unknown/',
    home + 'draw/tarot/extra/',
  ]) {
    const browser = fakeBrowser(url);
    browser.load(fakeId);
    assert.equal(browser.window.sacredAnalytics, undefined);
    assert.deepEqual(browser.calls, []);
    assert.deepEqual(browser.scripts, []);
  }
  const browser = fakeBrowser();
  browser.load('G-bad?secret=value');
  assert.deepEqual(browser.calls, []);
  assert.deepEqual(browser.scripts, []);
});

test('initializes once, disables automatic load page views and ads, and keeps landing URL fields clean', () => {
  const browser = fakeBrowser(home + '?utm_source=private#private', home + 'quote/?auth=private#private');
  browser.load(fakeId);
  browser.load(fakeId);
  assert.deepEqual(browser.scripts, [{
    async: true,
    referrerPolicy: 'no-referrer',
    src: 'https://www.googletagmanager.com/gtag/js?id=' + fakeId,
  }]);
  assert.deepEqual(browser.calls.map(([command]) => command), ['js', 'set', 'config', 'set', 'event']);
  assert.deepEqual(browser.events(), [
    { name: 'page_view', page_location: home, page_referrer: home + 'quote/', send_to: fakeId },
  ]);
  assert.deepEqual([...browser.calls[2].slice(0, 2), { ...browser.calls[2][2] }], [
    'config', fakeId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    },
  ]);
  assert.equal(browser.calls[1][1].page_location, home);
  assert.equal(browser.calls[1][1].page_referrer, home + 'quote/');
  assert.doesNotMatch(JSON.stringify(browser.calls), /private|utm_source|auth=/);
});

test('only explicit SPA navigation counts, skips repeated paths, and counts route revisits', () => {
  const browser = fakeBrowser(home + '?utm_source=private#private', 'https://other.example/private?a=private#private');
  browser.load(fakeId);
  const { pageView } = browser.window.sacredAnalytics;
  const tarot = home + 'draw/tarot/';
  pageView({ page_location: 'https://other.example/private' });
  pageView();
  browser.navigate(tarot + '#private');
  assert.equal(browser.events().length, 1);
  pageView();
  browser.navigate('?private=1#private');
  pageView();
  browser.navigate(home);
  pageView();
  assert.deepEqual(browser.events(), [
    { name: 'page_view', page_location: home, page_referrer: '', send_to: fakeId },
    { name: 'page_view', page_location: tarot, page_referrer: home, send_to: fakeId },
    { name: 'page_view', page_location: home, page_referrer: tarot, send_to: fakeId },
  ]);
  assert.doesNotMatch(JSON.stringify(browser.calls), /private|other\.example/);
});

test('only allowlisted Google Search origins are retained without search data', () => {
  const cases = [
    ['https://www.google.com/search?q=private#private', 'https://www.google.com/'],
    ['https://www.google.com.tw/url?private=1#private', 'https://www.google.com.tw/'],
    ['https://other.example/search?q=private', ''],
    ['https://www.google.com.other.example/search?q=private', ''],
    ['https://www.google.com@other.example/search?q=private', ''],
    ['https://mail.google.com/search?q=private', ''],
    ['http://www.google.com/search?q=private', ''],
    ['blob:https://www.google.com/private', ''],
  ];
  for (const [referrer, expected] of cases) {
    const browser = fakeBrowser(home, referrer);
    browser.load(fakeId);
    browser.window.sacredAnalytics.pageView();
    assert.equal(browser.calls[1][1].page_referrer, expected);
    assert.equal(browser.events()[0].page_referrer, expected);
    assert.doesNotMatch(JSON.stringify(browser.calls), /private|other\.example/);
  }
});

test('draw events contain only allowed kinds, bounded integer counts, and clean page fields', () => {
  const browser = fakeBrowser(home + 'healing/?private=1#private');
  browser.load(fakeId);
  const { drawComplete } = browser.window.sacredAnalytics;
  const draws = [['quote', 1], ['healing', 1], ['tarot', 3], ['iching', 3], ['chakra', 7], ['cabin', 12]];
  for (const [kind, count] of draws) drawComplete(kind, count, { cardText: 'private card' });
  for (const [kind, count] of [
    ['private card', 1], ['constructor', 1], [{ label: 'private card' }, 1],
    ['tarot', '3'], ['tarot', 0], ['tarot', -1], ['tarot', 1.5], ['tarot', 13],
    ['tarot', Infinity], ['tarot', NaN], ['tarot'],
  ]) drawComplete(kind, count);
  browser.navigate(home + 'draw/other/');
  drawComplete('tarot', 3);
  assert.deepEqual(browser.events().filter(event => event.name === 'draw_complete'), draws.map(([kind, count]) => ({
    name: 'draw_complete',
    page_location: home + 'healing/',
    page_referrer: '',
    draw_kind: kind,
    draw_count: count,
    send_to: fakeId,
  })));
});

test('delegated natural click counts the Moonlight entrance once and no other links', () => {
  const browser = fakeBrowser(home + '?private=1#private');
  browser.load(fakeId);
  browser.load(fakeId);
  browser.click('moonlight/?private=2#private');
  browser.click('https://other.example/sacred-tarot/moonlight/');
  browser.click('https://ig.me/m/sun_priestess_riva');
  browser.click('draw/');
  browser.click(null);
  browser.click(moonlight, { isTrusted: false });
  browser.click(moonlight, { defaultPrevented: true });
  browser.click(moonlight, { button: 2 });
  browser.navigate(home + 'unknown/');
  browser.click(moonlight);
  assert.deepEqual(browser.events().filter(event => event.name !== 'page_view'), [{
    name: 'moonlight_click', page_location: home, page_referrer: '', send_to: fakeId,
  }]);
});

test('the standalone Moonlight document counts its initial page once without an app call', () => {
  const browser = fakeBrowser(moonlight + '?utm_source=private#private', home + '?private=1#private');
  browser.load(fakeId);
  browser.load(fakeId);
  browser.window.sacredAnalytics.pageView();
  browser.click('https://podcasts.apple.com/private');
  browser.click('https://ig.me/m/private');
  assert.deepEqual(browser.events(), [{
    name: 'page_view', page_location: moonlight, page_referrer: home, send_to: fakeId,
  }]);
});

test('the standalone articles count their initial page once and links back into the box are not new Moonlight clicks', () => {
  for (const slug of ARTICLE_SLUGS) {
    const article = moonlight + slug + '/';
    const browser = fakeBrowser(article + '?utm_source=private#private', moonlight);
    browser.load(fakeId);
    browser.load(fakeId);
    browser.window.sacredAnalytics.pageView();
    browser.click(moonlight);
    browser.click(home + 'draw/tarot/');
    assert.deepEqual(browser.events(), [
      { name: 'page_view', page_location: article, page_referrer: moonlight, send_to: fakeId },
    ]);
  }
  for (const bad of ['moonlight/thoth-tarot-beginner', 'moonlight/unknown/', 'moonlight/thoth-tarot-beginner/extra/']) {
    const browser = fakeBrowser(home + bad);
    browser.load(fakeId);
    assert.equal(browser.window.sacredAnalytics, undefined);
  }
});

test('the landing page view is queued at load, before the external tag, and the app call is not a second one', () => {
  for (const path of ['', 'draw/', 'draw/tarot/', 'moonlight/']) {
    const browser = fakeBrowser(home + path, '', { stub: false });
    browser.load(fakeId);
    assert.deepEqual(Array.from(browser.window.dataLayer, args => args[0]), ['js', 'set', 'config', 'set', 'event']);
    browser.window.sacredAnalytics.pageView();
    const pageViews = Array.from(browser.window.dataLayer).filter(args => args[0] === 'event' && args[1] === 'page_view');
    assert.equal(pageViews.length, 1);
    assert.equal(pageViews[0][2].page_location, home + path);
  }
});

test('the production queue accepts events before the external tag is ready', () => {
  const browser = fakeBrowser(home, '', { stub: false });
  browser.load(fakeId);
  browser.window.sacredAnalytics.pageView();
  assert.deepEqual(Array.from(browser.window.dataLayer, args => args[0]), [
    'js', 'set', 'config', 'set', 'event',
  ]);
  assert.equal(browser.window.dataLayer[4][1], 'page_view');
  assert.equal(browser.scripts.length, 1);
});

test('the article list matches the route builder and every article page exists', () => {
  const pick = (text, start) => {
    assert.ok(text.includes(start), start);
    const block = text.slice(text.indexOf(start) + start.length);
    return [...block.slice(0, block.search(/[\])]/)).matchAll(/['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]);
  };
  const builder = readFileSync(join(__dirname, 'build_routes.py'), 'utf8');
  const counted = pick(source, 'const articleSlugs = [');
  const built = pick(builder, 'ARTICLE_SLUGS = (');
  assert.ok(ARTICLE_SLUGS.length > 0);
  assert.deepEqual(counted, built);              // 數訪客的清單和做網址的清單，內容和順序都要一樣
  assert.deepEqual([...built].sort(), ARTICLE_SLUGS);  // 也要跟真的有的文章一樣
  for (const slug of ARTICLE_SLUGS) {
    const page = readFileSync(join(__dirname, '..', 'moonlight', slug, 'index.html'), 'utf8');
    assert.match(page, new RegExp(`<link rel="canonical" href="${moonlight}${slug}/">`));
    assert.match(page, /<script defer src="\.\.\/\.\.\/analytics\.js"><\/script>/);
  }
});
