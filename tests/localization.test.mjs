import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { languages } from '../src/lib/languages.ts';
import catalog from '../scripts/translation-catalog.cjs';
import { localizedLabel } from '../src/lib/localized-label.ts';
import nativeAudit from '../scripts/audit-native-translations.cjs';
const root=new URL('../src/lib/locales/',import.meta.url);
const en=JSON.parse(fs.readFileSync(new URL('en.json',root),'utf8'));
test('all supported languages have identical, nonempty translation key sets and placeholders',()=>{
 const failures=[];
 for(const lang of languages){
  const dict=JSON.parse(fs.readFileSync(new URL(lang.code+'.json',root),'utf8'));
  const missing=Object.keys(en).filter(k=>typeof dict[k]!=='string'||!dict[k].trim());
  const extra=Object.keys(dict).filter(k=>!(k in en));
  const placeholders=Object.keys(en).filter(k=>JSON.stringify((k.match(/\{[^}]+\}/g)||[]).sort())!==JSON.stringify((dict[k]?.match(/\{[^}]+\}/g)||[]).sort()));
  if(missing.length||extra.length||placeholders.length)failures.push({language:lang.code,missing,extra,placeholders});
 }
 assert.deepEqual(failures,[]);
});
test('nontechnical localized copy uses each language native script and does not equal English',()=>{
 for (const lang of languages.filter(item => item.code !== 'en')) {
  const dict=JSON.parse(fs.readFileSync(new URL(lang.code+'.json',root),'utf8'));
  for (const key of Object.keys(en).filter(key => /[A-Za-z]{3}/.test(key))) {
   if (nativeAudit.technical.test(dict[key])) continue;
   assert.notEqual(dict[key], en[key], `${lang.code}: ${key}`);
   assert.match(dict[key], nativeAudit.ranges[lang.code], `${lang.code}: ${key}`);
  }
 }
});
test('native dictionaries contain no unexplained English prose fragments',()=>{
 for (const [code, report] of Object.entries(nativeAudit.report)) {
  assert.deepEqual(report.unexpectedLatin, [], `${code}: ${report.unexpectedLatin.join(', ')}`);
 }
});
test('English catalog includes every statically referenced translation key',()=>{
 assert.deepEqual(catalog.keys().filter(key=>!en[key]),[]);
});
test('farmer UI contains no raw English JSX text or literal accessibility/placeholder text',()=>{
 const findings=[];
 for(const file of catalog.files('src').filter(f=>f.endsWith('.tsx'))){
  const ast=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
  function visit(n){
   if(ts.isJsxText(n)&&/[A-Za-z]/.test(n.text))findings.push(file+': '+n.text.trim());
   if(ts.isJsxAttribute(n)&&['alt','title','placeholder','aria-label'].includes(n.name.text)&&n.initializer&&ts.isStringLiteral(n.initializer)&&/[A-Za-z]/.test(n.initializer.text))findings.push(file+': '+n.initializer.text);
   ts.forEachChild(n,visit);
  }visit(ast);
 }
 assert.deepEqual(findings,[]);
});
test('canonical crop labels translate without modifying unrecognized entered names',()=>{
 assert.equal(localizedLabel('Wheat',key=>({Wheat:'గోధుమ'}[key]||key)),'గోధుమ');
 assert.equal(localizedLabel('My own variety',()=>{throw Error('must preserve');}),'My own variety');
});
