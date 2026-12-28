// 每週一 00:00（Asia/Taipei）由 GitHub Actions 執行：抓台灣中油官方開放資料牌價，
// 寫入 vehicle/fuel-prices.json。解析或驗證失敗時直接結束、不覆蓋舊檔。
// 來源：中油刊登於 data.gov.tw 資料集 166537「台灣中油公司各項油品牌價」
// https://vipmbr.cpc.com.tw/opendata/sixtypeoillistprice（免金鑰；無 CORS，前端無法直抓）
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SRC = 'https://vipmbr.cpc.com.tw/opendata/sixtypeoillistprice';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'vehicle', 'fuel-prices.json');
const WANTED = [
  ['92無鉛汽油', 'cpc-92', '92 無鉛汽油'],
  ['95無鉛汽油', 'cpc-95', '95 無鉛汽油'],
  ['98無鉛汽油', 'cpc-98', '98 無鉛汽油'],
  ['酒精汽油', 'cpc-e3', '酒精汽油'],
  ['超級柴油', 'cpc-diesel', '超級柴油'],
];

const res = await fetch(SRC, { headers: { 'user-agent': 'web-apps fuel price updater' } });
if (!res.ok) throw new Error('CPC open data HTTP ' + res.status);
const rows = await res.json();
if (!Array.isArray(rows)) throw new Error('CPC open data 格式不是陣列');

const products = [];
let effectiveDate = null;
for (const [name, key, label] of WANTED) {
  const row = rows.find(r => r['型別名稱'] === '汽柴油零售' && r['產品名稱'] === name
    && String(r['計價單位'] || '').includes('公升') && !String(r['計價單位']).includes('公秉'));
  if (!row) throw new Error('找不到油品：' + name);
  const price = Number(row['參考牌價_金額']);
  if (!Number.isFinite(price) || price < 5 || price > 100) throw new Error(name + ' 價格異常：' + price);
  const roc = String(row['牌價生效日期'] || '');
  if (!/^\d{7}$/.test(roc)) throw new Error(name + ' 生效日期異常：' + roc);
  const date = (Number(roc.slice(0, 3)) + 1911) + '-' + roc.slice(3, 5) + '-' + roc.slice(5, 7);
  if (effectiveDate && effectiveDate !== date) throw new Error('各油品生效日期不一致');
  effectiveDate = date;
  products.push({ key, name: label, price });
}

const data = {
  source: '台灣中油官方開放資料牌價',
  sourceUrl: SRC,
  effectiveDate,
  updatedAt: new Date().toISOString(),
  products,
};
const text = JSON.stringify(data, null, 2) + '\n';
if (existsSync(OUT)) {
  try {
    const old = JSON.parse(readFileSync(OUT, 'utf8'));
    if (old.effectiveDate === data.effectiveDate
      && JSON.stringify(old.products) === JSON.stringify(data.products)) {
      console.log('牌價未變（生效日 ' + effectiveDate + '），不覆寫');
      process.exit(0);
    }
  } catch { /* 舊檔損壞就覆寫 */ }
}
writeFileSync(OUT, text);
console.log('已更新 vehicle/fuel-prices.json，生效日 ' + effectiveDate + '：'
  + products.map(p => p.name + ' NT$' + p.price).join('、'));
