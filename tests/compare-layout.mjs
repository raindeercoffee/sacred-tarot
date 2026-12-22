// 對照蘋果（macOS）和 Windows 量到的版面：同一種瀏覽器、同一種螢幕，牌的張數、排法、位置、大小、抽到的牌都要一樣。
// 用法：node compare-layout.mjs <資料夾1> <資料夾2> ...（每個資料夾裡是一台電腦的 layout/*.json）
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';

const TOL = 2; // 允許的誤差（像素）
const dirs = process.argv.slice(2);
if (dirs.length < 2) { console.error('至少要兩台電腦的結果才能對照'); process.exit(2); }

const runs = dirs.map(d => {
  const folder = existsSync(join(d, 'layout')) ? join(d, 'layout') : d;
  const files = readdirSync(folder).filter(f => f.endsWith('.json'));
  return { name: basename(d), data: Object.fromEntries(files.map(f => [f, JSON.parse(readFileSync(join(folder, f), 'utf8'))])) };
});

const keys = [...new Set(runs.flatMap(r => Object.keys(r.data)))].sort();
const problems = [];
for (const key of keys) {
  const [base, ...rest] = runs;
  const a = base.data[key];
  if (!a) { problems.push(`${key}：${base.name} 沒有這一題的結果`); continue; }
  if (a.overflow) problems.push(`${key}：${base.name} 畫面左右被撐開 ${a.overflow}px`);
  for (const r of rest) {
    const b = r.data[key];
    const tag = `${key}（${base.name} 對 ${r.name}）`;
    if (!b) { problems.push(`${tag}：${r.name} 沒有這一題的結果`); continue; }
    if (b.overflow) problems.push(`${tag}：${r.name} 畫面左右被撐開 ${b.overflow}px`);
    if (a.viewport !== b.viewport) problems.push(`${tag}：螢幕寬度不同 ${a.viewport} / ${b.viewport}`);
    if (JSON.stringify(a.columns) !== JSON.stringify(b.columns)) problems.push(`${tag}：每排張數不同 ${a.columns} / ${b.columns}`);
    if (a.cards.length !== b.cards.length) { problems.push(`${tag}：牌的張數不同 ${a.cards.length} / ${b.cards.length}`); continue; }
    a.cards.forEach((c, i) => {
      const d = b.cards[i];
      for (const k of ['x', 'w', 'h']) if (Math.abs(c[k] - d[k]) > TOL) problems.push(`${tag}：第 ${i + 1} 張牌 ${k} 差 ${(d[k] - c[k]).toFixed(1)}px`);
    });
    if ((a.text || '') !== (b.text || '')) problems.push(`${tag}：抽到的牌或文字不同`);
  }
}

console.log(`對照了 ${keys.length} 題 × ${runs.length} 台電腦（${runs.map(r => r.name).join('、')}）`);
if (problems.length) {
  console.log(`\n有 ${problems.length} 個地方長得不一樣：`);
  problems.forEach(p => console.log('  ✗ ' + p));
  process.exit(1);
}
console.log('全部一樣 ✓');
