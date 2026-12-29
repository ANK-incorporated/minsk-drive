// Снимок Esri World Imagery куска карты с пропорциями границ (точка снимка квадратная) и файл границ рядом:
//   node tools/survey/esri.mjs <имя> x0 z0 x1 z1 [метров на точку = 0.2]   → references/<имя>.jpg и references/<имя>.bbox.json
// Печатает границы в градусах (запад юг восток север) — их просят lane-widths.py, kerb-edge.py, strip.py.
import fs from 'node:fs';
const [name, ...v] = process.argv.slice(2), [x0, z0, x1, z1, px = 0.2] = v.map(Number);
const lon = (x) => 27.5685 + x / 65577, lat = (z) => 53.906 - z / 111250, W = Math.round((x1 - x0) / px), H = Math.round((z1 - z0) / px);
const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${lon(x0)},${lat(z1)},${lon(x1)},${lat(z0)}&bboxSR=4326&imageSR=3857&size=${W},${H}&format=jpg&f=image`;
const res = await fetch(url, { headers: { 'User-Agent': 'reference-viewer/0.1' } }); if (!res.ok) { console.error('снимок не получен', res.status); process.exit(1); }
const dir = new URL('../../references/', import.meta.url).pathname;
fs.writeFileSync(`${dir}${name}.jpg`, Buffer.from(await res.arrayBuffer()));
fs.writeFileSync(`${dir}${name}.bbox.json`, JSON.stringify({ west: lon(x0), south: lat(z1), east: lon(x1), north: lat(z0), x0, z0, x1, z1, W, H }));
console.log(lon(x0), lat(z1), lon(x1), lat(z0));
