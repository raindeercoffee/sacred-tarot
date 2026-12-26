// 小考：抽出來的牌有沒有好好顯示？手機、平板、電腦都要排整齊，蘋果和 Windows 要長一樣。
// 每一題都會把量到的版面存進 layout/，截圖存進 shots/，最後由 compare-layout.mjs 把兩台電腦的結果對照。
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
mkdirSync(HERE + 'layout', { recursive: true });
mkdirSync(HERE + 'shots', { recursive: true });

test.beforeEach(async ({ page }) => {
  // 固定亂數：兩台電腦抽到一模一樣的牌，才能對照
  await page.addInitScript(() => {
    let a = 20261222;
    Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  // 只連小考網站、字型和畫面引擎（unpkg），不送任何統計資料出去
  const ALLOW = new Set(['127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com']);
  await page.route('**/*', route => ALLOW.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
});

async function open(page, path) {
  // 開網頁之前就先等牌的資料；開完才等會錯過它，每次白等 15 秒（月光寶盒沒有牌，不用等）
  const data = path.startsWith('moonlight/') ? null : page.waitForResponse(r => r.url().includes('tarot-data.js'), { timeout: 15_000 }).catch(() => {});
  await page.goto(path, { waitUntil: 'load' });
  await data;
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}
const clickText = (page, text) => page.locator('button', { hasText: text }).first().click();

// 等牌圖都載入、翻牌動畫跑完
async function settle(page, selector, count) {
  await expect(page.locator(selector)).toHaveCount(count, { timeout: 15_000 });
  await page.waitForFunction(sel => [...document.querySelectorAll(sel)].every(i => i.complete && i.naturalWidth > 0), selector);
  await page.waitForTimeout(2600);
}

// 量版面：每張牌的位置、大小、一排幾張、有沒有超出螢幕
async function measure(page, cardSelector) {
  return page.evaluate(sel => {
    const r = el => { const b = el.getBoundingClientRect(); return { x: +b.left.toFixed(1), y: +(b.top + scrollY).toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
    const cards = [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().width > 0).map(r);
    const rows = [];
    for (const c of [...cards].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.find(rw => Math.abs(rw.y - c.y) < 3);
      row ? row.items.push(c) : rows.push({ y: c.y, items: [c] });
    }
    return {
      viewport: innerWidth,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      columns: rows.map(rw => rw.items.length),
      cards: cards.map(({ x, w, h }) => ({ x, w, h })),
      offscreen: cards.filter(c => c.x < -1 || c.x + c.w > innerWidth + 1).length,
    };
  }, cardSelector);
}

function save(testInfo, name, data) {
  const file = `${testInfo.project.name}__${name}`;
  writeFileSync(`${HERE}layout/${file}.json`, JSON.stringify({ test: name, project: testInfo.project.name, ...data }, null, 1));
  return file;
}

const expectTidy = m => {
  expect(m.overflow, '畫面左右不能被撐開').toBe(0);
  expect(m.offscreen, '每張牌都要在螢幕裡').toBe(0);
  const widths = new Set(m.cards.map(c => Math.round(c.w)));
  expect(widths.size, '同一次抽出的牌要一樣寬').toBe(1);
};

test('易經：起卦後出現本卦、互卦、變卦三張牌', async ({ page }, testInfo) => {
  await open(page, 'draw/iching/');
  await clickText(page, '占卜');
  await settle(page, '.iching-card img', 3);
  const m = await measure(page, '.iching-card img');
  expectTidy(m);
  const phone = testInfo.project.name.endsWith('phone');
  expect(m.columns, '手機由上往下一張一張排，平板和電腦排在同一排').toEqual(phone ? [1, 1, 1] : [3]);
  for (const c of m.cards) expect(c.w, '卦牌要夠大張').toBeGreaterThan(phone ? 280 : 200);
  await expect(page.getByText('第一組'), '三組數字只在下面的文字框出現一次').toHaveCount(1);
  for (const c of m.cards) expect(Math.abs(c.h / c.w - 1.5), '卦牌是 2:3 的直式牌').toBeLessThan(0.02);
  const alts = await page.locator('.iching-card img').evaluateAll(els => els.map(e => e.alt));
  const text = await page.locator('pre').first().innerText();
  ['本卦', '互卦', '變卦'].forEach((role, i) => expect(text).toContain(`${role}：${alts[i].split(' ')[1]}`));
  await page.locator('.iching-cards').screenshot({ path: `${HERE}shots/${save(testInfo, 'iching', { ...m, text })}.png` });
});

test('易經：瀏覽器拿到舊版資料也照樣能占卜', async ({ page }) => {
  // 模擬客人瀏覽器還記著舊的 tarot-data.js（沒有起卦功能）
  await page.route(/tarot-data\.js/, async route => {
    const res = await route.fetch();
    const body = (await res.text()).replace('export function castMeihua', 'function castMeihua');
    await route.fulfill({ response: res, body });
  });
  await open(page, 'draw/iching/');
  await clickText(page, '占卜');
  const text = await page.locator('pre').first().innerText();
  expect(text).toMatch(/第一組：\d{3}\n第二組：\d{3}\n第三組：\d{3}/);
  await expect(page.locator('.iching-card')).toHaveCount(0);
});

test('易經：梅花易數起卦算得對、64 張卦牌都在', async ({ page }) => {
  await open(page, 'draw/iching/');
  const r = await page.evaluate(async () => {
    const m = await import('./tarot-data.js');
    const pick = x => [x.ben.zh, x.hu.zh, x.bian.zh, x.moving];
    const missing = [];
    for (const h of m.HEXAGRAMS) if (!(await fetch(h.card)).ok) missing.push(h.card);
    for (const c of m.DECK.filter(c => c.card)) if (!(await fetch(c.card)).ok) missing.push(c.card);
    return { a: pick(m.castMeihua(327, 485, 532)), b: pick(m.castMeihua(1, 1, 1)), c: pick(m.castMeihua(6, 4, 3)),
             count: m.HEXAGRAMS.length, tarotArt: m.DECK.filter(c => c.card).length, fool: m.DECK[0].zh + ' ' + m.DECK[0].card.split('?')[0],
             minor: ['Ace of Wands', '10 of Cups', 'Knight of Swords', 'Princess of Disks'].map(en => m.DECK.find(c => c.en === en).card.split('/').pop().split('?')[0]),
             unique: new Set(m.DECK.map(c => c.card)).size, missing };
  });
  expect(r.a).toEqual(['山風蠱', '雷澤歸妹', '火風鼎', 4]);
  expect(r.b).toEqual(['乾為天', '乾為天', '天風姤', 1]);
  expect(r.c).toEqual(['水雷屯', '山地剝', '水火既濟', 3]);
  expect(r.count).toBe(64);
  expect(r.tarotArt, '78 張牌全部有牌圖').toBe(78);
  expect(r.unique, '每張牌的圖都不一樣').toBe(78);
  expect(r.minor, '小牌要對到自己的圖').toEqual(['wands-01.webp', 'cups-10.webp', 'swords-11.webp', 'disks-14.webp']);
  expect(r.fool).toBe('愚者 icons/tarot-cards/00.webp');
  expect(r.missing, '找不到的牌圖').toEqual([]);
});

test('塔羅：畫好的大牌整張顯示', async ({ page }, testInfo) => {
  await open(page, 'draw/tarot/');
  await clickText(page, '3 張');
  const art = page.locator('img[src*="tarot-cards"]');
  for (let i = 0; i < 40 && !(await art.count()); i++) await clickText(page, '抽取塔羅牌');
  await expect(art.first()).toBeVisible();
  await page.waitForTimeout(2600);
  const fill = await art.first().evaluate(img => {
    // 牌圖故意放大一點點，讓金框貼齊牌的邊緣：要蓋滿牌面，但不能大到切掉內容
    const a = img.getBoundingClientRect(), face = img.parentElement;
    return { w: a.width / face.clientWidth, h: a.height / face.clientHeight, loaded: img.naturalWidth };
  });
  expect(fill.loaded).toBe(600);
  for (const k of ['w', 'h']) {
    expect(fill[k], '牌圖要蓋滿整個牌面').toBeGreaterThanOrEqual(0.995);
    expect(fill[k], '牌圖不能放太大、切到內容').toBeLessThan(1.03);
  }
  const m = await measure(page, '.draw-card');
  expectTidy(m);
  const text = await page.locator('pre').first().innerText();
  await page.screenshot({ path: `${HERE}shots/${save(testInfo, 'tarot', { ...m, text })}.png`, fullPage: true });
});

for (const [mode, name] of [['探索內心', 'cabin-flower'], ['分析狀況', 'cabin-thoth']]) {
  test(`小木屋（${mode}）：12 張牌排整齊`, async ({ page }, testInfo) => {
    await open(page, 'draw/cabin/');
    await clickText(page, mode);
    // 選完探索內心／分析狀況就直接抽：不能再有「全選」或選空間的格子
    await expect(page.locator('button', { hasText: '全選' })).toHaveCount(0);
    await clickText(page, '抽取能量牌');
    const cardSel = '.ycg-results-grid .draw-card';
    await expect(page.locator(cardSel)).toHaveCount(12, { timeout: 15_000 });
    if (mode === '探索內心') await settle(page, '.ycg-results-grid img[src*="flower-cards"]', 12);
    else await page.waitForTimeout(3200);
    const m = await measure(page, cardSel);
    expectTidy(m);
    // 翻完牌：每張都要看到正面，背面要藏起來（不能露出反過來的背面）
    const faces = await page.locator(cardSel).evaluateAll(cs => cs.map(c => {
      const [face, back] = c.firstElementChild.children;
      return getComputedStyle(face).opacity + '/' + getComputedStyle(back).opacity;
    }));
    expect(faces.every(f => f === '1/0'), '翻完牌只看得到正面').toBe(true);
    const perRow = m.columns[0];
    expect(m.columns.every(n => n === perRow), '每一排張數一樣（排得整齊，沒有高低不齊）').toBe(true);
    expect(perRow).toBe(testInfo.project.name.endsWith('phone') ? 2 : 4);
    const headLines = await page.locator('.ycg-results-grid h3').evaluateAll(hs => hs.map(h => {
      const r = document.createRange(); r.selectNodeContents(h);
      return new Set([...r.getClientRects()].filter(b => b.width > 0).map(b => Math.round(b.top))).size;
    }));
    expect(Math.max(...headLines), '空間名稱只佔一行').toBeLessThanOrEqual(1);
    const text = await page.locator('.ycg-results-grid').innerText();
    await page.locator('.ycg-results-grid').screenshot({ path: `${HERE}shots/${save(testInfo, name, { ...m, text: text.replace(/\s+/g, ' ') })}.png` });
  });
}

test('脈輪（探索內心）：7 張花精牌整張顯示', async ({ page }, testInfo) => {
  await open(page, 'draw/chakra/');
  await clickText(page, '探索內心');
  // 選完就直接抽：不能再有「全選」或選脈輪的格子
  await expect(page.locator('button', { hasText: '全選' })).toHaveCount(0);
  await expect(page.getByText('Muladhara')).toHaveCount(0);
  await clickText(page, '抽取脈輪能量牌');
  await settle(page, '.chakra-cards img[src*="flower-cards"]', 7);
  const m = await measure(page, '.chakra-cards .draw-card');
  expectTidy(m);
  expect(m.columns, '最後一排置中').toEqual(testInfo.project.name.endsWith('phone') ? [2, 2, 2, 1] : [4, 3]);
  const names = await page.locator('.chakra-cards img').evaluateAll(els => els.map(e => e.alt));
  const text = await page.locator('pre').first().innerText();
  for (const n of names) expect(text, '牌面和下面的文字要一樣').toContain(`：${n}`);
  await page.locator('.chakra-cards').screenshot({ path: `${HERE}shots/${save(testInfo, 'chakra-flower', { ...m, text })}.png` });
});

test('脈輪（分析狀況）：7 張塔羅牌整張顯示，下面有中文牌名', async ({ page }, testInfo) => {
  await open(page, 'draw/chakra/');
  await clickText(page, '分析狀況');
  await clickText(page, '抽取脈輪能量牌');
  await settle(page, '.chakra-cards img[src*="tarot-cards"]', 7);
  const m = await measure(page, '.chakra-cards .draw-card');
  expectTidy(m);
  expect(m.columns, '最後一排置中').toEqual(testInfo.project.name.endsWith('phone') ? [2, 2, 2, 1] : [4, 3]);
  const names = await page.locator('.chakra-cards img').evaluateAll(els => els.map(e => e.alt));
  for (const [i, n] of names.entries()) await expect(page.locator('.chakra-card').nth(i)).toContainText(n);
  await page.locator('.chakra-cards').screenshot({ path: `${HERE}shots/${save(testInfo, 'chakra-thoth', m)}.png` });
});

test('塔羅：抽一張放到最大；牌陣位置在牌上面、中文牌名在牌下面', async ({ page }, testInfo) => {
  const phone = testInfo.project.name.endsWith('phone');
  await open(page, 'draw/tarot/');
  await clickText(page, '抽取塔羅牌');
  await settle(page, '.tarot-card img', 1);
  expect((await measure(page, '.tarot-card .draw-card')).cards[0].w, '一張牌要夠大').toBeGreaterThan(300);
  await clickText(page, '3 張');
  await clickText(page, '抽取塔羅牌');
  await settle(page, '.tarot-card img', 3);
  const m = await measure(page, '.tarot-card .draw-card');
  expectTidy(m);
  expect(m.columns, '手機由上往下排，平板和電腦一排').toEqual(phone ? [1, 1, 1] : [3]);
  const order = await page.locator('.tarot-card').evaluateAll(cs => cs.map(c => {
    const card = c.querySelector('.draw-card').getBoundingClientRect(), kids = [...c.querySelectorAll('div')];
    const at = t => kids.filter(e => !e.closest('.draw-card') && e.textContent.trim() === t).at(-1)?.getBoundingClientRect();
    const zh = c.querySelector('img').alt;
    const pos = ['過去', '現在', '未來'].map(at).find(Boolean);
    return { above: pos?.bottom <= card.top, below: at(zh)?.top >= card.bottom };
  }));
  expect(order).toEqual(Array(3).fill({ above: true, below: true }));
});

for (const [name, path, clicks] of [
  ['塔羅', 'draw/tarot/', ['抽取塔羅牌']],
  ['易經', 'draw/iching/', ['占卜']],
  ['脈輪', 'draw/chakra/', ['探索內心', '抽取脈輪能量牌']],
  ['小木屋', 'draw/cabin/', ['探索內心', '抽取能量牌']],
]) {
  test(`${name}：抽完牌，第一眼就看到整張牌，文字細節在牌下面`, async ({ page }) => {
    await open(page, path);
    for (const c of clicks) await clickText(page, c);
    const first = page.locator('.draw-card, .iching-card img').first();
    await expect(first).toBeVisible();
    await page.waitForTimeout(2600);
    const r = await first.evaluate(e => {
      const b = e.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, text: document.querySelector('pre').getBoundingClientRect().top, screen: innerHeight };
    });
    expect(r.top, '牌的上緣要在螢幕裡').toBeGreaterThanOrEqual(0);
    expect(r.bottom, '整張牌要在螢幕裡').toBeLessThanOrEqual(r.screen);
    expect(r.text, '文字在牌下面').toBeGreaterThan(r.bottom);
  });
}

for (const [name, path, clicks, art, overlay] of [
  ['塔羅', 'draw/tarot/', ['抽取塔羅牌'], 'tarot-cards', true],
  ['易經', 'draw/iching/', ['占卜'], 'iching-cards', false],
  ['脈輪花精', 'draw/chakra/', ['探索內心', '抽取脈輪能量牌'], 'flower-cards', false],
  ['脈輪塔羅', 'draw/chakra/', ['分析狀況', '抽取脈輪能量牌'], 'tarot-cards', true],
  ['小木屋花精', 'draw/cabin/', ['探索內心', '抽取能量牌'], 'flower-cards', false],
  ['小木屋塔羅', 'draw/cabin/', ['分析狀況', '抽取能量牌'], 'tarot-cards', true],
]) {
  test(`${name}：牌的邊邊是同一條手繪金框`, async ({ page }) => {
    await open(page, path);
    for (const c of clicks) await clickText(page, c);
    const img = page.locator(`img[src*="${art}"]`).first();
    await expect(img).toBeVisible();
    const r = await img.evaluate(async i => {
      const face = i.parentElement, l = face.querySelector('.card-line');
      const shown = !!l && getComputedStyle(l).display === 'block';
      // 真的把金框畫出來看：上下左右四邊都要有金色
      const pic = new Image();
      pic.src = shown ? getComputedStyle(l).backgroundImage.slice(5, -2) : i.src;
      await pic.decode();
      const c = document.createElement('canvas'); c.width = 600; c.height = 900;
      const g = c.getContext('2d'); g.drawImage(pic, 0, 0, 600, 900);
      const gold = [[13, 450], [585, 450], [300, 14], [300, 884]].map(([x, y]) => {
        const [r, , b, a] = g.getImageData(x, y, 1, 1).data; return a > 150 && r - b > 45;
      });
      return { shown, gold, border: getComputedStyle(face).borderTopWidth, clip: getComputedStyle(face).overflow, ratio: face.clientHeight / face.clientWidth };
    });
    expect(r.border, '外面不能再多包一層框').toBe('0px');
    expect(r.clip, '黑邊要藏在外面').toBe('hidden');
    expect(Math.abs(r.ratio - 1.5), '牌面不能被切到').toBeLessThan(0.02);
    expect(r.shown, '只有塔羅牌圖要疊手繪金框').toBe(overlay);
    expect(r.gold, '左右上下四邊都要有金框').toEqual([true, true, true, true]);
  });
}

// ── 手繪金框：大框和大按鈕換金框，小按鈕維持細框（小麻糬 2026-12-26 逐一打勾決定的）──
for (const [name, path, clicks, gold, thin] of [
  ['首頁', '', [], ['本日小語', '療癒指引', '開始抽牌', '月光寶盒', 'Copy link'], ['關於本站', '怎麼抽', '有哪些牌', '適合誰', 'Q&A', '去走走']],
  ['本日小語', 'quote/', [], ['・ 本日小語 ・', 'Copy link'], ['重抽', '存成圖片']],
  ['小木屋', 'draw/cabin/', ['分析狀況', '抽取能量牌'], ['小木屋', '脈輪', '塔羅', '易經', '今天，你想要', '抽取能量牌', '小木屋能量總覽', 'Copy link'], ['探索內心', '分析狀況', '複製文字', '複製文字＋指令', '為 Riva 盛一杯', '重新抽牌']],
  ['塔羅', 'draw/tarot/', ['3 張', '抽取塔羅牌'], ['靜心', '抽牌數', '牌陣', '抽取塔羅牌', '塔羅牌總覽', 'Copy link'], ['1 張', '3 張', '時間', '隨機', '複製文字']],
  ['易經', 'draw/iching/', ['占卜'], ['靜心', 'Cast the Oracle', '本卦', 'Copy link'], ['複製文字']],
  ['脈輪', 'draw/chakra/', ['分析狀況', '抽取脈輪能量牌'], ['今天，你想要', '抽取脈輪能量牌', '脈輪能量總覽', 'Copy link'], ['探索內心', '分析狀況', '複製文字']],
]) {
  test(`${name}：大框和大按鈕是手繪金框，小按鈕維持細框`, async ({ page }) => {
    await open(page, path);
    for (const c of clicks) await clickText(page, c);
    await page.waitForTimeout(600);
    const r = await page.evaluate(async () => {
      const frames = [...document.querySelectorAll('.gold-frame')].filter(e => e.checkVisibility());
      const src = getComputedStyle(frames[0]).borderImageSource;
      const pic = new Image(); pic.src = src.slice(5, -2); await pic.decode();
      return {
        size: [pic.naturalWidth, pic.naturalHeight],
        gold: frames.map(e => e.innerText.trim()),
        broken: frames.filter(e => { const c = getComputedStyle(e); return c.borderImageSource !== src || c.borderTopStyle !== 'solid'; }).length,
        thin: [...document.querySelectorAll('button:not(.gold-frame), summary')].filter(e => e.checkVisibility() && getComputedStyle(e).borderImageSource === 'none').map(e => e.innerText.trim()),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(r.size, '金框圖要載得到').toEqual([578, 874]);
    expect(r.broken, '每個金框都要畫得出來').toBe(0);
    for (const g of gold) expect(r.gold.some(t => t.includes(g)), `${g} 要有金框`).toBe(true);
    for (const s of thin) expect(r.thin.some(t => t.includes(s)), `${s} 要維持細框`).toBe(true);
    expect(r.overflow, '畫面左右不能被撐開').toBeLessThanOrEqual(0);
  });
}

test('Copy link：按鈕縮短放中間，英文是斜體', async ({ page }) => {
  await open(page, '');
  const r = await page.locator('.share-copy').evaluate(async b => {
    await document.fonts.load("30px 'En Italic'", 'Copylink');
    const x = b.getBoundingClientRect(), t = b.querySelector('.share-copy-text'), y = t.getBoundingClientRect();
    return { w: x.width, h: x.height, off: Math.abs(x.left + x.width / 2 - document.documentElement.clientWidth / 2), font: document.fonts.check("30px 'En Italic'", 'Copylink') && getComputedStyle(t).fontFamily, inside: y.left > x.left && y.right < x.right, lines: t.getClientRects().length };
  });
  expect(r.w, '按鈕要短短的').toBeLessThanOrEqual(220);
  expect(r.h, '手指要按得到').toBeGreaterThanOrEqual(44);
  expect(r.off, '要在正中間').toBeLessThan(2);
  expect(r.font).toContain('En Italic');
  expect(r.inside && r.lines === 1, '字要在按鈕裡、排成一行').toBe(true);
});

// ── 全站的英文和數字都用同一款斜體（icons/latin-italic.css），中文不受影響 ──
for (const [name, path, clicks] of [
  ['首頁', '', []], ['塔羅', 'draw/tarot/', ['抽取塔羅牌']], ['盛一杯', 'draw/tarot/', ['抽取塔羅牌', '為 Riva 盛一杯']],
  ['小木屋', 'draw/cabin/', ['分析狀況', '抽取能量牌']], ['月光寶盒', 'moonlight/', []], ['寶盒文章', 'moonlight/goodbye-2026-tarot/', []],
]) {
  test(`英文和數字都是斜體：${name}`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    for (const c of clicks) { await clickText(page, c); await page.waitForTimeout(500); }
    const r = await page.evaluate(async () => {
      await document.fonts.load("20px 'En Italic'", 'A1'); await document.fonts.load("20px 'En Italic Mix'", 'A1');
      const miss = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let count = 0;
      while (walk.nextNode()) {
        const t = walk.currentNode, e = t.parentElement;
        if (!/[A-Za-z0-9]/.test(t.data) || e.closest('script,style,noscript,template') || !e.checkVisibility()) continue;
        count++;
        if (!/^["']?En Italic/.test(getComputedStyle(e).fontFamily)) miss.push(t.data.trim().slice(0, 30));
        if (/[0-9]/.test(t.data) && !getComputedStyle(e).fontVariantNumeric.includes('lining-nums')) miss.push('數字忽高忽低：' + t.data.trim().slice(0, 30));
      }
      return { count, miss, loaded: document.fonts.check("20px 'En Italic'", 'A1') && document.fonts.check("20px 'En Italic Mix'", 'A1'), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(r.count).toBeGreaterThan(0);
    expect(r.miss, '這些英文或數字沒有換成斜體').toEqual([]);
    expect(r.loaded, '斜體字要載得到').toBe(true);
    expect(r.overflow, '畫面左右不能被撐開').toBeLessThanOrEqual(0);
  });
}

test('時間留在最上面，往下滑不會跟著跑', async ({ page }) => {
  await open(page, 'draw/iching/');
  const top = () => page.locator('#live-clock').evaluate(e => e.getBoundingClientRect().top);
  const before = await top();
  await page.evaluate(() => scrollTo(0, 300));
  await page.waitForTimeout(200);
  expect(Math.round(before - await top())).toBe(await page.evaluate(() => Math.round(scrollY)));
});

test('首頁：畫面不會左右撐開，四顆按鈕都是手繪金圖', async ({ page }) => {
  await open(page, '');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const icons = await page.locator('.home-action-icon').evaluateAll(els => els.map(e => ({
    img: !!e.querySelector('img')?.naturalWidth, text: e.textContent.trim(), w: Math.round(e.getBoundingClientRect().width),
  })));
  expect(icons.length).toBe(4);
  for (const i of icons) expect(i.text, '首頁按鈕的圖示不能用文字符號或表情符號').toBe('');
  expect(icons.filter(i => i.img).length, '星星、嫩芽、水晶球、鑰匙都有載入').toBe(4);
  for (const i of icons) expect(i.w).toBeGreaterThan(12);
});

test('標題上下的手繪金色裝飾：圖有載入、在正中間、沒有變形', async ({ page }) => {
  for (const [path, names] of [['', ['star-moon-star', 'star-line']], ['draw/tarot/', ['star-moon-star', 'star-line']], ['moonlight/', ['moon-line']]]) {
    await open(page, path);
    for (const n of names) {
      const img = page.locator(`header img[src$="deco-${n}.webp"]`);
      await expect(img, `${path || '首頁'} ${n}`).toBeVisible();
      await expect.poll(() => img.evaluate(e => e.naturalWidth)).toBeGreaterThan(0);
      const r = await img.evaluate(e => { const b = e.getBoundingClientRect(); return { mid: b.left + b.width / 2 - document.documentElement.clientWidth / 2, ratio: b.width / b.height, real: e.naturalWidth / e.naturalHeight }; });
      expect(Math.abs(r.mid)).toBeLessThan(2);
      expect(Math.abs(r.ratio / r.real - 1)).toBeLessThan(0.03);
    }
    if (path === 'moonlight/') continue;
    // 由上到下：月亮星星 → 神聖抽牌 → 英文 → 金線中間一顆星；下面不再放第二排月亮
    const tops = await page.evaluate(() => {
      const h = document.querySelector('.tarot-content header'), top = e => e.getBoundingClientRect().top;
      return [h.querySelector('img[src$="deco-star-moon-star.webp"]'), h.querySelector('div'), h.querySelector('h2'), h.querySelector('img[src$="deco-star-line.webp"]')].map(top);
    });
    expect(tops, '標題的順序').toEqual([...tops].sort((a, b) => a - b));
    await expect(page.locator('header img[src$="deco-moon-line.webp"]')).toHaveCount(0);
  }
});

// ── 金色小圖：畫面上不能有彩色表情符號（每台裝置畫得不一樣），一律用 icons/gold-icons.css ──
const COLOR_EMOJI = /[\u{1F000}-\u{1FAFF}\u2600\u2601\u2615\u262F\u26A1\u26F0\u270D\u2728]/u;
async function expectGoldIcons(page, scope = 'body') {
  const r = await page.evaluate(sel => {
    const root = document.querySelector(sel);
    const icons = [...root.querySelectorAll('.gi')].filter(e => e.checkVisibility());
    return { text: root.innerText, bad: icons.filter(e => {
      const cs = getComputedStyle(e), b = e.getBoundingClientRect();
      return !/^url\("(data:image\/svg\+xml|[^"]*\/icons\/deco-)/.test(cs.backgroundImage) || b.width < 8 || Math.abs(b.width - b.height) > 0.6;
    }).map(e => e.className), count: icons.length };
  }, scope);
  expect(r.text.match(COLOR_EMOJI)?.[0], '畫面上不能有彩色表情符號').toBeUndefined();
  expect(r.bad, '每個金色小圖都要畫得出來').toEqual([]);
  expect(r.count).toBeGreaterThan(0);
}

test('金色小圖：首頁歡迎詞，手機上也不會有字孤單掉到下一行', async ({ page }, testInfo) => {
  await open(page, '');
  const welcome = page.locator('p', { hasText: '你來啦' });
  expect((await welcome.innerText()).match(COLOR_EMOJI)?.[0], '歡迎詞不能有彩色表情符號').toBeUndefined();
  expect(await welcome.locator('img[src$="deco-moon.webp"]').evaluate(e => e.naturalWidth), '手繪月亮有載入').toBeGreaterThan(0);
  for (const width of [320, 360, 375, 390, 430, page.viewportSize().width]) {
    await page.setViewportSize({ width, height: 812 });
    await page.waitForTimeout(150);
    const lines = await welcome.evaluate(p => {
      const r = document.createRange(); r.selectNodeContents(p);
      return Math.round(r.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight));
    });
    expect(lines, `螢幕寬 ${width}：歡迎詞剛好五行`).toBe(5);
  }
  await welcome.screenshot({ path: `${HERE}shots/${testInfo.project.name}__welcome.png` });
});

test('金色小圖：22 句療癒指引、重抽和存成圖片', async ({ page }, testInfo) => {
  test.setTimeout(180_000); // 要抽 22 次，Windows 上的 Safari 核心比較慢，多給一點時間
  await open(page, 'healing/');
  const icon = () => page.locator('.gi').first().evaluate(e => e.className); // 畫面上第一顆線條小圖，就是這句療癒指引的
  // 照順序抽，不靠運氣：排除現在這句之後，剩下 21 句裡的第 i 個就是下一句
  const draw = async i => {
    await page.evaluate(v => { Math.random = () => v; }, (i + 0.5) / 21);
    await page.locator('button', { hasText: '重抽' }).first().evaluate(b => b.click()); // 直接按，不等動畫停
    await expectGoldIcons(page);
    seen.add(await icon());
  };
  await expectGoldIcons(page);
  const seen = new Set([await icon()]);
  await draw(0);
  for (let i = (await icon()) === 'gi gi-wind' ? 0 : 1; i < 21; i++) await draw(i);
  expect(seen.size, '22 句各有自己的小圖').toBe(22);
  await page.screenshot({ path: `${HERE}shots/${testInfo.project.name}__healing.png` });
});

test('金色小圖：盛一杯、AI 解讀小繪本、月光寶盒', async ({ page }, testInfo) => {
  await open(page, 'draw/tarot/');
  await clickText(page, '抽取塔羅牌');
  await clickText(page, '為 Riva 盛一杯');
  const dialog = page.locator('[role="dialog"]');
  await page.waitForTimeout(500);
  await expectGoldIcons(page, '[role="dialog"]');
  await dialog.screenshot({ path: `${HERE}shots/${testInfo.project.name}__coffee.png` });
  await dialog.locator('button[aria-label="關閉"]').click();
  await clickText(page, '看看怎麼做');
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(400);
    await expectGoldIcons(page, '[role="dialog"]');
    await dialog.locator('button').last().click();
  }
  await open(page, 'moonlight/');
  await expectGoldIcons(page);
  await page.screenshot({ path: `${HERE}shots/${testInfo.project.name}__moonlight.png`, fullPage: true });
});

test('複製文字：成功才說已複製，失敗要說失敗', async ({ page }) => {
  await open(page, 'draw/tarot/');
  await clickText(page, '抽取塔羅牌');
  const button = page.locator('button', { hasText: /^(複製文字|已複製！)$/ });
  // 像 IG、LINE 內建瀏覽器：新的複製功能壞掉，還有舊方法可用
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    document.execCommand = () => { window.copied = document.activeElement.value; return true; };
  });
  await button.click();
  await expect(button).toHaveText('已複製！');
  expect(await page.evaluate(() => window.copied)).toMatch(/^抽牌：/);
  await expect(button).toHaveText('複製文字', { timeout: 5_000 });
  // 兩種方法都壞掉：不能騙人說已複製
  await page.evaluate(() => { document.execCommand = () => false; });
  await button.click();
  await expect(page.locator('#share-toast')).toContainText('複製失敗');
  await expect(button).toHaveText('複製文字');
});
