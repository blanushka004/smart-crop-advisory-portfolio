const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const catalog = new Set([
  ...require('./translation-catalog.cjs').keys(),
  ...Object.keys(require('../src/lib/locales/en.json')),
]);
const roots = ['src/app', 'src/components/features', 'src/components/layout'];
const files = [];
function walk(root) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const target = path.join(root, entry.name);
    if (entry.isDirectory()) walk(target);
    else if (/\.tsx?$/.test(entry.name)) files.push(target);
  }
}
roots.forEach(walk);
files.push('src/components/FirebaseErrorListener.tsx');
const findings = [];
function ancestor(node, predicate) {
  for (let current = node.parent; current; current = current.parent) if (predicate(current)) return current;
}
for (const file of files) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const value = node.text;
      const call = ancestor(node, ts.isCallExpression);
      const translated = call?.expression.getText(source) === 't';
      const translatedAtDisplayBoundary = catalog.has(value);
      const jsxAttribute = ancestor(node, ts.isJsxAttribute);
      const ignoredAttribute = jsxAttribute && ['className','id','name','type','sizes','variant','size','href','rel','target','role','lang','value','key','accept','htmlFor'].includes(jsxAttribute.name.text);
      const importPath = ts.isImportDeclaration(node.parent);
      const objectKey = ts.isPropertyAssignment(node.parent) && node.parent.name === node;
      const codeToken = /^(?:[a-z0-9_-]+|\.\.\.|GET|POST|PATCH|DELETE|planned|reference_only|assistant|user|model)$/i.test(value);
      const implementationOnly = /^(?:use client|use server|https?:\/\/|\.\.\/|@\/|(?:advice|chat|diagnosis|tts|genkit|weather)\.|(?:bg|text|border)-|\d+ .*rgba\()/i.test(value)
        || Boolean(ancestor(node, ts.isThrowStatement))
        || file.replaceAll('\\', '/') === 'src/app/layout.tsx';
      if (!translated && !translatedAtDisplayBoundary && !implementationOnly && !ignoredAttribute && !importPath && !objectKey && !codeToken && /[A-Za-z]{3}/.test(value) && /\s|[.!?]/.test(value)) {
        findings.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, text: value });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
console.log(JSON.stringify(findings, null, 2));
if (findings.length) process.exitCode = 1;
