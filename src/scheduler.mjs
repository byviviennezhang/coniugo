// Refactored from ItaloVerse server/src/fsrs.ts. Reviews use original FSRS deadlines.
import {fsrs,generatorParameters,createEmptyCard,Rating,migrateParameters} from 'ts-fsrs';
export const tuning={retention:0.9,initialAgain:0.1,initialGood:0.4,lapseFloor:0.5,learningSteps:['15m','20h']};
const weights=[...generatorParameters().w];weights[0]=tuning.initialAgain;weights[2]=tuning.initialGood;
const scheduler=fsrs(generatorParameters({enable_fuzz:false,request_retention:tuning.retention,w:migrateParameters(weights),learning_steps:tuning.learningSteps,relearning_steps:tuning.learningSteps}));
export function restoreCard(raw,now=new Date()){return raw?{...raw,due:new Date(raw.due),last_review:raw.last_review?new Date(raw.last_review):undefined}:createEmptyCard(now);}
export function reviewCard(raw,again,now=new Date()){const prev=restoreCard(raw,now),next=scheduler.next(prev,now,again?Rating.Again:Rating.Good).card;if(again)next.stability=Math.max(next.stability,prev.stability*tuning.lapseFloor);return {...JSON.parse(JSON.stringify(next)),againCount:(raw?.againCount||0)+(again?1:0),lastRating:again?1:3};}
export function eligibleForPractice(card,progress,now=Date.now()){
 const p=progress[card.id];if(!p)return true;
 const due=Date.parse(p.due);if(Number.isFinite(due)&&due<=now)return true;
 // Failed and learning/relearning forms wait for a known FSRS deadline.
 return p.lastRating!==1&&![1,3].includes(p.state)&&Number.isFinite(due);
}
export function makeSession(cards,progress,size=30,random=Math.random,now=Date.now()){
 const priority=c=>{const p=progress[c.id];return p&&Date.parse(p.due)<=now?0:(p?.againCount>0||p?.lapses>0)?1:!p?2:3;};
 return cards.filter(c=>eligibleForPractice(c,progress,now)).map(c=>({c,tie:random()})).sort((a,b)=>priority(a.c)-priority(b.c)||a.tie-b.tie).slice(0,size).map(x=>x.c);
}
export function nextQueue(queue,current,again,progress={},now=Date.now()){
 // No card-count or end-of-session retry. Reintroduction is deadline-driven.
 return queue.filter(c=>c.id!==current.id&&eligibleForPractice(c,progress,now)).map(({isRetry,...c})=>c);
}
export function refreshSession(session,progress,now=Date.now()){
 if(!session)return session;
 const pending=new Map((session.pending||[]).map(c=>[c.id,c]));
 const queue=[];const queued=new Set();
 for(const {isRetry,...card} of session.queue){if(eligibleForPractice(card,progress,now)){if(!queued.has(card.id)){queue.push(card);queued.add(card.id);}}else pending.set(card.id,card);}
 for(const [id,card] of pending){if(eligibleForPractice(card,progress,now)){if(!queued.has(id)){queue.push(card);queued.add(id);}pending.delete(id);}}
 return {...session,schedulerVersion:2,queue,pending:[...pending.values()]};
}
export function intervalLabel(raw,again,now=new Date()){const minutes=Math.max(1,Math.round((Date.parse(reviewCard(raw,again,now).due)-now.getTime())/60000));return minutes<60?`${minutes} min`:minutes<1440?`${Math.round(minutes/60)} hr`:`${Math.round(minutes/1440)} d`;}
