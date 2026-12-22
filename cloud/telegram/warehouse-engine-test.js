import endpoint,{blank,transition,validate,CATALOG} from './warehouseEngine.js';
import {db} from 'sdk';
import {sql} from 'sdk/db';
export default async function(){
  const id=9007199254740991,other=9007199254740990;
  const ctx={initData:{user:{id}}},ctx2={initData:{user:{id:other}}};
  let checks=0,owned=false;
  function assert(v,name){if(!v)throw new Error(name);checks++;console.log('PASS '+name)}
  async function denied(input,c){try{await endpoint(input,c);return false}catch(e){return true}}
  const move=(v,choice=v.task.addr[v.stage])=>({op:'choose',revision:v.revision,session:v.session,step:v.step,stage:v.stage,choice});
  try{
    assert(await denied({op:'state'},{}),'verified identity required');
    assert(await denied({op:'state',telegramId:other},ctx),'owner injection rejected');
    assert(await denied({op:'start',revision:0,coins:100},ctx),'wallet injection rejected');
    assert(await denied({op:'choose',revision:0,session:1,step:0,stage:4,choice:1},ctx),'malformed stage rejected');
    let a=await endpoint({op:'state'},ctx);
    assert(a.revision===0&&a.status==='lobby'&&a.stockCount===0,'synthetic owner empty');
    assert((await endpoint({op:'state'},ctx2)).revision===0,'second synthetic owner empty');
    a=await endpoint({op:'start',revision:0},ctx);
    owned=a.revision===1&&a.status==='active';
    assert(owned&&a.target===15&&a.required===15&&a.counts.join(',')==='3,4,3,3','level one and norm');
    assert(a.task.addr[0]===1&&CATALOG.includes(a.task.productId),'server generated first row and article');
    assert((await endpoint({op:'start',revision:0},ctx)).code==='CONFLICT','stale start blocked');
    assert((await endpoint({op:'start',revision:a.revision},ctx)).code==='ACTIVE','active shift cannot reset');
    assert((await endpoint({...move(a),stage:3},ctx)).code==='CONFLICT','cannot skip address stages');
    const invalid=await endpoint(move(a,6),ctx);
    assert(invalid.code==='INVALID_CHOICE'&&invalid.revision===a.revision,'out-of-range choice unchanged');
    const wrong=move(a,a.task.addr[0]===1?2:1),b=await endpoint(wrong,ctx);
    assert(b.wrong===1&&b.stage===0&&b.deadline===a.deadline-3000&&b.stockCount===0,'wrong row penalty');
    assert((await endpoint(wrong,ctx)).revision===b.revision,'wrong replay cannot double penalty');
    let v=b;
    for(let i=0;i<3;i++){v=await endpoint(move(v),ctx);if(v.stage!==i+1||v.stockCount!==0)throw new Error('partial stage wrote inventory')}
    assert(v.stage===3&&v.stockCount===0,'three stages do not add stock');
    const final=move(v),product=v.task.productId,addr=v.task.addr;
    // Two requests with the same revision cannot create inventory twice.
    const pair=await Promise.all([endpoint(final,ctx),endpoint(final,ctx)]);
    v=await endpoint({op:'state'},ctx);
    assert(pair.filter(x=>x.code==='OK').length===1&&v.step===1&&v.stockCount===1,'concurrent placement exactly once');
    assert((await endpoint(final,ctx)).code==='CONFLICT','placement replay blocked');
    const stock=await endpoint({op:'stock',offset:0},ctx);
    assert(stock.inventory.total===1&&stock.inventory.rows[0].productId===product&&stock.inventory.rows[0].qty===1&&stock.inventory.rows[0].address==='M'+addr[0]+'-R'+addr[1]+'-P'+addr[2]+'-Y'+addr[3],'address and article persisted');
    assert((await endpoint({op:'stock',offset:0},ctx2)).inventory.total===0,'inventory owner isolation');
    assert((await endpoint({op:'state'},ctx)).stockCount===1,'reopen state restores stock');
    let s=blank(),rev=0,now=1000000;
    s=transition(s,rev,{op:'start',revision:rev},now).s;rev++;
    let valid=true,expected=0;
    for(let i=0;i<15;i++){
      valid=valid&&s.task.addr.every((n,j)=>n>=1&&n<=[3,4,3,3][j]);
      for(let j=0;j<4;j++){
        now+=50;const t=transition(s,rev,{op:'choose',revision:rev,session:s.session,step:s.step,stage:s.stage,choice:s.task.addr[s.stage]},now);
        if(!t.changed)throw new Error('valid transition failed');s=t.s;rev++;
      }
      expected+=40+10+(i>=4?10:0);
    }
    assert(valid,'generated addresses obey level boundaries');
    assert(s.result.win&&s.step===15&&s.maxCombo===15&&s.score===expected,'complete 15-item shift scoring');
    assert(Object.values(s.stock).flatMap(Object.values).reduce((a,b)=>a+b,0)===15&&s.totals.placed===15,'full shift inventory conserved');
    assert(s.totals.completed===1&&s.totals.wins===1&&s.totals.score===s.score,'result awarded once');
    assert(!transition(s,rev,{op:'choose',revision:rev-1,session:s.session,step:14,stage:3,choice:1},now).changed,'finished replay blocked');
    s=transition(s,rev,{op:'start',revision:rev},now).s;rev++;
    assert(s.level===2&&s.totals.placed===15&&s.deadline===now+90000,'level advances and inventory survives');
    for(let j=0;j<4;j++){s=transition(s,rev,{op:'choose',revision:rev,session:s.session,step:s.step,stage:s.stage,choice:s.task.addr[s.stage]},now+100).s;rev++}
    const expired=transition(s,rev,{op:'state'},s.deadline);
    assert(expired.s.result.reason==='timeout'&&expired.s.totals.placed===16&&expired.s.totals.completed===2,'timeout retains completed placement');
    assert(!transition(expired.s,rev+1,{op:'state'},s.deadline+999).changed,'timeout finalized once');
  }finally{
    if(owned){
      await db.run(sql`DELETE FROM warehouse_engine_v1 WHERE telegram_id=${id}`);
      assert((await endpoint({op:'state'},ctx)).revision===0,'test row cleaned');
    }
  }
  return {ok:true,checks};
}
