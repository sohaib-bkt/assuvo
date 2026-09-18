const fs = require('fs');
const inputPath = process.argv[2];
const outputPath = process.argv[3];
if (!inputPath || !outputPath) { console.error('Usage: node ua-tour-analyze.js <input> <output>'); process.exit(1); }
let data;
try { data = JSON.parse(fs.readFileSync(inputPath, 'utf8')); }
catch (e) { console.error('Failed to read/parse input: ' + e.message); process.exit(1); }
const nodes = data.nodes || [];
const edges = data.edges || [];
const layers = data.layers || [];
const nodeIds = new Set(nodes.map(n => n.id));
const byId = new Map(nodes.map(n => [n.id, n]));

// A+B: fan-in / fan-out (only count edges where both ends are in file-level node set? No — count all edges touching known nodes so importance reflects full graph)
const fanIn = new Map(), fanOut = new Map();
for (const n of nodes) { fanIn.set(n.id, 0); fanOut.set(n.id, 0); }
for (const e of edges) {
  if (e.target && fanIn.has(e.target)) fanIn.set(e.target, fanIn.get(e.target) + 1);
  if (e.source && fanOut.has(e.source)) fanOut.set(e.source, fanOut.get(e.source) + 1);
}
const fanInRanking = [...fanIn.entries()].map(([id, fanIn]) => ({ id, fanIn, name: byId.get(id)?.name || id })).sort((a, b) => b.fanIn - a.fanIn).slice(0, 20);
const fanOutRanking = [...fanOut.entries()].map(([id, fanOut]) => ({ id, fanOut, name: byId.get(id)?.name || id })).sort((a, b) => b.fanOut - a.fanOut).slice(0, 20);

// C: entry point candidates
const ENTRY_FILES = new Set(['index.ts','index.js','main.ts','main.js','app.ts','app.js','server.ts','server.js','mod.rs','main.go','main.py','main.rs','manage.py','app.py','wsgi.py','asgi.py','run.py','__main__.py','Application.java','Main.java','Program.cs','config.ru','index.php','App.swift','Application.kt','main.cpp','main.c']);
const fanOutVals = [...fanOut.values()].sort((a,b)=>a-b);
const fanInVals = [...fanIn.values()].sort((a,b)=>a-b);
const top10Thresh = fanOutVals[Math.floor(fanOutVals.length * 0.9)] ?? Infinity;
const bot25Thresh = fanInVals[Math.floor(fanInVals.length * 0.25)] ?? 0;
const scored = [];
for (const n of nodes) {
  let score = 0;
  const fp = n.filePath || '';
  const base = fp.split('/').pop();
  if (n.type === 'document') {
    if (fp === 'README.md' || n.id === 'document:README.md') score += 5;
    else if (!fp.includes('/') && fp.endsWith('.md')) score += 2;
    else if ((n.name || '').endsWith('.md')) score += 1;
  } else {
    if (ENTRY_FILES.has(base)) score += 3;
    const depth = fp.split('/').length - 1;
    if (depth <= 1) score += 1;
    if ((fanOut.get(n.id) ?? 0) >= top10Thresh && top10Thresh > 0) score += 1;
    if ((fanIn.get(n.id) ?? 0) <= bot25Thresh) score += 1;
  }
  scored.push({ id: n.id, score, name: n.name, summary: n.summary || '' });
}
scored.sort((a, b) => b.score - a.score || (fanOut.get(b.id) - fanOut.get(a.id)));
const entryPointCandidates = scored.slice(0, 5);

// D: BFS from top code entry candidate (skip documents)
const codeCands = scored.filter(c => { const t = byId.get(c.id)?.type; return t !== 'document'; });
const startNode = codeCands.length ? codeCands[0].id : (scored[0]?.id || null);
const adj = new Map();
for (const e of edges) {
  if (e.type !== 'imports' && e.type !== 'calls') continue;
  if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
  if (!adj.has(e.source)) adj.set(e.source, []);
  adj.get(e.source).push(e.target);
}
const order = [], depthMap = {};
if (startNode && nodeIds.has(startNode)) {
  const q = [startNode]; depthMap[startNode] = 0; const seen = new Set([startNode]);
  while (q.length) {
    const cur = q.shift(); order.push(cur);
    for (const nb of (adj.get(cur) || [])) {
      if (!seen.has(nb)) { seen.add(nb); depthMap[nb] = depthMap[cur] + 1; q.push(nb); }
    }
  }
}
const byDepth = {};
for (const [id, d] of Object.entries(depthMap)) { (byDepth[String(d)] = byDepth[String(d)] || []).push(id); }

// E: non-code inventory
const nonCodeFiles = { documentation: [], infrastructure: [], data: [], config: [] };
for (const n of nodes) {
  const entry = { id: n.id, name: n.name, type: n.type, summary: n.summary || '' };
  if (n.type === 'document') nonCodeFiles.documentation.push(entry);
  else if (n.type === 'service' || n.type === 'pipeline' || n.type === 'resource') nonCodeFiles.infrastructure.push(entry);
  else if (n.type === 'table' || n.type === 'schema' || n.type === 'endpoint') nonCodeFiles.data.push(entry);
  else if (n.type === 'config') nonCodeFiles.config.push(entry);
}

// F: tightly coupled clusters (bidirectional pairs, expanded)
const fwd = new Map(); // key src->set(dst) for imports/calls
const pairKey = (a,b) => a < b ? a+'||'+b : b+'||'+a;
const dirPairs = new Set();
for (const e of edges) {
  if (e.type !== 'imports' && e.type !== 'calls') continue;
  if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) continue;
  dirPairs.add(e.source + '||' + e.target);
}
const bidir = [];
for (const p of dirPairs) {
  const [a,b] = p.split('||');
  if (dirPairs.has(b + '||' + a)) bidir.push([a,b]);
}
// union-find over bidir pairs
const parent = new Map();
const find = x => { if (!parent.has(x)) parent.set(x, x); while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
const union = (a,b) => { parent.set(find(a), find(b)); };
for (const [a,b] of bidir) union(a,b);
const groups = new Map();
for (const n of nodes) { const r = parent.has(n.id) ? find(n.id) : null; if (r !== null) { if (!groups.has(r)) groups.set(r, new Set()); groups.get(r).add(n.id); } }
// expand: add nodes connected to 2+ members
const neighbor = new Map();
for (const e of edges) {
  if (e.type !== 'imports' && e.type !== 'calls') continue;
  if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
  if (!neighbor.has(e.source)) neighbor.set(e.source, new Set());
  if (!neighbor.has(e.target)) neighbor.set(e.target, new Set());
  neighbor.get(e.source).add(e.target); neighbor.get(e.target).add(e.source);
}
let clusters = [...groups.values()].map(s => [...s]).filter(g => g.length >= 2);
for (const c of clusters) {
  const members = new Set(c);
  for (const n of nodes) {
    if (members.has(n.id)) continue;
    const nb = neighbor.get(n.id) || new Set();
    let cnt = 0; for (const m of members) if (nb.has(m)) cnt++;
    if (cnt >= 2) { c.push(n.id); members.add(n.id); }
    if (c.length >= 5) break;
  }
}
// edge count within cluster
clusters = clusters.map(c => {
  const s = new Set(c); let edgeCount = 0;
  for (const e of edges) if (s.has(e.source) && s.has(e.target)) edgeCount++;
  return { nodes: c.slice(0,5), edgeCount };
}).sort((a,b)=>b.edgeCount-a.edgeCount).slice(0,10);

// G+H
const layersOut = { count: layers.length, list: layers.map(l => ({ id: l.id, name: l.name, description: l.description })) };
const nodeSummaryIndex = {};
for (const n of nodes) nodeSummaryIndex[n.id] = { name: n.name, type: n.type, summary: n.summary || '', filePath: n.filePath };

const out = { scriptCompleted: true, entryPointCandidates, fanInRanking, fanOutRanking,
  bfsTraversal: { startNode, order, depthMap, byDepth }, nonCodeFiles, clusters, layers: layersOut, nodeSummaryIndex,
  totalNodes: nodes.length, totalEdges: edges.length };
fs.writeFileSync(outputPath, JSON.stringify(out, null, 2));
console.log('OK nodes=' + nodes.length + ' edges=' + edges.length + ' bfsStart=' + startNode + ' bfsReached=' + order.length);
