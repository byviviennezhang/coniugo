#!/usr/bin/env python3
"""Import every Italian headword in the pinned verb-data library, preserving checked tables."""
import gzip, hashlib, json, re, tarfile, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
COMMIT='219257391a0e72250c472ce1559bbc188c1b8d50'
CACHE=ROOT/'private/catalog-source'
ARCHIVE=CACHE/'full-upstream.tar.gz'
SOURCE=ROOT/'data/catalog-source.json.gz'
CACHE.mkdir(parents=True,exist_ok=True)
if not ARCHIVE.exists():
    request=urllib.request.Request(f'https://codeload.github.com/ian-hamlin/verb-data/tar.gz/{COMMIT}',headers={'User-Agent':'Coniugo personal Italian library import'})
    with urllib.request.urlopen(request,timeout=120) as response,ARCHIVE.open('wb') as output:
        while chunk:=response.read(1024*1024):output.write(chunk)
with gzip.open(SOURCE,'rt') as f:checked=json.load(f)
entries={}
with tarfile.open(ARCHIVE) as archive:
    for item in archive.getmembers():
        if '/json/italian/content/' not in item.name or not item.isfile():continue
        data=json.load(archive.extractfile(item))
        word=data['word']
        entries[word]={k:data.get(k) for k in ['word','definitions','conjugations','url','page_id']}
        entries[word]['tableDatasetCommit']=COMMIT
# Preserve the exact previously refreshed definitions and tables.
entries.update(checked['entries'])
prior=json.loads((ROOT/'tests/fixtures/bank-720-digest.json').read_text())['ids']
historical=lambda v:bool(re.search(r'\b(?:obsolete|archaic|dialectal|apocopic)\b',' '.join(entries[v].get('definitions',[])[:1]),re.I))
selection=prior+sorted((v for v in entries if v not in set(prior)),key=lambda v:(historical(v),v))
assert len(selection)==len(entries)==12825
(ROOT/'data/catalog-selection.txt').write_text('# Complete pinned Italian library; original 720 first, then other entries.\n'+'\n'.join(selection)+'\n')
data={**checked,'entries':entries,'unavailable':{},'fullLibrary':True,'libraryEntries':len(entries),'snapshotTablesSource':f'https://github.com/ian-hamlin/verb-data/tree/{COMMIT}/json/italian','snapshotTablesLicense':'CC BY-SA 3.0','archiveSha256':hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()}
with gzip.GzipFile(filename=str(SOURCE),mode='wb',mtime=0) as f:f.write(json.dumps(data,ensure_ascii=False,sort_keys=True).encode())
print(json.dumps({'libraryEntries':len(entries),'preservedFirst':len(prior),'compressedBytes':SOURCE.stat().st_size}))
