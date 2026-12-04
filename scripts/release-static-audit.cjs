const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sourceRoot = path.join(root, 'src');
const extensions = new Set(['.ts', '.tsx', '.js', '.jsx']);
const findings = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (extensions.has(path.extname(entry.name))) inspect(absolute);
  }
}

function inspect(file) {
  const relative = path.relative(root, file).replaceAll('\\', '/');
  const text = fs.readFileSync(file, 'utf8');
  const rules = [
    ['hardcoded demo farmer name', /\bAnu\b/g],
    ['shared browser chat key', /(?:localStorage|sessionStorage)\.(?:getItem|setItem)\(\s*['"]chatHistory['"]/g],
    ['visible legacy assistant mode', />\s*(?:Profit Guidance|Eco Status|General Mode|Personal Mode)\s*</g],
    ['unfinished release marker', /\b(?:TODO|FIXME|HACK)\b/g],
  ];
  for (const [label, pattern] of rules) {
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split(/\r?\n/).length;
      findings.push(`${relative}:${line} ${label}`);
    }
  }
}

walk(sourceRoot);
if (findings.length) {
  console.error('Release static audit failed:\n' + findings.join('\n'));
  process.exit(1);
}
console.log('Release static audit passed: no demo name, shared chat key, visible legacy mode, or unfinished marker in src/.');
