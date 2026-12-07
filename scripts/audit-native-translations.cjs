const fs = require('node:fs');
const en = JSON.parse(fs.readFileSync('src/lib/locales/en.json', 'utf8'));
const ranges = {
  hi: /[\u0900-\u097f]/, te: /[\u0c00-\u0c7f]/, ta: /[\u0b80-\u0bff]/,
  kn: /[\u0c80-\u0cff]/, ml: /[\u0d00-\u0d7f]/, mr: /[\u0900-\u097f]/,
  gu: /[\u0a80-\u0aff]/, bn: /[\u0980-\u09ff]/, pa: /[\u0a00-\u0a7f]/,
  or: /[\u0b00-\u0b7f]/,
};
const technical = /^(?:ppm|kg\/ha|mm|km\/h|ROI|pH|INR|JPEG|PNG|WebP|AI|UV|RIFF|WAVE)$/i;
const allowedLatin = /(?:\d+MB|Open-Meteo|Hybrid-X2|e-NAM|AGMARKNET|kg\/ha|km\/h|\b(?:APEDA|APMC|FPO|API|INR|ROI|JPEG|PNG|WebP|MB|Firebase|Firestore|ppm|mm|UV|Qtl|AI|GPS|BCP|RIFF|WAVE|pH|SA|BI|FAQ|MSP|FCI)\b)/gi;
const report = {};
for (const [code, script] of Object.entries(ranges)) {
  const dictionary = JSON.parse(fs.readFileSync(`src/lib/locales/${code}.json`, 'utf8'));
  const proseKeys = Object.keys(en).filter(key => /[A-Za-z]{3}/.test(key));
  report[code] = {
    unchangedEnglish: proseKeys.filter(key => dictionary[key] === en[key] && !technical.test(dictionary[key])),
    missingNativeScript: proseKeys.filter(key => !script.test(dictionary[key]) && !technical.test(dictionary[key])),
    unexpectedLatin: proseKeys.filter(key => /[A-Za-z]{2,}/.test(dictionary[key].replace(/\{[^}]+\}/g, '').replace(allowedLatin, ''))),
  };
}
const failed = Object.values(report).some(item => item.unchangedEnglish.length || item.missingNativeScript.length || item.unexpectedLatin.length);
if (require.main === module) {
  console.log(JSON.stringify(report, null, 2));
  if (failed) process.exitCode = 1;
}
module.exports = { ranges, technical, allowedLatin, report };
