// Reads China-City-List-latest.csv and emits a compact public/cities.json:
// { "省ZH|省EN": { "市ZH|市EN": { "区县ZH|区县EN": "Location_ID" } } }
// Only the fields the UI/server need: region names (ZH for display, EN kept
// for compatibility) + Location_ID (so the server can skip the GeoAPI lookup).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const csvPath = path.join(root, 'China-City-List-latest.csv');
const raw = fs.readFileSync(csvPath, 'utf-8');
const lines = raw.split(/\r?\n/);

// Parse a CSV line, honoring double-quoted fields (with embedded commas/quotes).
function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

// cols: 0 Location_ID, 1 Name_EN, 2 Name_ZH, 6 Adm1_EN, 7 Adm1_ZH, 8 Adm2_EN, 9 Adm2_ZH, 13 AD_code
// AD_code follows GB/T 2260: last two digits encode the admin level, so we can
// recover the 区/县/市 suffix the CSV omits (e.g. 金东→金东区, 东阳→东阳市).
//   00        → prefecture-level node (no suffix; appending 市 would dup Adm2)
//   01–20     → 区 (市辖区)
//   21–80     → 县 (县/自治县/旗)
//   81–99     → 市 (县级市)
function suffixFor(adCode) {
  if (!/^\d{6}$/.test(adCode)) return '';
  const last2 = parseInt(adCode.slice(4), 10);
  if (last2 === 0) return '';
  if (last2 <= 20) return '区';
  if (last2 <= 80) return '县';
  return '市';
}

const data = {};
let count = 0;
for (const line of lines) {
  if (!line || line.startsWith('Location_ID') || line.startsWith('China-City-List')) continue;
  const cols = parseCsvLine(line);
  const id = cols[0];
  const locEn = cols[1];
  const adm1Zh = cols[7], adm1En = cols[6];
  const adm2Zh = cols[9], adm2En = cols[8];
  // Append the admin-level suffix (区/县/市) to the ZH name when missing.
  const suf = suffixFor((cols[13] || '').trim());
  let locZh = cols[2];
  // Preserve complete names. Some stems still need a suffix (红旗区, 社旗县, 辉县市).
  const isBanner = adm1Zh === '内蒙古自治区' && locZh.endsWith('旗');
  const isCity = locZh.endsWith('市') && !['西市', '新市', '沙市'].includes(locZh);
  if (suf && !isBanner && !isCity && !locZh.endsWith('区') && !locZh.endsWith(suf)) {
    locZh += suf;
  }
  if (!id || !locZh || !locEn || !adm1Zh || !adm1En || !adm2Zh || !adm2En) continue;
  if ([locZh, locEn, adm1Zh, adm1En, adm2Zh, adm2En].some(s => s.includes('|'))) continue;
  const pKey = `${adm1Zh}|${adm1En}`;
  const cKey = `${adm2Zh}|${adm2En}`;
  const dKey = `${locZh}|${locEn}`;
  if (!data[pKey]) data[pKey] = {};
  if (!data[pKey][cKey]) data[pKey][cKey] = {};
  // First occurrence wins (dedup by district key).
  if (!data[pKey][cKey][dKey]) data[pKey][cKey][dKey] = id;
  count++;
}

const json = JSON.stringify(data);
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'cities.json'), json);
const provinces = Object.keys(data);
const cityCount = provinces.reduce((n, p) => n + Object.keys(data[p]).length, 0);
let districtCount = 0;
for (const p of provinces) for (const c in data[p]) districtCount += Object.keys(data[p][c]).length;
console.log(`provinces=${provinces.length} cities=${cityCount} districts=${districtCount} rows=${count} jsonBytes=${json.length}`);
