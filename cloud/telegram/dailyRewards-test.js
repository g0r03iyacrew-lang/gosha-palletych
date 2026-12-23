import rewards,{dayIndex,blank,transition,view,GIFTS,THEMES,BONUS,activityComplete} from './dailyRewards.js';
import {db} from 'sdk';
import {sql} from 'sdk/db';
export default async function(){
 const a=9007199254740770,b=a+1, ids=[a,b], ctx=id=>({initData:{user:{id}}});
 const log=[];const pass=(ok,label)=>{if(!ok)throw Error('FAIL '+label);log.push('PASS '+label);console.log('PASS '+label)};
 const now=Date.UTC(2026,11,23,10), day=dayIndex(now), D=86400000;
 const call=(i,op,extra={})=>rewards({op,...extra},ctx(i));
 const take=(s,rev,t=now,activity=false)=>transition(s,rev,{op:'claim',revision:rev,day:dayIndex(t)},t,activity);
 const pre=await db.get(sql`SELECT COUNT(*) AS n FROM game_daily_rewards_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
 const pre2=await db.get(sql`SELECT COUNT(*) AS n FROM sorting_polybox_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
 if(pre.n||pre2.n)throw Error('Reserved QA IDs in use');
 try{
  pass(dayIndex(Date.UTC(2026,11,23,20,59,59))+1===dayIndex(Date.UTC(2026,11,23,21,0,0)),'Moscow midnight boundary');
  pass(GIFTS.length===30&&GIFTS[29]===40,'30 day gift schedule');
  let s=blank(),rev=0;
  pass(view(s,rev,now,false).canClaim,'initial gift ready');
  let t=take(s,rev);s=t.s;rev++;pass(t.changed&&s.tokens===5&&s.claims===1&&s.streak===1,'first gift credited');
  pass(!take(s,rev).changed,'same day denied');
  pass(transition(s,rev,{op:'claim',revision:rev,day:day-1},now,false).code==='DAY_CHANGED','stale date denied');
  pass(transition(s,rev,{op:'claim',revision:0,day:day+1},now+D,false).code==='CONFLICT','stale revision denied');
  s=take(s,rev,now+D).s;rev++;pass(s.streak===2,'next day streak');
  pass(view(s,rev,now+3*D,false).streak===0,'missed day current streak zero');
  s=take(s,rev,now+3*D).s;rev++;pass(s.streak===1&&s.bestStreak===2&&s.claims===3,'missed day retains calendar');
  for(let i=4;i<=30;i++){const time=now+i*D;s=take(s,rev++,time).s;}
  const finalDay=now+30*D, done=view(s,rev,finalDay,false);pass(done.calendar.claimed===30&&done.totalClaims===30&&done.calendar.cycle===1,'calendar day 30 visible');
  pass(done.badges[2].unlocked&&done.badges[1].unlocked,'milestones unlocked');
  const tomorrow=view(s,rev,finalDay+D,false);pass(tomorrow.calendar.cycle===2&&tomorrow.calendar.claimed===0,'new cycle starts');
  const next=take(s,rev,finalDay+D).s;pass(next.claims===31&&next.tokens===s.tokens+5,'cycle repeats without losing earned tokens');
  const locked=transition(blank(),0,{op:'redeem',revision:0,theme:'mint'},now,false);pass(locked.code==='NOT_ENOUGH','insufficient balance denied');
  pass(transition(blank(),0,{op:'select',revision:0,theme:'mint'},now,false).code==='LOCKED','locked theme denied');
  const purchase=transition(s,rev,{op:'redeem',revision:rev,theme:'mint'},finalDay,false);
  pass(purchase.changed&&purchase.s.tokens===s.tokens-25&&purchase.s.selected==='mint','theme purchased and applied');
  pass(!transition(purchase.s,rev+1,{op:'redeem',revision:rev+1,theme:'mint'},finalDay,false).changed,'no double charge');
  const classic=transition(purchase.s,rev+1,{op:'select',revision:rev+1,theme:'classic'},finalDay,false);
  pass(classic.changed&&classic.s.tokens===purchase.s.tokens&&classic.s.selected==='classic','free owned theme selection');
  pass(!activityComplete({daily:{day,last:day,correct:15,sent:2,combo:8}},day),'partial activity denied');
  pass(!activityComplete({daily:{day:day-1,last:day-1,correct:15,sent:3,combo:8}},day),'previous day activity denied');
  pass(!transition(blank(),0,{op:'bonus',revision:0,day},now,false).changed,'no activity bonus without verified tasks');
  pass(transition(blank(),0,{op:'bonus',revision:0,day},now,true).s.tokens===BONUS,'activity bonus credited');
  let denied=false;try{await rewards({op:'state'},{});}catch{denied=true}pass(denied,'auth required');
  denied=false;try{await call(a,'claim',{revision:0,day,amount:1000000});}catch{denied=true}pass(denied,'client amount injection denied');
  denied=false;try{await call(a,'state',{telegramId:b});}catch{denied=true}pass(denied,'client owner injection denied');
  const A=await call(a,'state');pass(A.version==='0.50.7'&&A.tokens===0,'real server state');
  const batch=await Promise.all([call(a,'claim',{revision:A.revision,day:A.day}),call(a,'claim',{revision:A.revision,day:A.day})]);
  const first=await call(a,'state');pass(first.totalClaims===1&&first.tokens===5&&batch.some(x=>x.code==='OK'),'concurrent daily claim exactly once');
  pass((await call(b,'state')).tokens===0,'independent accounts');
  pass((await call(a,'bonus',{revision:first.revision,day:first.day})).code==='NOT_ELIGIBLE','real bonus requires server tasks');
  const taskState={daily:{day:first.day,last:first.day,correct:15,sent:3,combo:8}};
  await db.run(sql`INSERT INTO sorting_polybox_v1 (telegram_id,revision,state) VALUES (${a},1,${JSON.stringify(taskState)})`);
  const ready=await call(a,'state');pass(ready.bonus.eligible,'server tasks recognized');
  await Promise.all([call(a,'bonus',{revision:ready.revision,day:ready.day}),call(a,'bonus',{revision:ready.revision,day:ready.day})]);
  const bonus=await call(a,'state');pass(bonus.tokens===5+BONUS&&bonus.bonus.claimed&&bonus.bonus.total===1,'concurrent bonus exactly once');
  pass((await call(a,'redeem',{revision:bonus.revision,theme:'mint'})).code==='NOT_ENOUGH','real redemption denies low balance');
  const seed={...blank(),claims:10,tokens:80};
  await db.run(sql`UPDATE game_daily_rewards_v1 SET state=${JSON.stringify(seed)},revision=10 WHERE telegram_id=${a}`);
  const bought=await call(a,'redeem',{revision:10,theme:'ice'});
  pass(bought.tokens===20&&bought.themes.find(x=>x.id==='ice').selected,'real theme redemption');
  pass((await call(a,'redeem',{revision:bought.revision,theme:'ice'})).tokens===20,'real repeat no charge');
  pass((await call(a,'select',{revision:bought.revision,theme:'classic'})).themes[0].selected,'real theme selection');
 }finally{
  await db.run(sql`DELETE FROM game_daily_rewards_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
  await db.run(sql`DELETE FROM sorting_polybox_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
 }
 const post=await db.get(sql`SELECT COUNT(*) AS n FROM game_daily_rewards_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
 const post2=await db.get(sql`SELECT COUNT(*) AS n FROM sorting_polybox_v1 WHERE telegram_id BETWEEN ${a} AND ${b}`);
 pass(post.n===0&&post2.n===0,'test rows cleaned');
 return {ok:true,tests:log};
}
