import { db, EndpointError } from 'sdk';
import { sql } from 'sdk/db';

const VERSION='0.50.3', TARGET=15;
export const CATALOG=['shoes','shirt','bottle','cap','mug','headphones','book','bag','gloves','ball'];
const LEVEL={
  1:{counts:[3,4,3,3],time:90000,m:[5,7],r:[2,4]},
  2:{counts:[3,5,4,4],time:90000,m:[4,6],r:[2,3]},
  3:{counts:[4,6,4,5],time:85000,m:[4,5],r:[1,3]}
};
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const error=(msg,code)=>new EndpointError(msg,{code});
const roll=n=>1+Math.floor(Math.random()*n);
const range=([a,b])=>a+Math.floor(Math.random()*(b-a+1));
const different=(n,old)=>{const a=roll(n-1);return a>=old?a+1:a};
const copy=o=>JSON.parse(JSON.stringify(o));
const address=a=>'M'+a[0]+'-R'+a[1]+'-P'+a[2]+'-Y'+a[3];
export function blank(){
  return {session:0,status:'lobby',level:1,step:0,stage:0,wrong:0,score:0,combo:0,maxCombo:0,
    totals:{completed:0,wins:0,score:0,placed:0},stock:{},task:null,result:null,feedback:null};
}
function nextTask(s,now){
  const c=LEVEL[s.level];
  if(!s.mLeft){
    s.m=s.wave?different(c.counts[0],s.m):1;
    s.mLeft=range(c.m);s.wave=(s.wave||0)+1;
    s.r=roll(c.counts[1]);s.rLeft=range(c.r);
  }else if(!s.rLeft){
    s.r=different(c.counts[1],s.r);s.rLeft=range(c.r);
  }
  s.mLeft--;s.rLeft--;s.stage=0;
  s.task={productId:CATALOG[roll(CATALOG.length)-1],addr:[s.m,s.r,roll(c.counts[2]),roll(c.counts[3])],startedAt:now};
}
function start(old,now){
  const level=old.result?.win?Math.min(3,old.level+1):old.level;
  const s={...blank(),session:old.session+1,level,status:'active',deadline:now+LEVEL[level].time,
    totals:old.totals,stock:old.stock,wave:0,mLeft:0,rLeft:0};
  nextTask(s,now);return s;
}
function finish(s,reason){
  const win=reason==='complete'&&s.step===TARGET;
  s.status='finished';s.task=null;
  s.result={win,reason,placed:s.step,wrong:s.wrong,score:s.score,maxCombo:s.maxCombo};
  s.totals.completed++;s.totals.wins+=Number(win);s.totals.score+=s.score;
}
export function validate(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw error('Invalid request','BAD_REQUEST');
  const keys={state:['op'],stock:['op','offset'],start:['op','revision'],choose:['op','revision','session','step','stage','choice']}[input.op];
  if(!Array.isArray(keys)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(input,k)))throw error('Invalid request','BAD_REQUEST');
  if(input.op==='stock'&&(!safe(input.offset)||input.offset>480*CATALOG.length))throw error('Invalid offset','BAD_REQUEST');
  if(['start','choose'].includes(input.op)&&!safe(input.revision))throw error('Invalid revision','BAD_REQUEST');
  if(input.op==='choose'&&(!safe(input.session)||!safe(input.step)||input.step>=TARGET||!safe(input.stage)||input.stage>3||!safe(input.choice)||input.choice<1||input.choice>6))throw error('Invalid choice','BAD_REQUEST');
}
export function transition(old,revision,input,now){
  const s=copy(old);
  const out=(changed=false,code='OK')=>({s,changed,code});
  if(s.status==='active'&&now>=s.deadline){finish(s,'timeout');return out(true,'TIMEOUT')}
  if(input.op==='state'||input.op==='stock')return out();
  if(input.revision!==revision)return out(false,'CONFLICT');
  if(input.op==='start')return s.status==='active'?out(false,'ACTIVE'):{s:start(s,now),changed:true,code:'OK'};
  if(s.status!=='active'||input.session!==s.session||input.step!==s.step||input.stage!==s.stage)return out(false,'CONFLICT');
  if(input.choice>LEVEL[s.level].counts[s.stage])return out(false,'INVALID_CHOICE');
  const t=s.task,stage=s.stage,need=t.addr[stage];
  if(input.choice!==need){
    s.wrong++;s.combo=0;s.deadline-=3000;s.feedback={type:'wrong',stage,need,got:input.choice};
    if(now>=s.deadline)finish(s,'timeout');
    return out(true);
  }
  if(stage<3){s.stage++;s.feedback={type:'stage',stage};return out(true)}
  // Commit address stock and the round progression in the SAME row/revision.
  const key=address(t.addr),cell=s.stock[key]||(s.stock[key]={});
  cell[t.productId]=(cell[t.productId]||0)+1;
  const points=40+(now-t.startedAt<=7000?10:0)+(s.combo>=4?10:0);
  s.step++;s.totals.placed++;s.score+=points;s.combo++;s.maxCombo=Math.max(s.maxCombo,s.combo);
  s.feedback={type:'placed',addr:t.addr,productId:t.productId,points};
  if(s.step===TARGET)finish(s,'complete');else nextTask(s,now);
  return out(true);
}
async function read(id){
  const row=await db.get(sql`SELECT revision,state FROM warehouse_engine_v1 WHERE telegram_id=${id}`);
  return row?{revision:row.revision,s:JSON.parse(row.state)}:{revision:0,s:blank()};
}
function response(s,revision,code,input){
  const v={ok:true,version:VERSION,mode:'server',revision,code,serverTime:Date.now(),target:TARGET,required:TARGET,
    session:s.session,status:s.status,level:s.level,step:s.step,stage:s.stage,wrong:s.wrong,score:s.score,combo:s.combo,maxCombo:s.maxCombo,
    counts:LEVEL[s.level].counts,deadline:s.deadline||0,wave:s.wave||0,waveLeft:s.mLeft||0,
    task:s.task,feedback:s.feedback,result:s.result,totals:s.totals,stockCount:s.totals.placed,stockCells:Object.keys(s.stock).length};
  if(input.op==='stock'){
    const rows=[];
    for(const a of Object.keys(s.stock).sort())for(const productId of Object.keys(s.stock[a]).sort())rows.push({address:a,productId,qty:s.stock[a][productId]});
    v.inventory={offset:input.offset,total:rows.length,rows:rows.slice(input.offset,input.offset+24)};
  }
  return v;
}
export default async function(input,ctx){
  const id=ctx?.initData?.user?.id;
  if(!safe(id)||id===0)throw error('Telegram authorization required','NO_TELEGRAM_USER');
  validate(input);
  const old=await read(id),t=transition(old.s,old.revision,input,Date.now());
  if(!t.changed)return response(t.s,old.revision,t.code,input);
  const next=old.revision+1,serialized=JSON.stringify(t.s);
  const result=old.revision===0
    ?await db.run(sql`INSERT INTO warehouse_engine_v1 (telegram_id,revision,state) VALUES (${id},${next},${serialized}) ON CONFLICT(telegram_id) DO NOTHING`)
    :await db.run(sql`UPDATE warehouse_engine_v1 SET revision=${next},state=${serialized} WHERE telegram_id=${id} AND revision=${old.revision}`);
  if(result.rowsAffected!==1){const fresh=await read(id);return response(fresh.s,fresh.revision,'CONFLICT',input)}
  return response(t.s,next,t.code,input);
}
