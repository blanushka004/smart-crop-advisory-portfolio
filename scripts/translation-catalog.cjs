const fs=require('node:fs'), path=require('node:path'), ts=require('typescript');
function files(dir) {return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?files(path.join(dir,d.name)):/\.tsx?$/.test(d.name)?[path.join(dir,d.name)]:[]);}
function keys() {
 const out=new Set(['Translation unavailable. Please retry.', 'Stop', 'Play advice', 'Crop', 'Full Name', 'Variety (Optional)', 'Sowing Date', 'Total Land', 'Temperature', 'No verified live market or buyer feed is connected.', 'Sign-in failed. Enable Anonymous Authentication and authorize this domain in your Firebase project, then reload.', 'Weather service is unavailable. Please retry.', 'AI advice based on the displayed forecast; check actual field conditions.', 'General precautions in English; AI advice/translation is unavailable.', 'Inspect {0} for fungal symptoms and clear drainage.', 'Recorded soil: {0}; local soil-test interpretation is still needed.', 'Farmer-provided seasonal rainfall assumption: {0} mm, not a forecast.']);
 for(const file of files('src')) {
  if(file.includes('translations')||file.includes('languages'))continue;
  const ast=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
  function walk(n) {
   if(ts.isCallExpression(n)&&n.expression.getText(ast)==='t') {
    function literals(c) {if(ts.isStringLiteral(c))out.add(c.text);else ts.forEachChild(c,literals);}
    if(n.arguments[0])literals(n.arguments[0]);
   }
   // Reference assumptions and safe error strings are translated at the display boundary.
   if((file.includes('lib'+path.sep+'farmer')||file.includes('lib'+path.sep+'weather')||file.endsWith('actions.ts')||file.includes('business-insights')) && ts.isStringLiteral(n)&&/[A-Za-z]+\s[A-Za-z]+/.test(n.text)&&!n.text.startsWith('@/'))out.add(n.text);
   ts.forEachChild(n,walk);
  }walk(ast);
 }
 for(const s of ['low','medium','moderate','high','optimal','acidic','neutral','alkaline','unknown','none','acre','hectare','quintal','ppm','kg/ha','mm','km/h','Seed','Land preparation','Fertilizer','Labour','Irrigation','Pesticides','Harvesting','Transport','Other','Rice','Paddy','Maize','Wheat','Cotton','Planned','Sown','Growing','Harvest ready','Harvested','Completed','Clear','Sunny','Partly Cloudy','Clouds','Rain','Drizzle','Thunderstorm','Mist','Haze','Fog','Snow','Unknown','Nitrogen (N)','Phosphorus (P)','Potassium (K)','pH Level','Soil type','Irrigation availability (e.g. rainfed, canal)','Previous crops (comma separated)','Available budget (INR, optional)','Expected seasonal rainfall (mm, optional)','Farm village / district','Close','Toggle Sidebar','Previous slide','Next slide','More','Previous','Next','More pages','Go to previous page','Go to next page'])out.add(s);
 for(const id of JSON.parse(fs.readFileSync('ml/classes.json','utf8')))out.add(id.replaceAll('___', ': ').replaceAll('_', ' '));
 return [...out].filter(key => /[A-Za-z]/.test(key) && !/^(?:bg-|text-|border-|use server$|@\/)/.test(key)).sort();
}
if(require.main===module){fs.mkdirSync('src/lib/locales',{recursive:true});const list=keys();fs.writeFileSync('src/lib/locales/en.json',JSON.stringify(Object.fromEntries(list.map(k=>[k,k])),null,2)+'\n');console.log('English catalog keys:',list.length);}
module.exports={keys,files};
