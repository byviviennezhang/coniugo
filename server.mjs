import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {reviewCard} from './src/scheduler.mjs';
import {cardForId} from './src/data.mjs';
import {VoiceService,VoiceError} from './src/voice.mjs';
import {validSettings,normalizeSettings} from './src/study.mjs';
const root=resolve(fileURLToPath(new URL('.',import.meta.url))),port=Number(process.env.PORT||4322);
const webRoot=resolve(process.env.VERB_WEB_DIR||join(root,'dist'));
const privateDir=process.env.VERB_DATA_DIR||join(root,'private');await mkdir(privateDir,{recursive:true,mode:0o700});
const {version}=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const voice=new VoiceService(process.env.VERB_VOICE_CONFIG_FILE||join(privateDir,'voice/local.json'),join(privateDir,'voice'));
const owner=process.env.VERB_IDENTITY_FILE?JSON.parse(await readFile(process.env.VERB_IDENTITY_FILE,'utf8')).user:null;if(process.env.VERB_IDENTITY_FILE&&!owner)throw Error('Owner identity is missing');
const db=new DatabaseSync(join(privateDir,'verb.sqlite'));db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, card_id TEXT NOT NULL, again INTEGER NOT NULL, at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, at TEXT NOT NULL);');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
function payload(){const events=db.prepare('SELECT id, card_id AS cardId, again, at FROM events ORDER BY at,id').all().map(e=>({...e,again:!!e.again}));const progress={};for(const e of events)progress[e.cardId]=reviewCard(progress[e.cardId],e.again,new Date(e.at));const prefs=db.prepare('SELECT data,at FROM preferences WHERE id=1').get();return {storageLabel:process.env.VERB_STORAGE_LABEL||'Saved on this Mac',events,progress,preferences:prefs?{settings:JSON.parse(prefs.data),at:prefs.at}:null};}
const validateSettings=validSettings;
const server=http.createServer(async(req,res)=>{const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self' blob: data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"};const send=(status,data)=>{res.writeHead(status,{...headers,'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
try{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/health')return send(200,{ok:true,app:'Coniugo',version,reviews:db.prepare('SELECT count(*) AS n FROM events').get().n});
 if(owner&&req.headers['tailscale-user-login']!==owner)return send(403,{error:'Open Coniugo through your private Tailscale connection.'});
 if(url.pathname==='/api/voice/prepare'&&req.method==='POST'){
  if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(403,{error:'Origin rejected'});
  if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'JSON required'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>1024)return send(413,{error:'Request is too large'});}
  const id=await voice.prepare(JSON.parse(body));return send(200,{id});
 }
 if(url.pathname.startsWith('/api/voice/audio/')&&['GET','HEAD'].includes(req.method)){
  const audio=await voice.audio(url.pathname.slice('/api/voice/audio/'.length));
  res.writeHead(200,{...headers,'Content-Type':'audio/wav','Content-Length':audio.length,'Cache-Control':'private, max-age=86400'});
  return res.end(req.method==='HEAD'?undefined:audio);
 }
 if(url.pathname==='/api/sync'&&req.method==='GET')return send(200,payload());
 if(url.pathname==='/api/sync'&&req.method==='POST'){
  // Same-origin mutation only, even when hosted through the private HTTPS proxy.
  if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(403,{error:'Origin rejected'});
  if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'JSON required'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>4_000_000)return send(413,{error:'Backup is too large'});}
  const input=JSON.parse(body);if(!Array.isArray(input.events)||input.events.length>20000)return send(400,{error:'Invalid review data'});
  for(const e of input.events){if(!e||typeof e.id!=='string'||e.id.length>100||!cardForId(e.cardId)||typeof e.again!=='boolean'||!Number.isFinite(Date.parse(e.at))||Date.parse(e.at)>Date.now()+300000)return send(400,{error:'Invalid review'});}
  if(input.preferences&&(!validateSettings(input.preferences.settings)||!Number.isFinite(Date.parse(input.preferences.at))||Date.parse(input.preferences.at)>Date.now()+300000))return send(400,{error:'Invalid preferences'});
  db.exec('BEGIN');try{const insert=db.prepare('INSERT OR IGNORE INTO events(id,card_id,again,at) VALUES(?,?,?,?)');for(const e of input.events)insert.run(e.id,e.cardId,Number(e.again),e.at);
  if(input.preferences){const old=db.prepare('SELECT data,at FROM preferences WHERE id=1').get();if(!old||input.preferences.at>old.at){const settings={...input.preferences.settings},previous=old?JSON.parse(old.data):{};for(const key of ['studyMode','level','customTenses','newPerDay','newVerbsPerDay','priorityVerbs','pausedVerbs'])if(settings[key]===undefined&&previous[key]!==undefined)settings[key]=previous[key];db.prepare('INSERT INTO preferences(id,data,at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,at=excluded.at').run(JSON.stringify(normalizeSettings(settings)),input.preferences.at);}}
  db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return send(200,payload());
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return send(405,{error:'Method not allowed'});
 const relative=decodeURIComponent(url.pathname).replace(/^\/+/,''),path=resolve(webRoot,relative||'index.html');if(!path.startsWith(webRoot+'/'))return send(403,{error:'Forbidden'});
 const info=await stat(path);if(!info.isFile())return send(404,{error:'Not found'});
 let bodyPath=path,bodySize=info.size,encoding={};
 const acceptsGzip=(req.headers['accept-encoding']||'').split(',').some(part=>/^gzip(?:\s*;|$)/i.test(part.trim())&&!/;\s*q=0(?:\.0*)?(?:\s*;|\s*$)/i.test(part));
 if(acceptsGzip&&['.js','.css','.html','.json','.webmanifest'].includes(extname(path))){
  try{const compressed=await stat(path+'.gz');if(compressed.isFile()){bodyPath=path+'.gz';bodySize=compressed.size;encoding={'Content-Encoding':'gzip'};}}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 const body=req.method==='HEAD'?undefined:await readFile(bodyPath);
 res.writeHead(200,{...headers,'Content-Type':mime[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','Vary':'Accept-Encoding','Content-Length':bodySize,...encoding});res.end(body);
}catch(e){if(e instanceof VoiceError)return send(e.status,{error:e.message});if(e.code==='ENOENT')return send(404,{error:'Not found'});console.error(e.message);send(400,{error:'Request could not be processed'});}});
server.listen(port,'127.0.0.1',()=>console.log(`Coniugo: http://127.0.0.1:${port}`));
