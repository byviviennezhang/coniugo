#!/usr/bin/env python3
"""Refresh selected tables from revision-pinned Wiktionary API responses."""
import argparse, concurrent.futures, gzip, json, re, time, threading, urllib.request, urllib.parse, urllib.error
from html.parser import HTMLParser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'private/catalog-source/wiktionary'
PEOPLE=['s1','s2','s3','p1','p2','p3']
REQUEST_LOCK=threading.Lock()
LAST_REQUEST=0.0
OVERRIDES=json.loads((ROOT/'data/catalog-overrides.json').read_text())

class Tables(HTMLParser):
    def __init__(self):
        super().__init__();self.depth=0;self.rows=[];self.tables=[];self.cells=None;self.cell=None;self.sup=0;self.italian=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='table':
            if self.depth:self.depth+=1
            elif 'roa-inflection-table' in a.get('class',''):self.depth=1;self.rows=[];self.italian=False
        if not self.depth:return
        if a.get('lang')=='it':self.italian=True
        if tag=='tr':self.cells=[]
        if tag in ['td','th'] and self.cells is not None:self.cell={'tag':tag,'text':''}
        if tag=='sup':self.sup+=1
        if tag=='br' and self.cell is not None:self.cell['text']+=', '
    def handle_endtag(self,tag):
        if not self.depth:return
        if tag=='sup':self.sup=max(0,self.sup-1)
        if tag in ['td','th'] and self.cell is not None:
            self.cells.append(self.cell);self.cell=None
        if tag=='tr' and self.cells is not None:
            self.rows.append(self.cells);self.cells=None
        if tag=='table':
            self.depth-=1
            if self.depth==0:
                if self.italian:self.tables.append(self.rows)
                self.rows=[]
    def handle_data(self,data):
        if self.depth and self.cell is not None and not self.sup:self.cell['text']+=data

def parsed_rows(raw,table_index=0):
    parser=Tables();parser.feed(raw);candidates=[]
    for table in parser.tables:
        result=[];mood='indicative'
        for row in table:
            vals=[re.sub(r'\s+',' ',c['text']).strip() for c in row]
            if not vals:continue
            label=vals[0].lower()
            for title,group in [('auxiliary verb','auxiliaryverb'),('past participle','pastparticiple')]:
                for i,cell in enumerate(vals[:-1]):
                    if cell.lower()==title:result.append({'group':group,'value':vals[i+1],'sort':0})
            if label in ['indicative','subjunctive','imperative','negative imperative']:
                mood=label;continue
            group=None;forms=[]
            if mood=='indicative' and label in ['present','imperfect','future'] and len(vals)==7:
                group='indicative/'+label;forms=vals[1:]
            elif label=='conditional' and len(vals)==7:
                group='conditional/present';forms=vals[1:]
            elif mood=='subjunctive' and label=='present' and len(vals)==7:
                group='subjunctive/present';forms=vals[1:]
            elif mood=='imperative' and len(vals)==6 and any(c['tag']=='td' for c in row):
                group='imperative';forms=vals
            if group:
                for i,(person,value) in enumerate(zip(PEOPLE,forms)):
                    result.append({'group':group,'form':person,'sort':i,'value':value})
        if result:candidates.append(result)
    if not candidates:raise ValueError('no conjugation table')
    # The first Italian inflection table is the headword's ordinary paradigm.
    return candidates[table_index]

def fetch(v):
    p=CACHE/(v+'.json')
    table_index=OVERRIDES.get(v,{}).get('tableIndex',0)
    if p.exists():
        saved=json.loads(p.read_text())
        if saved.get('tableIndex',0)==table_index:return v,saved,None
    url='https://en.wiktionary.org/w/api.php?'+urllib.parse.urlencode({'action':'parse','page':v,'prop':'text|revid','format':'json','formatversion':2,'maxlag':5})
    for attempt in range(4):
        try:
            global LAST_REQUEST
            with REQUEST_LOCK:
                time.sleep(max(0,1.0-(time.monotonic()-LAST_REQUEST)))
                LAST_REQUEST=time.monotonic()
            req=urllib.request.Request(url,headers={'User-Agent':'Coniugo/1.3 (personal Italian study; https://github.com/byviviennezhang/coniugo)'})
            with urllib.request.urlopen(req,timeout=30) as r:data=json.load(r)
            parsed=data.get('parse')
            if not parsed:raise ValueError(str(data.get('error',{}).get('code','missing page')))
            result={'revision':parsed['revid'],'pageid':parsed['pageid'],'title':parsed['title'],'tableLanguage':'it','tableIndex':table_index,'conjugations':parsed_rows(parsed['text'],table_index)}
            p.write_text(json.dumps(result,ensure_ascii=False))
            return v,result,None
        except urllib.error.HTTPError as e:
            if e.code==404:return v,None,'current page unavailable'
            if attempt==3:return v,None,'HTTP '+str(e.code)
            if e.code in [429,503]:
                try:pause=float(e.headers.get('Retry-After','15'))
                except ValueError:pause=15
                time.sleep(min(60,max(1,pause)))
        except Exception as e:
            if attempt==3:return v,None,type(e).__name__+': '+str(e)[:120]
        time.sleep(2*(attempt+1))

def main():
    CACHE.mkdir(parents=True,exist_ok=True)
    source_file=ROOT/'data/catalog-source.json.gz'
    seed_file=ROOT/'private/catalog-source/seed-source.json.gz'
    if not seed_file.exists():seed_file.write_bytes(source_file.read_bytes())
    with gzip.open(source_file,'rt') as f:published=json.load(f)
    with gzip.open(seed_file,'rt') as f:seed=json.load(f)
    if published.get('fullLibrary'):seed=published
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--words',help='Comma-separated headwords to refresh without replacing the rest of the library')
    parser.add_argument('--all',action='store_true',help='Refresh the entire collection; intentionally slow at one request per second')
    args=parser.parse_args()
    todo=args.words.split(',') if args.words else list(seed['entries']) if args.all or not seed.get('fullLibrary') else [v for v,d in seed['entries'].items() if d.get('tableRevision')]
    assert all(v in seed['entries'] for v in todo),'Unknown headword'
    entries=dict(seed['entries']);failed=dict(seed.get('unavailable',{}))
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for n,(v,current,error) in enumerate(pool.map(fetch,todo),1):
            if error:failed[v]=error
            else:
                failed.pop(v,None)
                old=seed['entries'][v]
                entries[v]={**old,'conjugations':current['conjugations'],'tableRevision':current['revision'],'tableIndex':current.get('tableIndex',0),'englishDefinitionsSource':old.get('englishDefinitionsSource') or old.get('url'),'url':f"https://en.wiktionary.org/w/index.php?title={urllib.parse.quote(v)}&oldid={current['revision']}#Italian"}
            if n%100==0:print(f'Checked {n}/{len(todo)} current dictionary tables',flush=True)
    data={**seed,'tablesSource':'https://en.wiktionary.org/w/api.php','tablesLicense':'CC BY-SA 4.0','entries':entries,'unavailable':failed}
    with gzip.GzipFile(filename=str(source_file),mode='wb',mtime=0) as f:f.write(json.dumps(data,ensure_ascii=False,sort_keys=True).encode())
    print(json.dumps({'checked':len(entries),'unavailable':failed}),flush=True)
if __name__=='__main__':main()

