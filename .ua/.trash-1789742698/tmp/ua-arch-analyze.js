const fs = require('fs');
const path = require('path');

const inputPath = process.argv[2];
const outputPath = process.argv[3];
if (!inputPath || !outputPath) {
  console.error('Usage: node ua-arch-analyze.js <input.json> <output.json>');
  process.exit(1);
}

let input;
try {
  input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
} catch (e) {
  console.error('Failed to read/parse input: ' + e.message);
  process.exit(1);
}

const fileNodes = input.fileNodes || [];
const importEdges = input.importEdges || [];
const allEdges = input.allEdges || [];

// Map id -> node
const nodeById = {};
for (const n of fileNodes) nodeById[n.id] = n;

// ---- A. Directory Grouping ----
function commonPrefix(paths) {
  if (!paths.length) return '';
  const split = paths.map(p => (p || '').split('/'));
  let prefix = split[0];
  for (const parts of split.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < parts.length && prefix[i] === parts[i]) i++;
    prefix = prefix.slice(0, i);
  }
  // Only keep directory segments: drop last segment if it looks like a file
  return prefix;
}

const paths = fileNodes.map(n => n.filePath || '');
const prefixSegs = commonPrefix(paths);
// prefixSegs is array of shared leading segments
// Determine group: first segment after prefix
const directoryGroups = {};
for (const n of fileNodes) {
  const fp = n.filePath || '';
  const parts = fp.split('/');
  let group;
  if (parts.length <= 1) {
    group = 'root';
  } else if (prefixSegs.length > 0) {
    // check path starts with prefix
    const startsWith = prefixSegs.every((s, i) => parts[i] === s);
    if (startsWith && parts.length > prefixSegs.length + 1) {
      group = parts[prefixSegs.length];
    } else if (startsWith && parts.length === prefixSegs.length + 1) {
      group = prefixSegs.length === 0 ? parts[0] : 'root';
    } else {
      group = parts[0];
    }
  } else {
    group = parts[0];
  }
  if (!group) group = 'root';
  if (!directoryGroups[group]) directoryGroups[group] = [];
  directoryGroups[group].push(n.id);
}

// Flat structure fallback: if only 1 group and it holds ~all files, group by extension pattern
const groupKeys = Object.keys(directoryGroups);
if (groupKeys.length === 1) {
  const only = groupKeys[0];
  if (directoryGroups[only].length === fileNodes.length && fileNodes.length > 0) {
    const regroup = {};
    for (const n of fileNodes) {
      const fp = n.filePath || n.name || '';
      let g = 'src';
      if (/\.test\.|\.spec\.|__tests__|tests?[\/]/i.test(fp)) g = 'test';
      else if (/\.config\.|config[\/]/i.test(fp)) g = 'config';
      else g = path.extname(fp).replace('.', '') || 'root';
      if (!regroup[g]) regroup[g] = [];
      regroup[g].push(n.id);
    }
    for (const k of Object.keys(directoryGroups)) delete directoryGroups[k];
    Object.assign(directoryGroups, regroup);
  }
}

// id -> group
const groupOf = {};
for (const [g, ids] of Object.entries(directoryGroups)) {
  for (const id of ids) groupOf[id] = g;
}

// ---- B. Node Type Grouping ----
const nodeTypeGroups = {};
for (const n of fileNodes) {
  const t = n.type || 'file';
  if (!nodeTypeGroups[t]) nodeTypeGroups[t] = [];
  nodeTypeGroups[t].push(n.id);
}

// ---- C. Import Adjacency ----
const fanOut = {};
const fanIn = {};
for (const n of fileNodes) { fanOut[n.id] = 0; fanIn[n.id] = 0; }
const groupImportsFrom = {}; // group -> Set of groups it imports from
const groupImportedBy = {};
for (const g of Object.keys(directoryGroups)) {
  groupImportsFrom[g] = new Set();
  groupImportedBy[g] = new Set();
}
for (const e of importEdges) {
  if (fanOut[e.source] !== undefined) fanOut[e.source]++;
  if (fanIn[e.target] !== undefined) fanIn[e.target]++;
  const gs = groupOf[e.source];
  const gt = groupOf[e.target];
  if (gs && gt) {
    groupImportsFrom[gs].add(gt);
    groupImportedBy[gt].add(gs);
  }
}

// ---- D. Cross-Category Dependency ----
const crossCounts = {};
for (const e of allEdges) {
  const s = nodeById[e.source];
  const t = nodeById[e.target];
  if (!s || !t) continue;
  const key = `${s.type}->${t.type}::${e.type}`;
  crossCounts[key] = (crossCounts[key] || 0) + 1;
}
const crossCategoryEdges = Object.entries(crossCounts).map(([k, count]) => {
  const [types, edgeType] = k.split('::');
  const [fromType, toType] = types.split('->');
  return { fromType, toType, edgeType, count };
}).sort((a, b) => b.count - a.count);

// ---- E. Inter-Group Import Frequency ----
const interCounts = {};
for (const e of importEdges) {
  const gs = groupOf[e.source];
  const gt = groupOf[e.target];
  if (!gs || !gt) continue;
  const key = `${gs}::${gt}`;
  interCounts[key] = (interCounts[key] || 0) + 1;
}
const interGroupImports = Object.entries(interCounts).map(([k, count]) => {
  const [from, to] = k.split('::');
  return { from, to, count };
}).sort((a, b) => b.count - a.count);

// ---- F. Intra-Group Import Density ----
const intraGroupDensity = {};
for (const g of Object.keys(directoryGroups)) {
  let internal = 0, total = 0;
  for (const e of importEdges) {
    const gs = groupOf[e.source];
    const gt = groupOf[e.target];
    if (gs === g || gt === g) {
      total++;
      if (gs === g && gt === g) internal++;
    }
  }
  intraGroupDensity[g] = { internalEdges: internal, totalEdges: total, density: total ? internal / total : 0 };
}

// ---- G. Directory Pattern Matching ----
const DIR_PATTERNS = [
  [/^(routes|api|controllers|endpoints|handlers|routers|blueprints|serializers|controller)$/i, 'api'],
  [/^(services|core|lib|domain|logic|internal|composables|mailers|jobs|channels|signals)$/i, 'service'],
  [/^(models|db|data|persistence|repository|repositories|entities|entity|sql|database|schema|migrations)$/i, 'data'],
  [/^(components|views|pages|ui|layouts|screens|app)$/i, 'ui'],
  [/^(middleware|middlewares|plugins|interceptors|guards)$/i, 'middleware'],
  [/^(utils|util|helpers|common|shared|tools|pkg)$/i, 'utility'],
  [/^(config|configs|constants|const|env|settings|management|commands)$/i, 'config'],
  [/^(__tests__|test|tests|spec|specs|e2e)$/i, 'test'],
  [/^(types|interfaces|schemas|contracts|dtos|dto|request|response|validation)$/i, 'types'],
  [/^hooks$/i, 'hooks'],
  [/^(store|state|reducers|actions|slices)$/i, 'state'],
  [/^(assets|static|public)$/i, 'assets'],
  [/^(templatetags)$/i, 'utility'],
  [/^(cmd|bin)$/i, 'entry'],
  [/^(docs|documentation|wiki)$/i, 'documentation'],
  [/^(deploy|deployment|infra|infrastructure|k8s|kubernetes|helm|charts|terraform|tf|docker)$/i, 'infrastructure'],
  [/^(\.github|\.gitlab|\.circleci)$/i, 'ci-cd'],
  [/^(src\/main\/java)$/i, 'service'],
  [/^(src\/test\/java)$/i, 'test'],
  [/^(packages)$/i, 'service'],
  [/^(apps)$/i, 'service'],
];

function matchDir(name) {
  for (const [re, label] of DIR_PATTERNS) {
    if (re.test(name)) return label;
  }
  return null;
}

const patternMatches = {};
for (const g of Object.keys(directoryGroups)) {
  const m = matchDir(g);
  if (m) patternMatches[g] = m;
}

// File-level patterns -> collect per-group dominant file pattern
function filePattern(fp, name) {
  const base = name || (fp || '').split('/').pop() || '';
  if (/\.test\.|\.spec\.|test_.*\.py|.*_test\.go|.*Test\.java|.*_spec\.rb|.*Test\.php|.*Tests\.cs/i.test(base)) return 'test';
  if (/\.d\.ts$/i.test(base)) return 'types';
  if (/^(index\.(ts|js|tsx|jsx)|__init__\.py)$/i.test(base)) return 'entry';
  if (/^manage\.py$/i.test(base)) return 'entry';
  if (/^(wsgi|asgi)\.py$/i.test(base)) return 'config';
  if (/^main\.go$/i.test(base)) return 'entry';
  if (/^(main|lib)\.rs$/i.test(base)) return 'entry';
  if (/^(Application\.java|Program\.cs)$/i.test(base)) return 'entry';
  if (/^config\.ru$/i.test(base)) return 'entry';
  if (/^(Cargo\.toml|go\.mod|Gemfile|pom\.xml|build\.gradle|composer\.json)$/i.test(base)) return 'config';
  if (/^Dockerfile/i.test(base) || /^docker-compose\./i.test(base)) return 'infrastructure';
  if (/\.tf$|\.tfvars$/i.test(base)) return 'infrastructure';
  if (/^\.github\/workflows\//i.test(fp) || /^\.gitlab-ci\.yml$/i.test(base) || /^Jenkinsfile$/i.test(base)) return 'ci-cd';
  if (/\.sql$/i.test(base)) return 'data';
  if (/\.graphql$|\.gql$|\.proto$/i.test(base)) return 'types';
  if (/\.md$|\.rst$/i.test(base)) return 'documentation';
  if (/^Makefile$/i.test(base)) return 'infrastructure';
  if (/^middleware\.(ts|js)/i.test(base)) return 'middleware';
  return null;
}

// ---- H. Deployment Topology ----
const allPaths = fileNodes.map(n => n.filePath || '');
const hasDockerfile = allPaths.some(p => /(^|\/)Dockerfile(\.|$)/i.test(p));
const hasCompose = allPaths.some(p => /docker-compose.*\.ya?ml/i.test(p));
const hasK8s = allPaths.some(p => /(^|\/)(k8s|kubernetes|helm|charts)\//i.test(p));
const hasTerraform = allPaths.some(p => /\.tf$|\.tfvars$/i.test(p));
const hasCI = allPaths.some(p => /(\.github\/workflows\/|\.gitlab-ci\.yml|(^|\/)Jenkinsfile$)/i.test(p));
const infraFiles = fileNodes
  .filter(n => /Dockerfile|docker-compose|\.github\/workflows|\.gitlab-ci|Jenkinsfile|\.tf$|k8s\/|kubernetes\//i.test(n.filePath || ''))
  .map(n => n.filePath);
const deploymentTopology = { hasDockerfile, hasCompose, hasK8s, hasTerraform, hasCI, infraFiles };

// ---- I. Data Pipeline ----
const schemaFiles = fileNodes.filter(n => /\.(graphql|gql|proto|prisma)$/i.test(n.filePath || '') || n.type === 'schema').map(n => n.filePath);
const migrationFiles = fileNodes.filter(n => /migrations?\//i.test(n.filePath || '') && /\.sql$/i.test(n.filePath || '')).map(n => n.filePath);
const dataModelFiles = fileNodes.filter(n => /(^|\/)(models?|entities|entity|db|prisma)\//i.test(n.filePath || '')).map(n => n.filePath);
const apiHandlerFiles = fileNodes.filter(n => {
  const fp = n.filePath || '';
  const tags = n.tags || [];
  return /(^|\/)(routes?|controllers?|api|handlers?|routers?)\//i.test(fp) || tags.includes('api-handler');
}).map(n => n.filePath);
const dataPipeline = { schemaFiles, migrationFiles, dataModelFiles, apiHandlerFiles };

// ---- J. Documentation Coverage ----
const docGroups = new Set();
for (const n of fileNodes) {
  if (n.type === 'document' || /\.md$|\.rst$/i.test(n.filePath || '')) {
    const g = groupOf[n.id];
    if (g) docGroups.add(g);
  }
}
// README inside a directory counts for that group — already covered by grouping; also root docs
const totalGroups = Object.keys(directoryGroups).length;
const groupsWithDocs = [...docGroups].length;
const undocumentedGroups = Object.keys(directoryGroups).filter(g => !docGroups.has(g));
const docCoverage = { groupsWithDocs, totalGroups, coverageRatio: totalGroups ? groupsWithDocs / totalGroups : 0, undocumentedGroups };

// ---- K. Dependency Direction ----
const dependencyDirection = [];
for (const { from, to, count } of interGroupImports) {
  if (from === to) continue;
  const rev = interCounts[`${to}::${from}`] || 0;
  if (count > rev) dependencyDirection.push({ dependent: from, dependsOn: to });
}
dependencyDirection.sort((a, b) => a.dependent.localeCompare(b.dependent));

// ---- fileStats ----
const nodeTypeCounts = {};
for (const [t, ids] of Object.entries(nodeTypeGroups)) nodeTypeCounts[t] = ids.length;
const filesPerGroup = {};
for (const [g, ids] of Object.entries(directoryGroups)) filesPerGroup[g] = ids.length;

const output = {
  scriptCompleted: true,
  directoryGroups,
  nodeTypeGroups,
  crossCategoryEdges,
  interGroupImports,
  intraGroupDensity,
  patternMatches,
  deploymentTopology,
  dataPipeline,
  docCoverage,
  dependencyDirection,
  fileStats: {
    totalFileNodes: fileNodes.length,
    filesPerGroup,
    nodeTypeCounts,
  },
  fileFanIn: fanIn,
  fileFanOut: fanOut,
};

try {
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
} catch (e) {
  console.error('Failed to write output: ' + e.message);
  process.exit(1);
}
process.exit(0);
