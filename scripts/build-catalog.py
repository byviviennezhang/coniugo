#!/usr/bin/env python3
"""Rebuild Coniugo's checked catalog from a pinned, attributed dictionary extract."""
import concurrent.futures, gzip, hashlib, html, json, re, sys, time, unicodedata, urllib.error, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
COMMIT='219257391a0e72250c472ce1559bbc188c1b8d50'
UPSTREAM='https://github.com/ian-hamlin/verb-data'
BASE=f'https://raw.githubusercontent.com/ian-hamlin/verb-data/{COMMIT}/json/italian/content'
CACHE=ROOT/'private/catalog-source/upstream'
SOURCE=ROOT/'data/catalog-source.json.gz'
OVERRIDE_FILE=ROOT/'data/catalog-overrides.json'
OVERRIDES=json.loads(OVERRIDE_FILE.read_text())
PEOPLE=['s1','s2','s3','p1','p2','p3']
GROUPS={'presente':'indicative/present','imperfetto':'indicative/imperfect','futuro':'indicative/future','condizionale':'conditional/present','congiuntivo':'subjunctive/present','imperativo':'imperative'}
LEGACY=['essere','avere','parlare','credere','partire','finire','andare','fare','stare','dare','dire','venire','potere','volere','dovere','sapere','vedere','prendere','leggere','scrivere','mangiare','bere','capire','uscire','mettere','aprire','conoscere','chiedere','perdere','rispondere','vivere','imparare','dormire','tornare','arrivare','svegliarsi']

def clean(value):
    value=html.unescape(re.sub(r'<[^>]+>','',str(value)))
    value=re.sub(r'\[[^\]]*\]','',value)
    return re.sub(r'\s+',' ',value).strip()
def written(value):
    def word(m):
        s=m.group();return ''.join(c for c in unicodedata.normalize('NFD',s[:-1]) if not unicodedata.combining(c))+s[-1]
    return re.sub(r'[^\W\d_]+',word,clean(value),flags=re.UNICODE).replace('’',"'")
def variants(value,command=False):
    value=written(value)
    parts=re.split(r'\s*(?:,|/|;|\s+-\s+|\bor\b)\s*',value)
    result=[]
    for p in parts:
        if not p or p in ['—','–','-'] or p.startswith('non ') or re.search(r'[()[\]{}*0-9]',p):continue
        if not re.fullmatch(r"[a-zàèéìòù' ]+",p):continue
        if p not in result:result.append(p)
    return result
def read_selection():
    return list(dict.fromkeys(x.strip() for x in (ROOT/'data/catalog-selection.txt').read_text().splitlines() if x.strip() and not x.startswith('#')))
def fetch_one(v):
    target=CACHE/(v+'.json')
    if target.exists():return v,json.loads(target.read_text()),None
    req=urllib.request.Request(f'{BASE}/{v[0]}/{v}.json',headers={'User-Agent':'Coniugo/1.3 (personal Italian study; github.com/byviviennezhang/coniugo)'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req,timeout=25) as r:raw=r.read()
            data=json.loads(raw);target.write_bytes(raw)
            return v,data,None
        except urllib.error.HTTPError as e:
            if e.code==404:return v,None,'not present in pinned source'
            if attempt==2:return v,None,'upstream HTTP '+str(e.code)
        except Exception as e:
            if attempt==2:return v,None,type(e).__name__
        time.sleep(attempt+1)
def compile_verb(v,d):
    if d.get('word')!=v:raise ValueError('headword mismatch')
    if d.get('tableIndex',0)!=OVERRIDES.get(v,{}).get('tableIndex',0):raise ValueError('table override requires refresh')
    rows=d.get('conjugations') or []
    forms={}
    for key,group in GROUPS.items():
        matched=[r for r in rows if r.get('group')==group]
        cells=[]
        for i,person in enumerate(PEOPLE):
            choices=[r for r in matched if r.get('form','').split('-')[0]==person]
            vals=[]
            for row in choices:
                for val in variants(row.get('value',''),key=='imperativo'):
                    if val not in vals:vals.append(val)
            cells.append(' / '.join(vals) or None)
        if key=='imperativo':cells[0]=None
        forms[key]=cells
    aux_text=' '.join(written(r.get('value','')) for r in rows if r.get('group')=='auxiliaryverb').lower()
    auxiliaries=list(dict.fromkeys(re.findall(r'\b(?:avere|essere)\b',aux_text)))
    reflexive=v.endswith('si')
    pp=[]
    for row in rows:
        if row.get('group')=='pastparticiple':
            for part in variants(row.get('value','')):
                if reflexive and part.endswith('si'):part=part[:-2]
                if re.fullmatch(r'[a-zàèéìòù]+o',part) and part not in pp:pp.append(part)
    # Missing/ambiguous compound data stays empty; never invent a conjugation.
    if not pp or (reflexive and auxiliaries!=['essere']) or re.search(r'(?:sela|cela|sene|cene|rla|rlo|rle|rli|rne|rci|rvi)$',v):auxiliaries=[]
    definitions=[clean(str(x).split('\n')[0]) for x in d.get('definitions',[]) if not re.search(r'\b(?:archaic|obsolete|dated|dialectal|alternative spelling|alternative form|misspelling)\b',x,re.I)]
    definitions=[re.sub(r'\([^)]*\)\s*','',x).strip() for x in definitions]
    gloss=next((x for x in definitions if x.lower().startswith('to ')),None)
    if gloss is None:
        gloss=next((clean(str(x).split('\n')[0]) for x in d.get('definitions',[]) if clean(x)),v)
        gloss=re.sub(r'\([^)]*\)\s*','',gloss).strip()
    if gloss.lower().startswith('to '):gloss=gloss[3:]
    gloss=gloss.split(' ― ')[0]
    gloss=re.split(r'\s*[.;\n]\s*',gloss)[0]
    if len(gloss)>95:gloss=gloss.split(',')[0]
    if len(gloss)>120:gloss=gloss[:116].rsplit(' ',1)[0]+'…'
    if not gloss:gloss='See dictionary'
    lemma=v[:-2]+'e' if reflexive else v
    group=lemma[-3:] if lemma[-3:] in ['are','ere','ire'] else 'ere'
    stem=lemma[:-3]
    endings={'are':['o','i','a','iamo','ate','ano'],'ere':['o','i','e','iamo','ete','ono'],'ire':['o','i','e','iamo','ite','ono']}[group]
    regular=[]
    for ending in endings:
        base=stem
        if group=='are' and base.endswith(('c','g')) and ending.startswith(('i','e')):base+='h'
        if base.endswith('i') and ending.startswith('i'):ending=ending[1:]
        regular.append(base+ending)
    if reflexive:regular=[p+' '+f for p,f in zip(['mi','ti','si','ci','vi','si'],regular)]
    usage=next((label for pattern,label in [(r'\bobsolete\b','Obsolete'),(r'\barchaic\b','Archaic'),(r'\bdialectal\b','Dialectal'),(r'\balternative (?:form|spelling)\b','Variant'),(r'\bapocopic\b','Short form')] if re.search(pattern,' '.join(d.get('definitions',[])[:1]),re.I)),None)
    return {'id':v,'en':gloss,'group':group,'aux':' / '.join(auxiliaries),'reflexive':reflexive,'participle':' / '.join(pp),'forms':forms,'irregular':forms['presente']!=regular,'source':d.get('url') or 'https://en.wiktionary.org/wiki/'+v+'#Italian',**({'usage':usage} if usage else {})}

selection=read_selection()
if '--fetch' in sys.argv:
    CACHE.mkdir(parents=True,exist_ok=True);raw={};failures={}
    todo=[v for v in selection if v not in LEGACY]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for n,(v,d,error) in enumerate(pool.map(fetch_one,todo),1):
            if d:raw[v]=d
            else:failures[v]=error
            if n%100==0:print(f'Downloaded {n}/{len(todo)} dictionary entries',flush=True)
    seed=ROOT/'private/catalog-source/seed-source.json.gz'
    with gzip.GzipFile(filename=str(seed),mode='wb',mtime=0) as f:f.write(json.dumps({'upstream':UPSTREAM,'commit':COMMIT,'entries':raw,'unavailable':failures},ensure_ascii=False,sort_keys=True).encode())
    print('Seed saved. Next: python3 scripts/refresh-catalog.py, then python3 scripts/build-catalog.py',flush=True)
    sys.exit(0)
with gzip.open(SOURCE,'rt') as f:source=json.load(f)
assert source.get('tablesSource'),'Refresh current dictionary tables before compiling'
raw=source['entries'];failures=source['unavailable']
catalog=[];excluded=dict(failures)
for v in selection:
    if v in LEGACY:continue
    if v not in raw:excluded.setdefault(v,'not fetched');continue
    try:catalog.append(compile_verb(v,raw[v]))
    except ValueError as e:excluded[v]=str(e)
provenance={'upstream':UPSTREAM,'commit':COMMIT,'tablesSource':source['tablesSource'],'license':'CC BY-SA 4.0','seedLicense':'CC BY-SA 3.0','sourceLicenseUrl':'https://creativecommons.org/licenses/by-sa/4.0/','attribution':'Wiktionary contributors; English gloss seed from Ian Hamlin verb-data','legacyVerbs':len(LEGACY),'addedVerbs':len(catalog),'totalVerbs':len(LEGACY)+len(catalog),'sourceSha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'selectionSha256':hashlib.sha256((ROOT/'data/catalog-selection.txt').read_bytes()).hexdigest(),'overridesSha256':hashlib.sha256(OVERRIDE_FILE.read_bytes()).hexdigest(),'excluded':excluded,'libraryEntries':source.get('libraryEntries',len(selection)),'fullLibrary':source.get('fullLibrary',False),'snapshotTablesSource':source.get('snapshotTablesSource'),'snapshotTablesLicense':source.get('snapshotTablesLicense'),'refreshedTables':sum(bool(d.get('tableRevision')) for d in raw.values()),'archiveSha256':source.get('archiveSha256')}
output='// Adapted from Wiktionary contributors, CC BY-SA 4.0; English gloss seed via Ian Hamlin, CC BY-SA 3.0.\n// See data/CATALOG-LICENSE.md and catalog-provenance.json. Generated; do not hand-edit.\nexport default '+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';\n'
if '--check' in sys.argv:
    assert (ROOT/'src/catalog.mjs').read_text()==output,'Catalog differs; run python3 scripts/build-catalog.py'
    assert json.loads((ROOT/'data/catalog-provenance.json').read_text())==provenance,'Provenance differs'
else:
    (ROOT/'src/catalog.mjs').write_text(output)
    (ROOT/'data/catalog-provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'added':len(catalog),'total':len(LEGACY)+len(catalog),'excluded':len(excluded)},ensure_ascii=False),flush=True)

