"""Normalize retained official downloads. Python standard library only; no invented rows.
Run: python scripts/ingest-budget.py [--fetch]
"""
from pathlib import Path
import json, re, zipfile, hashlib, urllib.request, xml.etree.ElementTree as ET
from html.parser import HTMLParser
import sys

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data/budget/raw'
SOURCES = {
 'des-2020-21.xlsx': 'https://www.desagri.gov.in/wp-content/uploads/2023/04/Crop-year-wise-2020-21-2.xlsx',
 'des-2021-22.xlsx': 'https://www.desagri.gov.in/wp-content/uploads/2023/06/CS-Consolidated-Crop-year-wise-2021-22-4.xlsx',
 'kerala-2023-24.html': 'https://ecostat.kerala.gov.in/publication-detail/report-on-cost-of-cultivation-of-important-crops-in-kerala-2023-24',
}
if '--fetch' in sys.argv:
 for name, url in SOURCES.items():
  # Normal TLS verification is required. Use retained, hashed downloads if unavailable.
  data = urllib.request.urlopen(url, timeout=45).read()
  (RAW / name).write_bytes(data)

N = {'x':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def workbook(path):
 with zipfile.ZipFile(path) as z:
  strings = [''.join(t.itertext()) for t in ET.fromstring(z.read('xl/sharedStrings.xml'))]
  rels = {r.attrib['Id']:r.attrib['Target'] for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
  for sheet in ET.fromstring(z.read('xl/workbook.xml')).findall('x:sheets/x:sheet', N):
   rid = sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
   target = rels[rid].lstrip('/')
   if not target.startswith('xl/'): target = 'xl/' + target
   rows = {}
   for row in ET.fromstring(z.read(target)).findall('x:sheetData/x:row', N):
    vals = {}
    for c in row:
     v = c.find('x:v', N)
     if v is not None:
      vals[re.sub(r'\d', '', c.attrib['r'])] = strings[int(v.text)] if c.attrib.get('t') == 's' else v.text
    rows[int(row.attrib['r'])] = vals
   yield sheet.attrib['name'], rows

crop_ids = dict(zip(['Paddy','Maize','Jowar','Bajra','Ragi','Wheat','Barley','Arhar','Moong','Urad','Gram','Lentil','Groundnut','Soyabean','Sunflower','Sesamum','R&M','Nigerseed','Safflower','Cotton','Onion','Potato','Sugarcane','Jute'], ['paddy','maize','sorghum','pearl-millet','finger-millet','wheat','barley','pigeon-pea','green-gram','black-gram','chickpea','lentil','groundnut','soybean','sunflower','sesame','rapeseed-mustard','niger','safflower','cotton','onion','potato','sugarcane','jute']))
state_aliases = {'Maharastra':'Maharashtra', 'Orissa':'Odisha', 'Chattisgarh':'Chhattisgarh', 'Uttrakhand':'Uttarakhand', 'Tamilnadu':'Tamil Nadu'}
records = []
skipped = []
def number(rows, row, col):
 try: return round(float(rows[row][col]), 5)
 except (KeyError, ValueError): return None
for data_year in ['2020-21','2021-22']:
 for sheet, rows in workbook(RAW / f'des-{data_year}.xlsx'):
  sheet_key = re.sub(r'\s+', '', sheet)
  if sheet_key not in crop_ids:
   skipped.append({'sheet':sheet,'reason':'Coconut age groups and nuts need separate reviewed template; not treated as quintals.'}); continue
  # Fail closed when source layout changes.
  concept_rows={concept:next(r for r,v in rows.items() if v.get('C')==concept) for concept in ['A2','A2+FL','C2']}
  yield_row = next(r for r,v in rows.items() if 'Derived Yield' in v.get('B',''))
  assert 'Qtl.' in rows[yield_row]['B'], sheet
  for col, original_state in rows[4].items():
   if col in ['A','B','C'] or not original_state.strip(): continue
   state = state_aliases.get(original_state.strip(), original_state.strip())
   cost = number(rows,concept_rows['A2'],col)
   if cost is None or cost <= 0: continue
   record = dict(id=f'des-{data_year}:{sheet}:{col}', cropId=crop_ids[sheet_key], variety=None, state=state, district=None,
    season='unspecified', irrigation='unspecified', method='unspecified', dataYear=data_year, publicationDate=None,
    retrievedAt='2026-11-06', source='DES, DA&FW', url=SOURCES[f'des-{data_year}.xlsx'], sourceRecord=f"{sheet}!{col}{concept_rows['A2']}",
    originalUnits={'currency':'INR','area':'hectare','production':'quintal','time':'crop cycle'},
    valueType='observed-aggregate', costConcept='A2', costPerHectare=cost,
    a2FamilyLabour=number(rows,concept_rows['A2+FL'],col), comprehensiveCost=number(rows,concept_rows['C2'],col),
    yieldQuintalPerHectare=number(rows,yield_row,col),
    includes=['paid costs in cash and kind','owned inputs valued by survey','depreciation','working capital interest','leased land rent'],
    excludes=['imputed family labour','rental value of owned land','interest on owned fixed capital'],
    components=[])
   op_row=next(r for r,v in rows.items() if v.get('B','').strip()=='Operational Cost')
   for row in range(op_row+1,op_row+26):
    label=rows.get(row,{}).get('B',''); sub=rows.get(row,{}).get('C','')
    val=number(rows,row,col)
    if val is not None: record['components'].append({'sourceRow':row,'label':label,'sub':sub,'value':val})
   # Disjoint A2 ledger. Operation-specific land prep / harvest are embedded in
   # labour and machinery, so they must not be invented or added again.
   offsets={'Labour':[2,3],'Machinery and fuel':[5,6,8,9],'Seed':[11],'Fertilizer':[12,13],'Pesticides':[15],'Irrigation':[16],'Other':[17,18,22,23,24],'Financing costs':[19]}
   ledger={k:round(sum(number(rows,op_row+n,col) or 0 for n in ns),5) for k,ns in offsets.items()}
   residual=round(cost-sum(ledger.values()),5)
   if abs(residual)<=2:
    ledger['Other']=round(ledger['Other']+residual,5)
    record['a2Breakdown']=ledger
    record['roundingResidual']=residual
   # Duplicate columns in the published Paddy sheet are retained in raw, deduplicated by key.
   existing=next((r for r in records if r['cropId']==record['cropId'] and r['state']==state and r['dataYear']==data_year),None)
   if existing:
    assert existing['costPerHectare']==cost, f'Conflicting source duplicate {sheet} {state}'
    continue
   records.append(record)
class Text(HTMLParser):
 def __init__(self): super().__init__(); self.parts=[]
 def handle_data(self,data): self.parts.append(data)
p=Text();p.feed((RAW/'kerala-2023-24.html').read_text(encoding='utf8'))
txt=' '.join(p.parts)
section=txt[txt.rfind('A5.1 Cropwise timeseries data'):]; section=section[:section.find('A5.2')]
section=re.sub(r'\b26[456]\b',' ',section)
pattern=r'([A-Za-z\s-]+?)\s+((?:\d+\s+){9}\d+)'
names={'Paddy':'paddy','Coconut':'coconut','Arecanut':'arecanut','Tapioca':'cassava','Banana':'banana','Pepper':'black-pepper','Ginger':'ginger','Turmeric':'turmeric','Pineapple':'pineapple','Bittergourd':'bitter-gourd','Cowpea':'cowpea','Cardamom':'cardamom','Ash gourd':'ash-gourd','Cucumber':'cucumber','Snakegourd':'snake-gourd','Ladiesfinger':'okra','Cabbage':'cabbage','Tomato':'tomato','Beans':'beans'}
series=[]
for match in re.finditer(pattern,section):
 label=' '.join(match[1].split()).strip(); season='annual'
 if '-' in label: season,label=label.split('-',1);season=season.strip().lower();label=label.strip()
 if label not in names: continue
 for i, value in enumerate(map(int,match[2].split())):
  if value==0: continue # source placeholders are missing observations
  year=f'{2014+i}-{str(2015+i)[-2:]}'
  record=dict(id=f'kerala:{names[label]}:{season}:{year}',cropId=names[label],variety=None,state='Kerala',district=None,season=season,irrigation='unspecified',method='unspecified',dataYear=year,publicationDate='2026-02-25',retrievedAt='2026-11-06',source='Kerala DES cultivation survey',url=SOURCES['kerala-2023-24.html'],sourceRecord=f'A5.1:{label}:{season}:{year}',originalUnits={'currency':'INR','area':'hectare','production':None,'time':'year' if season=='annual' else 'season'},valueType='observed-aggregate',costConcept='Kerala Cost A',costPerHectare=value,includes=['hired labour','inputs','repairs','tax and irrigation cess','working capital interest','other expenses'],excludes=['imputed household labour','interest on land value','interest on fixed capital'],components=[])
  series.append(record)
assert len(series)>180, len(series)
records += series
# Reviewed district tables in the same retained official HTML transcript. The
# headings explicitly specify INR/hectare, Cost A and three agricultural years.
district_names=['Thiruvananthapuram','Kollam','Pathanamthitta','Alappuzha','Kottayam','Idukki','Ernakulam','Thrissur','Palakkad','Malappuram','Kozhikode','Wayanad','Kannur','Kasargod']
for index,season,expected in [(1,'autumn',13),(2,'winter',14),(3,'summer',14)]:
 table=f'2.1.{index}.9'
 heading=re.search(r'Table\.?\s*'+re.escape(table)+r':',txt)
 assert heading, table
 stop=txt.index(f'Figure 2.1.{index}.5',heading.end())
 section=' '.join(txt[heading.start():stop].split())
 assert 'Per Hectare' in section and '2021-22' in section and '2023-24' in section and re.search(r'Cost A',section,re.I),table
 found=list(re.finditer(r'\b('+'|'.join(district_names)+r')\s+(\d+)\s+(\d+)\s+(\d+)\b',section))
 assert len(found)==expected and len({m[1] for m in found})==expected,(table,len(found))
 for match in found:
  district='Kasaragod' if match[1]=='Kasargod' else match[1]
  for offset,year in enumerate(['2021-22','2022-23','2023-24']):
   value=int(match[offset+2]);assert value>0
   template=next(r for r in series if r['cropId']=='paddy' and r['season']==season and r['dataYear']==year)
   row=dict(template,id=f'kerala-district:paddy:{season}:{district}:{year}',district=district,costPerHectare=value,sourceRecord=f'Table {table}:{match[1]}:{year}')
   records.append(row)
for r in records:
 r['methodology']='Published cultivation survey '+('district' if r['district'] else 'state')+' aggregate; not individual farmer outcomes.'
 r['normalizedUnits']={'cost':'INR/hectare','yield':'quintal/hectare' if r.get('yieldQuintalPerHectare') is not None else None,'time':r['originalUnits']['time']}
 r['normalization']={'cost':'Source INR/hectare unchanged','yield':'Source derived quintals/hectare unchanged' if r.get('yieldQuintalPerHectare') is not None else None}
assert len({r['id'] for r in records})==len(records)
for r in records:
 assert r['costPerHectare']>0 and r['state'] and r['sourceRecord'] and r['dataYear']
out=ROOT/'src/lib/data';out.mkdir(exist_ok=True)
(out/'budget-references.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
manifest={'version':'2026-12-01.2','files':{name:{'url':url,'sha256':hashlib.sha256((RAW/name).read_bytes()).hexdigest()} for name,url in SOURCES.items()},'records':len(records),'skipped':skipped,'license':'Public official statistical tables with attribution; no explicit open redistribution license found. Raw retained for audit, no blanket GODL assumption.','transportNote':'Initial DES host failed TLS verification; retained workbook obtained from official www host with diagnostic certificate verification disabled; identical bytes also returned over official HTTP. Re-fetch defaults to verified TLS. Review hash against official download before external redistribution.'}
(ROOT/'data/budget/manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
latest={}
for r in records:
 key=(r['cropId'],r['state'],r['season'],r['irrigation'],r['method'],r['costConcept'],r['district'] or '',r['variety'] or '')
 if key not in latest or r['dataYear']>latest[key]['dataYear']:latest[key]=r
report=['# Numerical reference coverage','',f'{len(records)} records; {len(latest)} latest crop/state/season/system/concept cells. Retrieval 2026-11-06.','', '| Crop | State | District | Season | Irrigation / method | Year | Age at 2026-12-01 (years) | Cost concept | INR/ha |','|---|---|---|---|---|---|---|---|---|']
for key,r in sorted(latest.items()):report.append(f"| {r['cropId']} | {r['state']} | {r['district'] or 'state aggregate'} | {r['season']} | unspecified / unspecified | {r['dataYear']} | {2026-int(r['dataYear'][:4])} | {r['costConcept']} | {r['costPerHectare']} |")
(ROOT/'docs/BUDGET_COVERAGE.md').write_text('\n'.join(report)+'\n')
catalogue=json.loads((out/'crop-catalogue.json').read_text(encoding='utf8'))
region_text=(ROOT/'src/lib/india-regions.ts').read_text(encoding='utf8')
states=re.findall(r"'([^']+)'",region_text.split('export const indiaRegions = [',1)[1].split('] as const',1)[0])
matrix={'version':'2026-12-01.2','retrievedAt':'2026-11-06','generatedFrom':'retained source tables; no fresh retrieval claimed','catalogueCount':len(catalogue),'regionCount':len(states),'referenceCount':len(records),'asOfDate':'2026-12-01','ageDefinition':'as-of calendar year minus agricultural start year; not elapsed publication age','latestCells':[dict(r,ageYears=2026-int(r['dataYear'][:4])) for r in latest.values()],'gaps':[]}
for crop in catalogue:
 for state in states:
  if not any(r['cropId']==crop['id'] and r['state']==state for r in latest.values()):
   matrix['gaps'].append({'cropId':crop['id'],'state':state,'status':'farmer-input-required'})
(ROOT/'data/budget/coverage-matrix.json').write_text(json.dumps(matrix,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
covered_states={r['state'] for r in latest.values()}
covered_crops={r['cropId'] for r in latest.values()}
yield_cells=sum('yieldQuintalPerHectare' in r for r in latest.values())
report += ['', '## Actual automatic fields and gaps', '', f'{yield_cells} latest cells include historical derived yield; {len(latest)-yield_cells} supply cost only. No cell supplies a future selling-price assumption. All 36 states/UTs are selectable, but only {len(covered_states)} have ingested numeric expense references.', '', 'States/UTs without numerical references: '+', '.join(s for s in states if s not in covered_states)+'.', '', 'Catalogue crops without numerical references: '+', '.join(c['canonicalName'] for c in catalogue if c['id'] not in covered_crops)+'.', '', 'District Cost A is available for Kerala paddy only: 13 autumn and 14 winter/summer districts. Other records are state aggregates. No variety-specific, irrigation-specific or method-specific estimate is claimed. Unknown seasons are disclosed. Flowers, fodder and medicinal/aromatic identities remain farmer-input budgeting paths.', '', 'Machine-readable cells, provenance, normalized units and all catalogue/state gaps: `data/budget/coverage-matrix.json`. Retrieval remains 2026-11-06; regeneration is not a fresh source observation.']
(ROOT/'docs/BUDGET_COVERAGE.md').write_text('\n'.join(report)+'\n',encoding='utf8')

print(json.dumps({'records':len(records),'latestCells':len(latest),'crops':len({r['cropId'] for r in records}),'states':sorted({r['state'] for r in records})}))
