import endpoint,{blank,manifest,transition,ROUTES,CAPACITY,dailyView} from './polyboxEngine.js';
import {db} from 'sdk';
import {sql} from 'sdk/db';
export default async function(){
 const id=9007199254740991,other=9007199254740990;
 const ctx={initData:{user:{id}}},ctx2={initData:{user:{id:other}}};
 let checks=0,owned=false;
 const assert=(ok,label)=>{if(!ok)throw new Error(label);checks++;console.log('PASS '+label)};
 const deny=async(input,c)=>{try{await endpoint(input,c);return false}catch{return true}};
 const move=(s,revision,choice=s.sources[s.sourceIndex][s.itemIndex].route)=>({op:'move',revision,session:s.session,step:s.step,itemId:s.sources[s.sourceIndex][s.itemIndex].id,choice});
 try{
  assert(ROUTES.map(r=>r.code).join(',')==='111,222,EKB,KMR,115,118,NSK,OMS,212,433,ABK','exact eleven routes');
  let good=true,variable=false;
  for(let i=0;i<80;i++){
   const packs=manifest(),goods=packs.flat(),sizes=new Set(goods.map(x=>x.volume));
   good&&=packs.length===11&&packs.every(p=>p.reduce((n,g)=>n+g.volume,0)===CAPACITY)&&ROUTES.every((r,j)=>goods.filter(g=>g.route===j).reduce((n,g)=>n+g.volume,0)===CAPACITY)&&new Set(goods.map(g=>g.id)).size===goods.length;
   variable||=sizes.size===3;
  }
  assert(good,'80 randomized manifests exactly fill incoming and outgoing volumes');
  assert(variable,'different product sizes');
  assert(await deny({op:'state'},{}),'verified identity required');
  assert(await deny({op:'state',telegramId:other},ctx),'owner injection rejected');
  assert(await deny({op:'start',revision:0,coins:100},ctx),'wallet injection rejected');
  assert(await deny({op:'move',revision:0,session:1,step:0,itemId:1,choice:11},ctx),'invalid destination rejected');
  const empty=await endpoint({op:'state'},ctx);
  assert(empty.revision===0&&empty.status==='lobby','test owner empty');
  assert((await endpoint({op:'state'},ctx2)).revision===0,'second owner empty');
  const a=await endpoint({op:'start',revision:0},ctx);
  owned=a.revision===1&&a.status==='active';
  assert(owned&&a.bins.length===11&&a.bins.every(b=>b.volume===0)&&a.sourceVolume===12,'all eleven boxes empty and source full');
  assert(a.task.routeCode&&a.task.productId&&a.task.volume&&!a.task.route,'public label not full manifest');
  assert((await endpoint({op:'start',revision:0},ctx)).code==='CONFLICT','stale start blocked');
  const row=await db.get(sql`SELECT state FROM sorting_polybox_v1 WHERE telegram_id=${id}`);
  const original=JSON.parse(row.state),t=original.sources[0][0];
  const wrong=await endpoint(move(original,1,(t.route+1)%11),ctx);
  assert(wrong.wrong===1&&wrong.step===0&&wrong.sourceVolume===12&&wrong.bins.every(b=>b.volume===0),'wrong route retains product and inventory');
  const input=move(original,wrong.revision);
  const responses=await Promise.all([endpoint(input,ctx),endpoint(input,ctx)]);
  const fresh=await endpoint({op:'state'},ctx);
  assert(responses.filter(v=>v.code==='OK').length===1&&fresh.step===1&&fresh.sortedVolume===t.volume,'concurrent repeat counted exactly once');
  assert(fresh.daily.correct===1&&fresh.daily.sent===0&&fresh.daily.combo===1,'daily progress counted once, wrong route excluded');
  assert(fresh.sourceVolume===12-t.volume&&fresh.bins[t.route].volume===t.volume,'successful move conserves volume');
  assert((await endpoint({op:'state'},ctx2)).revision===0,'owner isolation after writes');
  assert((await endpoint(input,ctx)).code==='CONFLICT','replay blocked');
  let s=transition(blank(),0,{op:'start',revision:0},0).s,rev=1,dispatchCount=0,replacements=0;
  const total=s.sources.flat().length;let variableCounts=false;
  const volumes=[];
  for(let i=0;i<total;i++){
   const prev=s,req=move(s,rev);
   const n=transition(s,rev,req,100+i);assert(n.changed,'pure move '+(i+1));s=n.s;rev++;
   if(s.feedback.dispatched){dispatchCount++;volumes.push(s.feedback.dispatched.items);if(s.bins[s.feedback.route].volume!==0||s.bins[s.feedback.route].items!==0)throw new Error('Empty replacement')}
   if(s.feedback.replaced){replacements++;if(s.sources[s.sourceIndex].reduce((n,g)=>n+g.volume,0)!==CAPACITY)throw new Error('Source replacement')}
   if(s.dispatches.length*CAPACITY+s.bins.reduce((n,b)=>n+b.volume,0)+s.sources.slice(s.sourceIndex).flatMap((pack,j)=>j===0?pack.slice(s.itemIndex):pack).reduce((n,g)=>n+g.volume,0)!==132)throw new Error('Volume conservation');
   if(prev.step+1!==s.step)throw new Error('Step invariant');
  }
  assert(s.status==='finished'&&s.result.win&&s.correct===total,'full shift verified');
  assert(dispatchCount===11&&s.bins.every(b=>b.sent===1&&b.volume===0),'every route dispatched once, empty replacements');
  assert(replacements===10,'ten incoming replacements');
  assert(s.dispatches.every(d=>d.volume===CAPACITY),'all dispatched boxes exactly full');
  assert(s.totals.sent===11&&s.totals.sorted===total&&s.totals.completed===1,'lifetime counters exact');
  assert(!transition(s,rev,{op:'move',revision:rev,session:s.session,step:total-1,itemId:1,choice:0},500).changed,'finished move blocked');
  const today=dailyView(s,500);
  assert(today.completed&&today.days===1&&today.streak===1&&today.correct===total&&today.sent===11,'daily badge awarded once after verified goals');
  const tomorrow=86400000-10800000;
  const reset=dailyView(s,tomorrow);
  assert(!reset.completed&&reset.correct===0&&reset.sent===0&&reset.combo===0&&reset.streak===1&&reset.resetAt===tomorrow+86400000,'Moscow midnight refreshes missions, preserves streak');
  let day2=transition(s,rev,{op:'start',revision:rev},tomorrow).s,rev2=rev+1;
  for(let n=0;n<day2.sources.flat().length;n++){day2=transition(day2,rev2,move(day2,rev2),tomorrow+n+1).s;rev2++}
  assert(dailyView(day2,tomorrow+200).streak===2&&dailyView(day2,tomorrow+200).days===2,'second consecutive completed day increments streak once');
  assert(dailyView(day2,tomorrow+2*86400000).streak===0,'missed day ends streak');
  const old=blank();delete old.daily;
  assert(dailyView(old,0).correct===0&&dailyView(old,0).days===0,'old saves readable without migration');
  const next=transition(s,rev,{op:'start',revision:rev},501).s;
  assert(next.level===2&&next.session===s.session+1&&next.totals.sent===11,'next shift preserves totals');
  const expired=transition(next,rev+1,{op:'state'},next.deadline+1).s;
  assert(expired.result.reason==='timeout'&&expired.totals.sent===11&&expired.totals.completed===2,'timeout persisted without duplicate dispatch');
 }finally{
  if(owned){await db.run(sql`DELETE FROM sorting_polybox_v1 WHERE telegram_id=${id}`);assert((await endpoint({op:'state'},ctx)).revision===0,'test row cleaned')}
 }
 return {ok:true,checks};
}
