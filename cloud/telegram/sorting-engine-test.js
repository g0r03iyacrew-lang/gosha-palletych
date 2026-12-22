import endpoint, { transition } from './sortingEngine.js';
import { db } from 'sdk';
import { sql } from 'sdk/db';
export default async function(){
  const id=9007199254740991,other=9007199254740990;
  const ctx={initData:{user:{id}}},ctx2={initData:{user:{id:other}}};
  let checks=0,owned=false;
  function assert(v,name){if(!v)throw new Error(name);checks++;console.log('PASS '+name)}
  async function denied(input,c){try{await endpoint(input,c);return false}catch(e){return true}}
  try {
    assert(await denied({op:'state'},{}),'verified identity required');
    assert(await denied({op:'start',revision:0,coins:100},ctx),'no client balance injection');
    assert(await denied({op:'state',telegramId:other},ctx),'no client identity injection');
    assert(await denied({op:'move',revision:0,session:1,step:0,choice:3},ctx),'invalid direction rejected');
    const empty=await endpoint({op:'state'},ctx);
    assert(empty.revision===0&&empty.status==='lobby','test owner empty');
    assert((await endpoint({op:'state'},ctx2)).revision===0,'second owner empty');
    const a=await endpoint({op:'start',revision:0},ctx);
    owned=a.revision===1&&a.status==='active';
    assert(owned&&a.target===15&&a.required===14,'start 15-parcel shift');
    assert(a.task.cities.length===3&&a.task.target===undefined,'three cities, private target index');
    assert((await endpoint({op:'start',revision:0},ctx)).code==='CONFLICT','stale start blocked');
    assert((await endpoint({op:'state'},ctx)).revision===1,'state persists');
    const row=await db.get(sql`SELECT state FROM sorting_engine_v1 WHERE telegram_id=${id}`);
    const original=JSON.parse(row.state),adjusted=JSON.parse(row.state);
    // Only the isolated synthetic test row is adjusted to avoid waiting in a QA invocation.
    adjusted.task.readyAt=Date.now()-50;adjusted.task.expiresAt=Date.now()+10000;adjusted.deadline=Date.now()+60000;
    await db.run(sql`UPDATE sorting_engine_v1 SET state=${JSON.stringify(adjusted)} WHERE telegram_id=${id} AND revision=1`);
    const move={op:'move',revision:1,session:a.session,step:0,choice:adjusted.task.target};
    const b=await endpoint(move,ctx);
    assert(b.revision===2&&b.step===1&&b.correct===1&&b.score>0,'verified move persisted in live DB');
    const replay=await endpoint(move,ctx);
    assert(replay.code==='CONFLICT'&&replay.revision===2&&replay.score===b.score,'replay cannot score twice');
    assert((await endpoint({op:'state'},ctx2)).revision===0,'owner isolation after writes');
    const t0=original.task.readyAt;
    let s=original,rev=1;
    const early=transition(s,rev,{op:'move',revision:rev,session:s.session,step:s.step,choice:s.task.target},t0-1);
    assert(!early.changed&&early.code==='EARLY','move before ready rejected');
    const wrong=transition(s,rev,{op:'move',revision:rev,session:s.session,step:s.step,choice:(s.task.target+1)%3},t0+100);
    assert(wrong.s.wrong===1&&wrong.s.score===0&&wrong.s.deadline===s.deadline-3000,'wrong direction penalty');
    const late=transition(s,rev,{op:'state'},s.task.expiresAt+1);
    assert(late.s.wrong===1&&late.s.step===1&&late.s.deadline===s.deadline-2000,'server box timeout penalty');
    const expired=transition(s,rev,{op:'state'},s.deadline+1);
    assert(expired.s.result.reason==='timeout'&&expired.s.totals.completed===1,'server shift timeout');
    for(let i=0;i<15;i++){
      const n=transition(s,rev,{op:'move',revision:rev,session:s.session,step:s.step,choice:s.task.target},s.task.readyAt+100);
      if(!n.changed)throw new Error('test transition failed');s=n.s;rev++;
    }
    assert(s.status==='finished'&&s.result.win&&s.correct===15&&s.maxCombo===15,'full shift verified');
    assert(s.totals.completed===1&&s.totals.wins===1&&s.totals.score===s.score,'result awarded exactly once');
    assert(!transition(s,rev,{op:'move',revision:rev-1,session:s.session,step:14,choice:0},t0+10000).changed,'finished replay blocked');
    assert(transition(s,rev,{op:'start',revision:rev},t0+10000).s.level===2,'next server level');
  } finally{
    if(owned){
      await db.run(sql`DELETE FROM sorting_engine_v1 WHERE telegram_id=${id}`);
      assert((await endpoint({op:'state'},ctx)).revision===0,'test row cleaned');
    }
  }
  return {ok:true,checks};
}
