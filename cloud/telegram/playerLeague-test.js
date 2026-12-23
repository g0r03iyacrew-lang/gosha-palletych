import sort,{blank,transition,recordLeague,leagueView,weekIndex,weekStart,WEEK} from './polyboxEngine.js';
import league,{rankRows} from './playerLeague.js';
import {db} from 'sdk';
import {sql} from 'sdk/db';
export default async function(){
 let checks=0;const assert=(ok,label)=>{if(!ok)throw Error(label);checks++;console.log('PASS '+label)};
 const now=Date.now(),start=weekStart(weekIndex(now)),id=9007199254740710,ids=Array.from({length:24},(_,i)=>id+i);
 const ctx={initData:{user:{id}}},req={op:'state',period:'current'};
 const deny=async(i,c)=>{try{await league(i,c);return false}catch{return true}};
 assert(weekIndex(start-1)===weekIndex(now)-1&&weekIndex(start)===weekIndex(now),'Monday midnight Moscow');
 const s=blank();delete s.league;
 assert(leagueView(s,now).rp===0,'old save backward compatible');
 s.correct=30;s.wrong=30;assert(recordLeague(s,now).leagueRp===125,'accuracy determines RP');
 s.wrong=0;for(let i=0;i<10;i++)recordLeague(s,now);
 assert(leagueView(s,now).rp===1500&&leagueView(s,now).counted===10&&leagueView(s,now).wins===11,'best ten shift cap');
 assert(recordLeague(s,now).leagueDelta===0,'extra equal shift adds zero RP');
 assert(leagueView(s,now).division.id==='legend'&&leagueView(s,now).badges.every(b=>b.unlocked),'division milestones');
 const name=s.league.alias;
 assert(leagueView(s,now+WEEK).rp===0&&leagueView(s,now+WEEK,'previous').rp===1500,'weekly reset and previous results');
 recordLeague(s,now+WEEK);
 assert(s.league.alias===name&&leagueView(s,now+WEEK,'previous').rp===1500&&leagueView(s,now+WEEK).bestRP===1500,'stable pseudonym and permanent badges');
 recordLeague(s,now+3*WEEK);
 assert(leagueView(s,now+3*WEEK,'previous').rp===0,'missed week not reused');
 assert(await deny(req,{}),'verified identity required');
 assert(await deny({...req,rp:9999},ctx),'score injection blocked');
 assert(await deny({...req,telegramId:id+1},ctx),'owner injection blocked');
 assert(await deny({op:'claim',period:'current'},ctx),'read only');
 assert(await deny({op:'state',period:'future'},ctx),'invalid period blocked');
 for(const owner of ids)assert(!(await db.get(sql`SELECT telegram_id FROM sorting_polybox_v1 WHERE telegram_id=${owner}`)),'reserved QA owner empty '+(owner-id));
 const owned=[];
 try{
  let st=transition(blank(),0,{op:'start',revision:0},now).s,rev=1;
  const move=(state,r)=>{const t=state.sources[state.sourceIndex][state.itemIndex];return {op:'move',revision:r,session:state.session,step:state.step,itemId:t.id,choice:t.route}};
  const total=st.sources.flat().length;
  for(let i=0;i<total-1;i++){st=transition(st,rev,move(st,rev),now).s;rev++}
  const timed=transition(st,rev,{op:'state'},st.deadline).s;
  assert(timed.status==='finished'&&!timed.result.win&&leagueView(timed,now).rp===0,'timeout earns no RP');
  assert(leagueView(st,now).rp===0,'partial shift earns no RP');
  await db.run(sql`INSERT INTO sorting_polybox_v1 (telegram_id,revision,state) VALUES (${id},${rev},${JSON.stringify(st)})`);owned.push(id);
  const final=move(st,rev),both=await Promise.all([sort(final,ctx),sort(final,ctx)]);
  const fresh=await sort({op:'state'},ctx);
  assert(both.filter(v=>v.code==='OK').length===1&&fresh.league.rp===150&&fresh.league.wins===1&&fresh.totals.wins===1,'concurrent final move earns RP exactly once');
  assert((await sort(final,ctx)).code==='CONFLICT'&&(await sort({op:'state'},ctx)).league.rp===150,'replay blocked');
  assert(fresh.daily.completed&&fresh.result.leagueDelta===150,'daily progress preserved and result has RP');
  const historic=weekIndex(Date.UTC(2000,0,3)),at=weekStart(historic)+1000;
  for(let i=1;i<=23;i++){
   const o=blank();o.correct=40;o.wrong=i<=2?0:i;
   recordLeague(o,at);if(i%2===0)recordLeague(o,at+WEEK);
   await db.run(sql`INSERT INTO sorting_polybox_v1 (telegram_id,revision,state) VALUES (${id+i},1,${JSON.stringify(o)})`);owned.push(id+i);
  }
  const ranks=await rankRows(historic,id+23,true);
  assert(ranks.length===21&&ranks[0].participants===23,'top twenty plus own outside list');
  assert(ranks[0].position===1&&ranks[1].position===1&&ranks[2].position===3,'equal RP tie rank');
  assert(ranks[20].telegram_id===id+23&&ranks[20].ordinal===23,'own rank outside top twenty');
  assert((await rankRows(historic,id+23)).length===0,'QA owners excluded from public ranks');
  const result=await league(req,ctx);
  assert(result.version==='0.50.8'&&result.rp===150&&result.position===null,'QA private progress and public eligibility separated');
  assert(result.leaders.every(r=>Object.keys(r).sort().join(',')==='alias,me,position,rp,wins'),'no raw identity in leaderboard');
  assert((await league({op:'state',period:'previous'},ctx)).rp===0,'previous endpoint isolated');
 }finally{
  for(const owner of owned)await db.run(sql`DELETE FROM sorting_polybox_v1 WHERE telegram_id=${owner}`);
  let clean=true;for(const owner of owned)clean&&=!(await db.get(sql`SELECT telegram_id FROM sorting_polybox_v1 WHERE telegram_id=${owner}`));
  assert(clean,'PASS test rows cleaned'.slice(5));
 }
 return {ok:true,checks};
}
