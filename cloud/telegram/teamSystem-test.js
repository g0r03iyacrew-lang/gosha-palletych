import team,{handle,rankRows,roster,LIMIT} from './teamSystem.js';
import sort,{blank,recordLeague,transition,weekIndex,weekStart,WEEK} from './polyboxEngine.js';
import {db} from 'sdk';
import {sql} from 'sdk/db';
export default async function(){
 let checks=0;const assert=(ok,label)=>{if(!ok)throw Error(label);checks++;console.log('PASS '+label)};
 const now=Date.now(),week=weekIndex(now),next=weekStart(week+1)+1000;
 const ids=Array.from({length:14},(_,i)=>9007199254740740+i),[captain,member,other, rival]=ids;
 const ctx=id=>({initData:{user:{id}}});
 const call=(i,id,at=now)=>handle(i,ctx(id),at);
 const state=(id,at=now)=>call({op:'state'},id,at);
 const cmd=(op,revision,extra={},w=week)=>({op,revision,week:w,...extra});
 const deny=async(i,c)=>{try{await team(i,c);return false}catch{return true}};
 assert(await deny({op:'state'},{}),'verified Telegram required');
 assert(await deny({...cmd('create',0,{name:'Склад А'}),rp:999},ctx(captain)),'RP injection rejected');
 assert(await deny({...cmd('join',0,{code:'ABCDEFGHIJKL'}),telegramId:member},ctx(captain)),'owner injection rejected');
 assert(await deny(cmd('create',0,{name:'<script>'}),ctx(captain)),'unsafe name rejected');
 assert(await deny(cmd('join',0,{code:'BAD'}),ctx(captain)),'malformed code rejected');
 assert(await deny(cmd('kick',0),ctx(captain)),'unsupported role action rejected');
 for(const id of ids){
  assert(!(await db.get(sql`SELECT telegram_id FROM game_team_members_v1 WHERE telegram_id=${id}`))&&!(await db.get(sql`SELECT telegram_id FROM sorting_polybox_v1 WHERE telegram_id=${id}`)),'reserved QA account clean '+(id-captain));
 }
 const owned=new Set(),played=new Set();
 const save=async(id,s)=>{
  const raw=JSON.stringify(s);await db.run(sql`INSERT INTO sorting_polybox_v1(telegram_id,revision,state) VALUES(${id},1,${raw}) ON CONFLICT(telegram_id) DO UPDATE SET revision=revision+1,state=excluded.state`);played.add(id)
 };
 const award=async(id,n,at=now)=>{
  const row=await db.get(sql`SELECT state FROM sorting_polybox_v1 WHERE telegram_id=${id}`),s=row?JSON.parse(row.state):blank();
  s.correct=40;s.wrong=0;for(let i=0;i<n;i++)recordLeague(s,at);await save(id,s)
 };
 try{
  assert((await state(captain)).canJoin,'initial lobby');
  await award(captain,2);
  const a=await Promise.all([call(cmd('create',0,{name:'Склад Север'}),captain),call(cmd('create',0,{name:'Склад Восток'}),captain)]);owned.add(captain);
  assert(a.filter(v=>v.code==='CREATED').length===1,'concurrent create only one team');
  const first=await state(captain),code=first.team.inviteCode;
  assert(first.team.role==='captain'&&first.team.members===1&&first.team.rp===0&&first.team.wins===0,'captain and no retroactive RP');
  assert((await call(cmd('leave',first.revision),captain)).code==='CAPTAIN_LOCKED','captain cannot orphan team');
  assert((await call(cmd('join',0,{code:'ZZZZZZZZZZZZ'}),member)).code==='NOT_FOUND','unknown code rejected');
  assert((await call(cmd('join',0,{code},week-1),member)).code==='WEEK_CHANGED','stale week rejected');
  await award(member,1);
  const b=await Promise.all([call(cmd('join',0,{code}),member),call(cmd('join',0,{code}),member)]);owned.add(member);
  assert(b.filter(v=>v.code==='JOINED').length===1,'concurrent join only one membership');
  assert((await state(member)).team.rp===0,'prejoin wins and RP excluded');
  assert((await call(cmd('create',1,{name:'Чужой склад'}),member)).code==='ALREADY_MEMBER','one team per account');
  // Real final sorting action persists the league change. The team only reads the server ledger.
  const at=Date.now();let s=transition(blank(),0,{op:'start',revision:0},at).s,rev=1;
  const prev=await db.get(sql`SELECT state FROM sorting_polybox_v1 WHERE telegram_id=${member}`);
  s.league=JSON.parse(prev.state).league;
  const move=(st,r)=>{const t=st.sources[st.sourceIndex][st.itemIndex];return {op:'move',revision:r,session:st.session,step:st.step,itemId:t.id,choice:t.route}};
  const n=s.sources.flat().length;for(let i=0;i<n-1;i++){s=transition(s,rev,move(s,rev),at).s;rev++}
  await db.run(sql`UPDATE sorting_polybox_v1 SET revision=${rev},state=${JSON.stringify(s)} WHERE telegram_id=${member}`);
  assert((await state(member)).team.rp===0,'unfinished sorting not counted');
  const last=move(s,rev),done=await Promise.all([sort(last,ctx(member)),sort(last,ctx(member))]);
  assert(done.filter(v=>v.code==='OK').length===1&&(await state(member)).team.rp===150,'verified final move contributes exactly once');
  assert((await sort(last,ctx(member))).code==='CONFLICT'&&(await state(member)).team.rp===150,'replay cannot increase team score');
  await award(captain,3);await award(member,3);
  const total=await state(captain);
  assert(total.team.rp===1050&&total.team.wins===7&&total.team.contributors===2,'shared server totals and contributor count');
  assert(total.team.tasks.find(t=>t.id==='rp').complete&&!total.team.tasks.find(t=>t.id==='wins').complete,'collective goal thresholds');
  const rivalState=await call(cmd('create',0,{name:'Склад Юг'}),rival);owned.add(rival);
  assert(rivalState.team.rp===0&&rivalState.team.inviteCode!==code,'distinct teams isolated');
  const fill=ids.filter(id=>![captain,member,rival].includes(id));
  const joined=await Promise.all(fill.map(async id=>({id,v:await call(cmd('join',0,{code}),id)})));
  joined.filter(x=>x.v.code==='JOINED').forEach(x=>owned.add(x.id));
  assert(joined.filter(x=>x.v.code==='JOINED').length===LIMIT-2,'concurrent last slots never exceed limit');
  assert((await state(captain)).team.slots===LIMIT,'team has exactly eight reserved slots');
  const third=joined.find(x=>x.v.code==='JOINED').id;await award(third,1);
  assert((await state(captain)).team.tasks.every(t=>t.complete),'all collective goals completed');
  const before=await state(member),depart=await call(cmd('leave',before.revision),member);
  assert(depart.code==='LEFT'&&!depart.team&&!depart.canJoin,'departing member locked until next week');
  const after=await state(captain);
  assert(after.team.rp===1200&&after.team.members===7&&after.team.slots===8,'departed points frozen and slot reserved');
  await award(member,2);
  assert((await state(captain)).team.rp===1200,'subsequent departed wins not credited');
  assert((await call(cmd('join',depart.revision,{code:rivalState.team.inviteCode}),member)).code==='WEEK_LOCKED','midweek team hopping blocked');
  const unused=joined.find(x=>x.v.code!=='JOINED').id;
  assert((await call(cmd('join',0,{code}),unused)).code==='FULL','departed slot not refilled this week');
  await award(rival,2);
  const ranks=await rankRows(week,code,true);
  assert(ranks.some(x=>x.team_code===code&&x.rp===1200)&&ranks.some(x=>x.team_code===rivalState.team.inviteCode&&x.rp===300),'ranking derived from verified sums');
  assert((await state(captain)).leaders.every(x=>Object.keys(x).sort().join(',')==='me,members,name,position,rp'),'public leaderboard excludes IDs and codes');
  assert(!(await rankRows(week,code)).some(x=>x.team_code===code),'QA teams excluded from public ranks');
  assert((await state(captain,next)).team.rp===0&&(await state(captain,next)).team.slots===7,'Monday resets progress and frees departed slots');
  const rejoin=await call(cmd('join',depart.revision,{code:rivalState.team.inviteCode},week+1),member,next);
  assert(rejoin.code==='JOINED'&&rejoin.team.rp===0,'next week switching allowed without old RP');
  await award(member,1,next);
  assert((await state(rival,next)).team.rp===150,'next week contribution follows new team');
  assert((await state(captain,next)).team.rp===0,'old team receives no transferred RP');
  assert((await roster(code,week+1)).every(x=>x.telegram_id!==member),'roster removes former member next week');
 }finally{
  // IDs were verified unused before starting. Never delete any ordinary player account.
  for(const id of ids){await db.run(sql`DELETE FROM game_team_members_v1 WHERE telegram_id=${id}`);await db.run(sql`DELETE FROM sorting_polybox_v1 WHERE telegram_id=${id}`)}
  let clean=true;for(const id of ids)clean&&=!(await db.get(sql`SELECT telegram_id FROM game_team_members_v1 WHERE telegram_id=${id}`))&&!(await db.get(sql`SELECT telegram_id FROM sorting_polybox_v1 WHERE telegram_id=${id}`));
  assert(clean,'test rows cleaned');
 }
 return {ok:true,checks};
}
