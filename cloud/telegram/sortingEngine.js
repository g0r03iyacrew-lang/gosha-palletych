import { db, EndpointError } from 'sdk';
import { sql } from 'sdk/db';

const VERSION = '0.50.2';
const CITIES = [
  ['Кемерово','KMR'],['Москва','MSK'],['Самара','SMR'],['Казань','KZN'],
  ['Новосибирск','NSK'],['Екатеринбург','EKB'],['Краснодар','KRD'],
  ['Санкт-Петербург','SPB'],['Уфа','UFA'],['Омск','OMS']
];
const LEVEL = {1:[90000,5000,3,5,8],2:[85000,4000,6,5,7],3:[80000,3200,10,4,6]};
const TARGET = 15, REQUIRED = 14;
const safe = n => Number.isSafeInteger(n) && n >= 0;
const error = (msg,code) => new EndpointError(msg,{code});
function blank() {
  return {session:0,status:'lobby',level:1,step:0,correct:0,wrong:0,score:0,combo:0,maxCombo:0,
    totals:{completed:0,wins:0,score:0},task:null,result:null,feedback:null};
}
function random(n){return Math.floor(Math.random()*n)}
function nextTask(s,now,delay) {
  const [,boxTime,pool,min,max]=LEVEL[s.level];
  if(!s.waveLeft) {
    const a=Array.from({length:pool},(_,i)=>i);
    for(let i=a.length-1;i>0;i--){const j=random(i+1);[a[i],a[j]]=[a[j],a[i]]}
    s.cities=a.slice(0,3);s.waveLeft=min+random(max-min+1);s.wave=(s.wave||0)+1;
  }
  s.waveLeft--;
  const target=random(3),readyAt=now+delay;
  s.task={cities:s.cities.map(i=>({name:CITIES[i][0],code:CITIES[i][1]})),
    target,readyAt,expiresAt:readyAt+boxTime,number:100000+random(900000)};
}
function finish(s,reason) {
  const win=reason==='complete' && s.correct>=REQUIRED;
  s.status='finished';s.task=null;
  s.result={win,reason,score:s.score,correct:s.correct,wrong:s.wrong,maxCombo:s.maxCombo};
  s.totals.completed++;s.totals.wins+=Number(win);s.totals.score+=s.score;
}
function start(old,now) {
  const level=old.status==='finished'&&old.result.win?Math.min(3,old.level+1):old.level;
  const s={...blank(),session:old.session+1,level,status:'active',totals:{...old.totals},
    startedAt:now,deadline:now+LEVEL[level][0],wave:0,waveLeft:0};
  nextTask(s,now,350);return s;
}
function apply(s,choice,now) {
  const t=s.task,late=choice===-1,good=!late&&choice===t.target;
  s.step++;
  if(good){
    s.correct++;s.combo++;s.maxCombo=Math.max(s.maxCombo,s.combo);
    const reaction=Math.max(0,now-t.readyAt);
    const points=40+(reaction<1400?10:0)+(reaction<850?10:0)+Math.min(60,s.combo*5);
    s.score+=points;s.feedback={type:'correct',points};
  }else{
    s.wrong++;s.combo=0;s.deadline-=late?2000:3000;
    s.feedback={type:late?'timeout':'wrong',city:t.cities[t.target].name};
  }
  if(now>=s.deadline)finish(s,'timeout');
  else if(s.step===TARGET)finish(s,'complete');
  else nextTask(s,now,350);
}
// Pure transition, time is supplied only by trusted server code.
export function transition(old,revision,input,now) {
  const s=JSON.parse(JSON.stringify(old));
  if(s.status==='active'&&now>=s.deadline){finish(s,'timeout');return {s,changed:true,code:'TIMEOUT'}}
  if(s.status==='active'&&now>=s.task.expiresAt){apply(s,-1,now);return {s,changed:true,code:'BOX_TIMEOUT'}}
  if(input.op==='state')return {s,changed:false,code:'OK'};
  if(input.revision!==revision)return {s,changed:false,code:'CONFLICT'};
  if(input.op==='start')return s.status==='active'?{s,changed:false,code:'ACTIVE'}:{s:start(s,now),changed:true,code:'OK'};
  if(s.status!=='active'||input.session!==s.session||input.step!==s.step)return {s,changed:false,code:'CONFLICT'};
  if(now<s.task.readyAt)return {s,changed:false,code:'EARLY'};
  apply(s,input.choice,now);return {s,changed:true,code:'OK'};
}
function validate(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw error('Invalid request','BAD_REQUEST');
  const keys={state:['op'],start:['op','revision'],move:['op','revision','session','step','choice']}[input.op];
  if(!Array.isArray(keys)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(input,k)))throw error('Invalid request','BAD_REQUEST');
  if(input.op!=='state'&&!safe(input.revision))throw error('Invalid revision','BAD_REQUEST');
  if(input.op==='move'&&(!safe(input.session)||!safe(input.step)||!safe(input.choice)||input.choice>2))throw error('Invalid move','BAD_REQUEST');
}
async function read(id) {
  const row=await db.get(sql`SELECT revision,state FROM sorting_engine_v1 WHERE telegram_id=${id}`);
  return row?{revision:row.revision,s:JSON.parse(row.state)}:{revision:0,s:blank()};
}
function response(s,revision,code) {
  return {ok:true,version:VERSION,mode:'server',revision,code,serverTime:Date.now(),target:TARGET,required:REQUIRED,
    session:s.session,status:s.status,level:s.level,step:s.step,correct:s.correct,wrong:s.wrong,score:s.score,
    combo:s.combo,maxCombo:s.maxCombo,wave:s.wave||0,waveLeft:s.waveLeft||0,deadline:s.deadline||0,
    task:s.task?{cities:s.task.cities,city:s.task.cities[s.task.target],number:s.task.number,readyAt:s.task.readyAt,expiresAt:s.task.expiresAt}:null,
    feedback:s.feedback,result:s.result,totals:s.totals};
}
export default async function(input,ctx) {
  const id=ctx?.initData?.user?.id;
  if(!safe(id)||id===0)throw error('Telegram authorization required','NO_TELEGRAM_USER');
  validate(input);
  const old=await read(id);
  const t=transition(old.s,old.revision,input,Date.now());
  if(!t.changed)return response(t.s,old.revision,t.code);
  const next=old.revision+1,serialized=JSON.stringify(t.s);
  const result=old.revision===0
    ?await db.run(sql`INSERT INTO sorting_engine_v1 (telegram_id,revision,state) VALUES (${id},${next},${serialized}) ON CONFLICT(telegram_id) DO NOTHING`)
    :await db.run(sql`UPDATE sorting_engine_v1 SET revision=${next},state=${serialized} WHERE telegram_id=${id} AND revision=${old.revision}`);
  if(result.rowsAffected!==1){const fresh=await read(id);return response(fresh.s,fresh.revision,'CONFLICT')}
  return response(t.s,next,t.code);
}
