import expandedCatalog from './catalog.mjs';
export const people=['io','tu','lui / lei','noi','voi','loro'];
export const englishPeople=['I','you','he / she','we','you (plural)','they'];
export const tenses={
presente:{label:'Presente',en:'Now & everyday',cue:'Now / usually',level:'Start here',symbol:'○',description:'Habits, facts and what happens now. Italian often uses the present where English uses “am / is …ing”.',example:'Parlo italiano ogni giorno.',translation:'I speak Italian every day.'},
passato:{label:'Passato prossimo',en:'A completed event',cue:'A completed past event',level:'Start here',symbol:'←',description:'A completed event in the past. Use the present of avere or essere + a past participle. With essere, the participle agrees with the subject.',example:'Ieri ho parlato con Anna.',translation:'Yesterday I spoke with Anna.'},
imperfetto:{label:'Imperfetto',en:'Used to / was doing',cue:'A past habit or background',level:'Start here',symbol:'↶',description:'Past habits, descriptions and actions in progress. It gives the background; passato prossimo often tells you what happened.',example:'Da piccola parlavo poco.',translation:'As a child, I used to speak little.'},
futuro:{label:'Futuro semplice',en:'What will happen',cue:'In the future',level:'Next step',symbol:'→',description:'Future events and predictions. With a clear future time, Italians also often use the present: “Domani parto”.',example:'Domani parlerò con Anna.',translation:'Tomorrow I will speak with Anna.'},
condizionale:{label:'Condizionale presente',en:'Would & polite requests',cue:'Would / a polite request',level:'Next step',symbol:'…',description:'Polite requests, wishes and hypothetical results. Learn vorrei, potrei and dovrei early. Complete “if” sentences need more grammar.',example:'Vorrei un caffè, per favore.',translation:'I would like a coffee, please.'},
imperativo:{label:'Imperativo',en:'Requests & instructions',cue:'Give an instruction',level:'Next step',symbol:'!',description:'Instructions and requests. Tu is informal singular; Lei is formal singular. Noi means “let’s”. There is no io command.',example:'Parla più lentamente, per favore.',translation:'Speak more slowly, please.'},
congiuntivo:{label:'Congiuntivo presente',en:'Wishes, opinions & doubt',cue:'After “voglio che…”',level:'Explore later',symbol:'◇',description:'Use the subjunctive after “voglio che” to say what you want someone else to do. Here, venire becomes venga.',example:'Voglio che tu venga a casa mia. 😉',translation:'I want you to come over.',followUp:{example:'E che tu porti dei cornetti. 🥐',translation:'And I want you to bring some cornetti.'}},
trapassato:{label:'Trapassato prossimo',en:'Had already happened',cue:'Before another past event',level:'B1',symbol:'↶←',description:'An event before another past event. Use the imperfect of avere or essere + the past participle. With essere, keep subject agreement.',example:'Quando sei arrivata, avevo già mangiato.',translation:'When you arrived, I had already eaten.'},
anteriore:{label:'Futuro anteriore',en:'Will have happened',cue:'Completed before a future point',level:'B1 · explore',symbol:'→✓',description:'An event completed before another future event. Use the future of avere or essere + the past participle. It can also express a guess about the past.',example:'Quando avrò finito, ti chiamerò.',translation:'When I have finished, I will call you.'}};
const list=[
['essere','be','sono sei è siamo siete sono','stato','sar','essere'],['avere','have','ho hai ha abbiamo avete hanno','avuto','avr'],
['parlare','speak'],['credere','believe'],['partire','leave',null,null,null,'essere'],['finire','finish','finisco finisci finisce finiamo finite finiscono'],
['andare','go','vado vai va andiamo andate vanno',null,'andr','essere'],['fare','do / make','faccio fai fa facciamo fate fanno','fatto','far','avere','face'],
['stare','stay / be','sto stai sta stiamo state stanno','stato','star','essere'],['dare','give','do dai dà diamo date danno','dato','dar'],
['dire','say / tell','dico dici dice diciamo dite dicono','detto','dir','avere','dice'],['venire','come','vengo vieni viene veniamo venite vengono','venuto','verr','essere'],
['potere','be able to','posso puoi può possiamo potete possono','potuto','potr'],['volere','want','voglio vuoi vuole vogliamo volete vogliono','voluto','vorr'],
['dovere','have to','devo devi deve dobbiamo dovete devono','dovuto','dovr'],['sapere','know a fact','so sai sa sappiamo sapete sanno','saputo','sapr'],
['vedere','see','vedo vedi vede vediamo vedete vedono','visto / veduto','vedr'],['prendere','take',null,'preso'],['leggere','read',null,'letto'],['scrivere','write',null,'scritto'],
['mangiare','eat'],['bere','drink','bevo bevi beve beviamo bevete bevono','bevuto','berr','avere','beve'],['capire','understand','capisco capisci capisce capiamo capite capiscono'],
['uscire','go out','esco esci esce usciamo uscite escono','uscito',null,'essere'],['mettere','put',null,'messo'],['aprire','open',null,'aperto'],
['conoscere','know a person / place',null,'conosciuto'],['chiedere','ask',null,'chiesto'],['perdere','lose',null,'perso / perduto'],['rispondere','answer',null,'risposto'],
['vivere','live',null,'vissuto','vivr'],['imparare','learn'],['dormire','sleep'],['tornare','return',null,null,null,'essere'],['arrivare','arrive',null,null,null,'essere'],['svegliarsi','wake up',null,'svegliato',null,'essere']];
const subj={essere:'sia sia sia siamo siate siano',avere:'abbia abbia abbia abbiamo abbiate abbiano',andare:'vada vada vada andiamo andiate vadano',fare:'faccia faccia faccia facciamo facciate facciano',stare:'stia stia stia stiamo stiate stiano',dare:'dia dia dia diamo diate diano',dire:'dica dica dica diciamo diciate dicano',venire:'venga venga venga veniamo veniate vengano',potere:'possa possa possa possiamo possiate possano',volere:'voglia voglia voglia vogliamo vogliate vogliano',dovere:'debba debba debba dobbiamo dobbiate debbano',sapere:'sappia sappia sappia sappiamo sappiate sappiano',bere:'beva beva beva beviamo beviate bevano',uscire:'esca esca esca usciamo usciate escano'};
const commands={essere:[null,'sii','sia','siamo','siate','siano'],avere:[null,'abbi','abbia','abbiamo','abbiate','abbiano'],andare:[null,'va’ / vai','vada','andiamo','andate','vadano'],fare:[null,'fa’ / fai','faccia','facciamo','fate','facciano'],stare:[null,'sta’ / stai','stia','stiamo','state','stiano'],dare:[null,'da’ / dai','dia','diamo','date','diano'],dire:[null,'di’','dica','diciamo','dite','dicano'],sapere:[null,'sappi','sappia','sappiamo','sappiate','sappiano'],potere:Array(6).fill(null),dovere:Array(6).fill(null),volere:[null,'vogli','voglia','vogliamo','vogliate','vogliano']};
const starterVerbs=list.map(([id,en,p,pp,fut,aux='avere',imp],index)=>{
const reflexive=id.endsWith('si'),lemma=reflexive?id.slice(0,-2)+'e':id,group=lemma.slice(-3),root=lemma.slice(0,-3);
const endings=group==='are'?['o','i','a','iamo','ate','ano']:group==='ere'?['o','i','e','iamo','ete','ono']:['o','i','e','iamo','ite','ono'];
const join=e=>root.endsWith('i')&&e.startsWith('i')?root+e.slice(1):root+e;
const present=p?p.split(' '):endings.map(join);
const stem=fut??(lemma.endsWith('giare')?lemma.slice(0,-4)+'er':group==='are'?root+'er':lemma.slice(0,-1));
const sf=subj[id]?.split(' ')??(group==='are'?['i','i','i','iamo','iate','ino']:['a','a','a','iamo','iate','ano']).map(e=>['finire','capire'].includes(id)&&!['iamo','iate'].includes(e)?root+'isc'+e:join(e));
const imperfect=id==='essere'?'ero eri era eravamo eravate erano'.split(' '):['vo','vi','va','vamo','vate','vano'].map(e=>(imp??lemma.slice(0,-2))+e);
const command=commands[id]??[null,present[group==='are'?2:1],sf[2],present[3],present[4],sf[5]];
const forms={presente:present,imperfetto:imperfect,futuro:['ò','ai','à','emo','ete','anno'].map(e=>stem+e),condizionale:['ei','esti','ebbe','emmo','este','ebbero'].map(e=>stem+e),congiuntivo:sf,imperativo:command};
if(reflexive){const c=['mi','ti','si','ci','vi','si'];for(const t of Object.keys(forms))forms[t]=forms[t].map((f,i)=>f?c[i]+' '+f:null);forms.imperativo=[null,'svegliati','si svegli','svegliamoci','svegliatevi','si sveglino'];}
return {id,en,index,group,aux,reflexive,participle:pp??root+(group==='are'?'ato':group==='ere'?'uto':'ito'),forms,irregular:!!p,source:`https://it.wiktionary.org/wiki/${id}`};});
export const verbs=[...starterVerbs,...expandedCatalog.map((v,i)=>({...v,index:starterVerbs.length+i}))];
export const verbById=Object.fromEntries(verbs.map(v=>[v.id,v]));
const have=['ho','hai','ha','abbiamo','avete','hanno'],be=['sono','sei','è','siamo','siete','sono'];
const compounds={
 passato:{base:'presente',avere:have,essere:be},
 trapassato:{base:'imperfetto',avere:['avevo','avevi','aveva','avevamo','avevate','avevano'],essere:['ero','eri','era','eravamo','eravate','erano']},
 anteriore:{base:'futuro',avere:['avrò','avrai','avrà','avremo','avrete','avranno'],essere:['sarò','sarai','sarà','saremo','sarete','saranno']},
};
export function answersFor(v,t,p){
 const compound=compounds[t];
 if(!compound)return (v.forms[t]?.[p]??'').split(' / ').filter(Boolean);
 if(!v.forms[compound.base]?.[p]||!v.aux||!v.participle)return [];
 const r=[];
 for(const aux of v.aux.split(' / '))for(const pp of v.participle.split(' / ')){
  const auxiliary=compound[aux]?.[p];if(!auxiliary)continue;
  if(aux==='essere')for(const e of p<3?['o','a']:['i','e'])r.push((v.reflexive?['mi','ti','si','ci','vi','si'][p]+' ':'')+auxiliary+' '+pp.slice(0,-1)+e);
  else r.push(auxiliary+' '+pp);
 }
 return [...new Set(r)];
}
export function makeCards(s){const selected=[...new Set(s.verbs)].filter(id=>Object.hasOwn(verbById,id)).map(id=>verbById[id]).sort((a,b)=>a.index-b.index);return selected.flatMap(v=>s.tenses.flatMap(t=>s.people.flatMap(p=>{const answers=answersFor(v,t,p);return answers.length?[{id:`${v.id}:${t}:${p}`,verb:v.id,tense:t,person:p,answers}]:[];})));}
export function cardForId(id){
 if(typeof id!=='string')return null;
 const [verb,tense,person,...extra]=id.split(':');
 if(extra.length||!Object.hasOwn(verbById,verb)||!Object.hasOwn(tenses,tense)||!(/^[0-5]$/).test(person))return null;
 const answers=answersFor(verbById[verb],tense,Number(person));
 return answers.length?{id,verb,tense,person:Number(person),answers}:null;
}
export function normalize(s){return s.normalize('NFC').toLocaleLowerCase('it').replace(/[’‘`]/g,"'").replace(/[.!?,;:]/g,'').replace(/\s+/g,' ').trim();}
export function checkAnswer(c,s){const typed=normalize(s).replace(/^(?:io|tu|lui|lei|noi|voi|loro)\s+/,'');return c.answers.some(a=>normalize(a)===typed);}
export function englishPrompt(c){const v=verbById[c.verb],s=englishPeople[c.person],b=v.en.split(' / ')[0];return c.tense==='presente'?`${s} · ${b} · now / usually`:c.tense==='passato'?`${s} · ${b} · a completed event`:c.tense==='trapassato'?`${s} · ${b} · completed before another past event`:c.tense==='anteriore'?`${s} · ${b} · completed before a future point`:c.tense==='imperfetto'?`${s} used to ${b}`:c.tense==='futuro'?`${s} will ${b}`:c.tense==='condizionale'?`${s} would ${b}`:c.tense==='congiuntivo'?`Penso che… + ${people[c.person]}`:c.person===3?`Let’s ${b}!`:`${b[0].toUpperCase()+b.slice(1)}! (${c.person===2?'Lei · formal':people[c.person]})`;}
export const defaultSettings={verbs:['essere','avere','parlare','credere','partire'],tenses:['presente','passato','imperfetto'],people:[0,1,2,3,4,5],size:30,mode:'recall',studyMode:'auto',level:'a2',customTenses:['presente','passato','imperfetto'],newPerDay:6,newVerbsPerDay:3,priorityVerbs:[],pausedVerbs:[]};
