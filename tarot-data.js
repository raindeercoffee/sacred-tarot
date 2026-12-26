const MAJOR = [
  {n:'0',    zh:'愚者',        en:'The Fool',        sym:'🌬️'},
  {n:'I',    zh:'魔法師',      en:'The Magus',        sym:'☿'},
  {n:'II',   zh:'女祭司',      en:'The Priestess',    sym:'🌙'},
  {n:'III',  zh:'女皇',        en:'The Empress',      sym:'♀'},
  {n:'IV',   zh:'皇帝',        en:'The Emperor',      sym:'♈'},
  {n:'V',    zh:'教皇',        en:'The Hierophant',   sym:'♉'},
  {n:'VI',   zh:'戀人',        en:'The Lovers',       sym:'♊'},
  {n:'VII',  zh:'戰車',        en:'The Chariot',      sym:'♋'},
  {n:'VIII', zh:'力量（調整）',en:'Adjustment',       sym:'♎'},
  {n:'IX',   zh:'隱者',        en:'The Hermit',       sym:'♍'},
  {n:'X',    zh:'命運之輪',    en:'Wheel of Fortune', sym:'♃'},
  {n:'XI',   zh:'慾望',        en:'Lust',             sym:'♌'},
  {n:'XII',  zh:'吊人',        en:'The Hanged Man',   sym:'💧'},
  {n:'XIII', zh:'死神',        en:'Death',            sym:'♏'},
  {n:'XIV',  zh:'藝術',        en:'Art',              sym:'♐'},
  {n:'XV',   zh:'惡魔',        en:'The Devil',        sym:'♑'},
  {n:'XVI',  zh:'塔',          en:'The Tower',        sym:'♂'},
  {n:'XVII', zh:'星星',        en:'The Star',         sym:'♒'},
  {n:'XVIII',zh:'月亮',        en:'The Moon',         sym:'♓'},
  {n:'XIX',  zh:'太陽',        en:'The Sun',          sym:'☉'},
  {n:'XX',   zh:'永恆之火',    en:'The Aeon',         sym:'🔥'},
  {n:'XXI',  zh:'宇宙',        en:'The Universe',     sym:'♄'},
];

const SUITS = [
  {suit:'權杖', suitEn:'Wands',  sym:'🔥'},
  {suit:'聖杯', suitEn:'Cups',   sym:'💧'},
  {suit:'寶劍', suitEn:'Swords', sym:'⚡'},
  {suit:'圓盤', suitEn:'Disks',  sym:'🌍'},
];

const MINOR = [];
const COURT = ['騎士 Knight','王后 Queen','王子 Prince','公主 Princess'];
for (const s of SUITS) {
  for (let i = 1; i <= 10; i++) {
    MINOR.push({
      n: String(i),
      zh: `${s.suit}${i === 1 ? '首牌' : i + '號'}`,
      en: `${i === 1 ? 'Ace' : i} of ${s.suitEn}`,
      sym: s.sym, suit: s.suit, suitEn: s.suitEn
    });
  }
  for (const c of COURT) {
    const [zh, en] = c.split(' ');
    MINOR.push({
      n: en[0],
      zh: `${s.suit}${zh}`,
      en: `${en} of ${s.suitEn}`,
      sym: s.sym, suit: s.suit, suitEn: s.suitEn
    });
  }
}

const CARD_ART = '.webp?v=20261226a';  // 換了牌圖就換這個日期，客人才不會看到舊圖
MAJOR.forEach((c, i) => { c.card = 'icons/tarot-cards/' + String(i).padStart(2, '0') + CARD_ART; });
// 小牌牌面：每組 14 張，01–10 數字牌，11–14 騎士、王后、王子、公主
MINOR.forEach((c, i) => { c.card = 'icons/tarot-cards/' + c.suitEn.toLowerCase() + '-' + String(i % 14 + 1).padStart(2, '0') + CARD_ART; });

export const DECK = [...MAJOR, ...MINOR];

export const ZONES = [
  {zh:'天空',     en:'Sky',          icon:'🌌'},
  {zh:'夥伴',     en:'Companion',    icon:'🤝'},
  {zh:'土地',     en:'Land',         icon:'🌿'},
  {zh:'生命之樹', en:'Tree of Life', icon:'🌳'},
  {zh:'小溪',     en:'Brook',        icon:'💧'},
  {zh:'金幣',     en:'Coins',        icon:'🪙'},
  {zh:'廚房',     en:'Kitchen',      icon:'🍳'},
  {zh:'臥室',     en:'Bedroom',      icon:'🌙'},
  {zh:'壁爐',     en:'Hearth',       icon:'🔥'},
  {zh:'大門',     en:'Main Gate',    icon:'🚪'},
  {zh:'書房',     en:'Study',        icon:'📚'},
  {zh:'遠方',     en:'Far Woods',    icon:'⛰️'},
];

export const CHAKRAS = [
  {zh:'海底輪',     en:'Root · Muladhara',      color:'#b3462c'},
  {zh:'臍輪',       en:'Sacral · Svadhisthana', color:'#c17a2e'},
  {zh:'太陽神經叢', en:'Solar · Manipura',      color:'#b3941f'},
  {zh:'心輪',       en:'Heart · Anahata',       color:'#4c7a4f'},
  {zh:'喉輪',       en:'Throat · Vishuddha',    color:'#3d6d8a'},
  {zh:'眉心輪',     en:'Third Eye · Ajna',      color:'#6a4c8a'},
  {zh:'頂輪',       en:'Crown · Sahasrara',     color:'#8b6ea3'},
];

export function drawRandom(n = 1) {
  // 公平洗牌 Fisher–Yates：每張牌被抽到的機率完全相等
  const d = [...DECK];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d.slice(0, n).map(c => ({...c}));
}

// 巴哈花精 38 種（資料來源：raindeercoffee/chakra-flower）
const FLOWER_DEFS = [
  ['01','龍芽草','Agrimony'], ['02','白楊','Aspen'], ['03','山毛櫸','Beech'],
  ['04','矢車菊','Centaury'], ['05','水蕨','Cerato'], ['06','櫻桃李','Cherry Plum'],
  ['07','栗樹芽苞','Chestnut Bud'], ['08','菊苣','Chicory'], ['09','鐵線蓮','Clematis'],
  ['10','海棠','Crab Apple'], ['11','榆樹','Elm'], ['12','龍膽','Gentian'],
  ['13','金雀花','Gorse'], ['14','石楠','Heather'], ['15','冬青','Holly'],
  ['16','忍冬','Honeysuckle'], ['17','鵝耳櫪','Hornbeam'], ['18','鳳仙花','Impatiens'],
  ['19','落葉松','Larch'], ['20','溝酸漿','Mimulus'], ['21','芥末','Mustard'],
  ['22','橡樹','Oak'], ['23','橄欖','Olive'], ['24','松樹','Pine'],
  ['25','紅栗子','Red Chestnut'], ['26','岩薔薇','Rock Rose'], ['27','巖水','Rock Water'],
  ['28','線球草','Scleranthus'], ['29','聖星百合','Star of Bethlehem'], ['30','甜栗子','Sweet Chestnut'],
  ['31','馬鞭草','Vervain'], ['32','葡萄藤','Vine'], ['33','胡桃','Walnut'],
  ['34','水紫羅蘭','Water Violet'], ['35','白栗子','White Chestnut'], ['36','野生燕麥','Wild Oat'],
  ['37','野玫瑰','Wild Rose'], ['38','柳樹','Willow'],
];
const FLOWER_SYMS = ['🌸','🌼','🌷','🌺','💮','🏵️','🌻','🪷','🌹'];
export const FLOWERS = FLOWER_DEFS.map(([n, zh, en], i) => ({
  n, zh, en, sym: FLOWER_SYMS[i % FLOWER_SYMS.length], isFlower: true,
  img: 'icons/flowers/' + encodeURIComponent(en) + '.svg',
  // 整張牌面圖（太陽女祭司金色花精牌，2026-12-22 換上）
  card: 'icons/flower-cards/' + n + '.webp',
}));

export function drawFlowers(n = 1) {
  // 公平洗牌 Fisher–Yates
  const d = [...FLOWERS];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d.slice(0, n).map(c => ({...c}));
}

// 易經六十四卦（文王卦序 01–64）。爻由下往上寫，1＝陽爻、0＝陰爻。
const HEX_DEFS = [['111111','乾為天'], ['000000','坤為地'], ['100010','水雷屯'], ['010001','山水蒙'], ['111010','水天需'], ['010111','天水訟'], ['010000','地水師'], ['000010','水地比'], ['111011','風天小畜'], ['110111','天澤履'], ['111000','地天泰'], ['000111','天地否'], ['101111','天火同人'], ['111101','火天大有'], ['001000','地山謙'], ['000100','雷地豫'], ['100110','澤雷隨'], ['011001','山風蠱'], ['110000','地澤臨'], ['000011','風地觀'], ['100101','火雷噬嗑'], ['101001','山火賁'], ['000001','山地剝'], ['100000','地雷復'], ['100111','天雷無妄'], ['111001','山天大畜'], ['100001','山雷頤'], ['011110','澤風大過'], ['010010','坎為水'], ['101101','離為火'], ['001110','澤山咸'], ['011100','雷風恆'], ['001111','天山遯'], ['111100','雷天大壯'], ['000101','火地晉'], ['101000','地火明夷'], ['101011','風火家人'], ['110101','火澤睽'], ['001010','水山蹇'], ['010100','雷水解'], ['110001','山澤損'], ['100011','風雷益'], ['111110','澤天夬'], ['011111','天風姤'], ['000110','澤地萃'], ['011000','地風升'], ['010110','澤水困'], ['011010','水風井'], ['101110','澤火革'], ['011101','火風鼎'], ['100100','震為雷'], ['001001','艮為山'], ['001011','風山漸'], ['110100','雷澤歸妹'], ['101100','雷火豐'], ['001101','火山旅'], ['011011','巽為風'], ['110110','兌為澤'], ['010011','風水渙'], ['110010','水澤節'], ['110011','風澤中孚'], ['001100','雷山小過'], ['101010','水火既濟'], ['010101','火水未濟']];
export const HEXAGRAMS = HEX_DEFS.map(([bits, zh], i) => {
  const no = String(i + 1).padStart(2, '0');
  return { no, bits, zh, card: 'icons/iching-cards/' + no + '.webp' };
});
const HEX_BY_BITS = Object.fromEntries(HEXAGRAMS.map(h => [h.bits, h]));

// 先天八卦數：1乾 2兌 3離 4震 5巽 6坎 7艮 8坤（爻由下往上）
const XIANTIAN = {
  1: ['乾', '天', '111'], 2: ['兌', '澤', '110'], 3: ['離', '火', '101'], 4: ['震', '雷', '100'],
  5: ['巽', '風', '011'], 6: ['坎', '水', '010'], 7: ['艮', '山', '001'], 8: ['坤', '地', '000'],
};

// 梅花易數三數起卦：第一組數除以 8 的餘數取上卦、第二組取下卦（餘 0 當 8），
// 第三組除以 6 的餘數取動爻（餘 0 當 6，由下往上數）。
// 本卦的動爻陰陽互換＝變卦；本卦 2–4 爻作下卦、3–5 爻作上卦＝互卦。
export function castMeihua(n1, n2, n3) {
  const up = XIANTIAN[n1 % 8 || 8], low = XIANTIAN[n2 % 8 || 8];
  const moving = n3 % 6 || 6;
  const ben = low[2] + up[2];
  const flipped = (ben[moving - 1] === '1') ? '0' : '1';
  const bian = ben.slice(0, moving - 1) + flipped + ben.slice(moving);
  const hu = ben.slice(1, 4) + ben.slice(2, 5);
  return {
    upper: up[0] + up[1], lower: low[0] + low[1], moving,
    ben: HEX_BY_BITS[ben], hu: HEX_BY_BITS[hu], bian: HEX_BY_BITS[bian],
  };
}
