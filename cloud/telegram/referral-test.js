import {db} from 'sdk';
import {sql} from 'sdk/db';
import referral from './referral.js';
import {blank,transition} from './polyboxEngine.js';

export default async function(){
 const ids=Array.from({length:9},(_,i)=>9007199254740800+i);
 const [a,b,c,d,e,f,g,h,j]=ids;
 const log=[];const pass=(ok,label)=>{if(!ok)throw Error('FAIL '+label);log.push('PASS '+label);console.log('PASS '+label)};
 const call=(id,param,input={op:'state'})=>referral(input,{initData:{user:{id},start_param:param}});
 const pre=await db.get(sql`SELECT COUNT(*) AS n FROM game_referral_v1 WHERE telegram_id BETWEEN ${a} AND ${j}`);
 const pre2=await db.get(sql`SELECT COUNT(*) AS n FROM sorting_polybox_v1 WHERE telegram_id BETWEEN ${a} AND ${j}`);
 const pre3=await db.get(sql`SELECT COUNT(*) AS n FROM users WHERE telegram_id BETWEEN ${a} AND ${j}`);
 if(pre.n||pre2.n||pre3.n)throw Error('Reserved QA IDs in use');
 try{
  let denied=false;try{await referral({op:'state'},{});}catch{denied=true}pass(denied,'auth required');
  denied=false;try{await call(a,'',{op:'state',inviter:a});}catch{denied=true}pass(denied,'reject unsigned caller attribution');
  const A=await call(a);pass(A.ok&&A.version==='0.50.6'&&/^[a-z0-9]{21}$/.test(A.code),'personal link');
  const B=await call(b);pass(B.code!==A.code,'unique codes');
  pass((await call(a)).code===A.code,'stable code');
  await call(a,'gp_'+A.code);pass((await call(a)).invited===0,'no self referral');
  const C=await call(c,'gp_'+A.code);pass(C.joinedByInvite&&C.yourInviteStatus==='pending','signed new invite');
  pass((await call(a)).invited===1,'new invited counted');
  await call(c,'gp_'+A.code);pass((await call(a)).invited===1,'no repeat');
  await call(c,'gp_'+B.code);pass((await call(b)).invited===0,'no reassignment');
  await db.run(sql`INSERT INTO users (telegram_id) VALUES (${d})`);
  pass(!(await call(d,'gp_'+A.code)).joinedByInvite,'existing player excluded');
  pass(!(await call(e,'gp_000000000000000000000')).joinedByInvite,'unknown link ignored');
  pass(!(await call(e,'gp_'+A.code)).joinedByInvite,'first entry locked');
  pass(!(await call(f)).joinedByInvite,'organic registration');
  pass(!(await call(f,'gp_'+A.code)).joinedByInvite,'organic cannot reassign');
  await Promise.all([call(g,'gp_'+A.code),call(g,'gp_'+B.code)]);
  pass((await call(a)).invited+(await call(b)).invited===2,'concurrent attribution counted once');
  let s=blank(),rev=0,now=1700000000000;
  let t=transition(s,rev,{op:'start',revision:rev},now);s=t.s;rev++;
  t=transition(s,rev,{op:'state'},now+250000);
  await db.run(sql`INSERT INTO sorting_polybox_v1 (telegram_id,revision,state) VALUES (${c},1,${JSON.stringify(t.s)})`);
  pass((await call(a)).activated===0,'timeout not qualified');
  s=transition(t.s,rev,{op:'start',revision:rev},now+260000).s;rev++;
  while(s.status==='active'){
   const item=s.sources[s.sourceIndex][s.itemIndex];
   t=transition(s,rev,{op:'move',revision:rev,session:s.session,step:s.step,itemId:item.id,choice:item.route},now+260000+rev);s=t.s;rev++;
  }
  pass(s.result.win&&s.totals.wins===1,'real server full shift verified');
  await db.run(sql`UPDATE sorting_polybox_v1 SET state=${JSON.stringify(s)} WHERE telegram_id=${c}`);
  const activated=await call(a);pass(activated.activated===1&&activated.pending===activated.invited-1,'qualified from persisted server win');
  pass((await call(c)).yourInviteStatus==='active','new player active status');
  pass(activated.milestones[0].unlocked&&!activated.milestones[1].unlocked,'first milestone');
  pass((await call(a)).activated===1,'qualification idempotent');
 }finally{
  await db.run(sql`DELETE FROM game_referral_v1 WHERE telegram_id BETWEEN ${a} AND ${j}`);
  await db.run(sql`DELETE FROM sorting_polybox_v1 WHERE telegram_id BETWEEN ${a} AND ${j}`);
  await db.run(sql`DELETE FROM users WHERE telegram_id=${d}`);
 }
 const post=await db.get(sql`SELECT COUNT(*) AS n FROM game_referral_v1 WHERE telegram_id BETWEEN ${a} AND ${j}`);
 pass(post.n===0,'test rows cleaned');
 return {ok:true,tests:log};
}
