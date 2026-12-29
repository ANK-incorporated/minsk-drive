// Что держит память страницы после загрузки: node tools/check/heap.mjs ["?drive&detail=4&touch"]
// Снимок кучи JS: самые большие объекты и цепочка, по которой до них можно дойти (кто их не отпускает).
import { launch, URL_BASE } from './browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
const cdp = await page.context().newCDPSession(page);
await page.goto(URL_BASE + (process.argv[2] ?? '?drive&detail=4&touch'), { timeout: 150000 });
await page.waitForFunction('window.game', null, { timeout: 240000 }); await page.waitForTimeout(8000);
await cdp.send('HeapProfiler.collectGarbage');
// снимок кучи: считаем размер по видам объектов
let chunks = []; cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => chunks.push(e.chunk));
await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
const snap = JSON.parse(chunks.join('')); chunks = null;
const f = snap.snapshot.meta.node_fields, n = f.length, iT = f.indexOf('type'), iN = f.indexOf('name'), iS = f.indexOf('self_size'), types = snap.snapshot.meta.node_types[0];

const ef = snap.snapshot.meta.edge_fields, en = ef.length, eT = ef.indexOf('type'), eN = ef.indexOf('name_or_index'), eTo = ef.indexOf('to_node'), etypes = snap.snapshot.meta.edge_types[0], iE = f.indexOf('edge_count');
// крупные массивы и кто их держит (до четырёх шагов вверх)
const big = []; for (let i = 0; i < snap.nodes.length; i += n) if (snap.nodes[i + iS] > 1.5e6) big.push(i);
const want = new Set(big), parents = new Map();
const scan = () => { let e = 0; for (let i = 0; i < snap.nodes.length; i += n) { const c = snap.nodes[i + iE]; for (let k = 0; k < c; k++, e += en) { const to = snap.edges[e + eTo]; if (want.has(to) && etypes[snap.edges[e + eT]] !== 'weak') { const t = etypes[snap.edges[e + eT]], nm = t === 'element' || t === 'hidden' ? '[' + snap.edges[e + eN] + ']' : snap.strings[snap.edges[e + eN]]; if (!parents.has(to)) parents.set(to, [i, nm]); } } } };
const label = (i) => types[snap.nodes[i + iT]] + ' ' + snap.strings[snap.nodes[i + iN]].slice(0, 50);
const chains = new Map(big.map((b) => [b, [b]]));
for (let step = 0; step < 6; step++) { parents.clear(); scan(); want.clear(); for (const [b, ch] of chains) { const p = parents.get(ch[ch.length - 1]); if (p) { ch.push(p[1], p[0]); want.add(p[0]); } } }
const groups = new Map();
for (const [b, ch] of chains) { let txt = ''; for (let k = 1; k < ch.length; k += 2) txt += ` <- .${ch[k]} of ${label(ch[k + 1])}`; const e = groups.get(txt) ?? [0, 0]; e[0] += snap.nodes[b + iS]; e[1]++; groups.set(txt, e); }
for (const [k, [sz, c]] of [...groups].sort((a, b) => b[1][0] - a[1][0]).slice(0, 25)) console.log((sz / 1048576).toFixed(1).padStart(8), 'МБ', String(c).padStart(4), k);
await browser.close();
