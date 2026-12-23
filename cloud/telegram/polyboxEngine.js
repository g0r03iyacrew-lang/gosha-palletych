import {db, EndpointError} from 'sdk';
import {sql} from 'sdk/db';

export const VERSION='0.50.4', CAPACITY=12;
export const ROUTES=[
 {code:'111',label:'111',destination:'Блок 1 · предсорт',lane:'internal'},
 {code:'222',label:'222',destination:'Блок 1 · предсорт',lane:'internal'},
 {code:'EKB',label:'Екатеринбург',destination:'Екатеринбург',lane:'city'},
 {code:'KMR',label:'Кемерово',destination:'Кемерово',lane:'city'},
 {code:'115',label:'115',destination:'Квадрат сортировки 115',lane:'square'},
 {code:'118',label:'118',destination:'Квадрат сортировки 118',lane:'square'},
 {code:'NSK',label:'Новосибирск',destination:'Новосибирск',lane:'city'},
 {code:'OMS',label:'Омск',destination:'Омск',lane:'city'},
 {code:'212',label:'212',destination:'Квадрат сортировки 212',lane:'square'},
 {code:'433',label:'433',destination:'Квадрат сортировки 433',lane:'square'},
 {code:'ABK',label:'Абакан',destination:'Абакан',lane:'city'}
];
const CATALOG=[['cap',1],['gloves',1],['book',1],['shirt',2],['mug',2],['bottle',2],['headphones',2],['shoes',4],['bag',4],['ball',4]];
const TOTAL_VOLUME=CAPACITY*ROUTES.length;
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const err=(m,c)=>new EndpointError(m,{code:c});
const copy=o=>JSON.parse(JSON.stringify(o));
function shuffle(list){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
// Moscow calendar days. Daily goals never alter the wallet.
const DAY=86400000, MOSCOW=10800000;
export const DAILY_GOALS={correct:15,sent:3,combo:8};
const dayIndex=now=>Math.floor((now+MOSCOW)/DAY);
export function dailyView(s,now){
 const day=dayIndex(now), d=s.daily||{}, same=d.day===day, last=Number.isSafeInteger(d.last)?d.last:null;
 const values={correct:same&&safe(d.correct)?d.correct:0,sent:same&&safe(d.sent)?d.sent:0,combo:same&&safe(d.combo)?d.combo:0};
 return {day,...values,goals:{...DAILY_GOALS},completed:last===day,streak:last!==null&&day-last>=0&&day-last<=1&&safe(d.streak)?d.streak:0,last,days:safe(d.days)?d.days:0,resetAt:(day+1)*DAY-MOSCOW};
}
function recordDaily(s,now,dispatched){
 const d=dailyView(s,now);
 d.correct++;d.sent+=Number(!!dispatched);d.combo=Math.max(d.combo,s.combo);
 if(!d.completed&&Object.keys(DAILY_GOALS).every(k=>d[k]>=DAILY_GOALS[k])){
  d.streak=d.last===d.day-1?d.streak+1:1;d.last=d.day;d.days++;
 }
 s.daily={day:d.day,correct:d.correct,sent:d.sent,combo:d.combo,streak:d.streak,last:d.last,days:d.days};
}
// League is part of the same compare-and-swap write as the verified shift.
export const LEAGUE_CAP=10, WEEK=7*DAY;
export const DIVISIONS=[{id:'bronze',title:'Бронза',min:0},{id:'silver',title:'Серебро',min:300},{id:'gold',title:'Золото',min:600},{id:'platinum',title:'Платина',min:1000},{id:'legend',title:'Легенда',min:1400}];
export const weekIndex=now=>Math.floor((now+MOSCOW+3*DAY)/WEEK);
export const weekStart=week=>week*WEEK-MOSCOW-3*DAY;
const emptyWeek=week=>({week,scores:[],wins:0,rp:0});
export function leagueView(s,now,period='current'){
 const week=weekIndex(now)-(period==='previous'?1:0), l=s.league||{};
 const w=[l.current,l.previous].find(x=>x?.week===week)||emptyWeek(week);
 const bestRP=safe(l.bestRP)?l.bestRP:0, rp=w.rp||0;
 const division=DIVISIONS.filter(d=>rp>=d.min).pop(),next=DIVISIONS.find(d=>d.min>rp)||null;
 return {week,startsAt:weekStart(week),endsAt:weekStart(week+1),rp,wins:w.wins||0,counted:w.scores?.length||0,cap:LEAGUE_CAP,bestRP,division,next,alias: l.alias?'Кладовщик '+l.alias:null,badges:DIVISIONS.slice(1).map(d=>({...d,unlocked:bestRP>=d.min}))};
}
export function recordLeague(s,now){
 const week=weekIndex(now);
 const l=s.league||{alias:Array.from({length:10},()=>Math.floor(Math.random()*36).toString(36)).join('').toUpperCase(),current:null,previous:null,bestRP:0};
 if(l.current?.week!==week){l.previous=l.current?.week===week-1?l.current:null;l.current=emptyWeek(week)}
 const w=l.current, points=100+Math.floor(50*s.correct/Math.max(1,s.correct+s.wrong)), old=w.rp;
 w.wins++;w.scores=[...w.scores,points].sort((a,b)=>b-a).slice(0,LEAGUE_CAP);w.rp=w.scores.reduce((a,b)=>a+b,0);
 l.bestRP=Math.max(l.bestRP,w.rp);s.league=l;
 return {leagueRp:points,leagueDelta:w.rp-old};
}
export function blank(){
 return {session:0,status:'lobby',level:1,step:0,correct:0,wrong:0,combo:0,maxCombo:0,score:0,sourceIndex:0,itemIndex:0,sources:[],bins:ROUTES.map(()=>({volume:0,items:0,sent:0,contents:[]})),dispatches:[],totals:{completed:0,wins:0,score:0,sorted:0,sent:0},feedback:null,result:null,daily:null,league:null};
}
export function manifest(){
 let id=0;const items=[];
 for(let route=0;route<ROUTES.length;route++){
  let left=CAPACITY;
  while(left){
   const pool=CATALOG.filter(p=>p[1]<=left);
   const p=pool[Math.floor(Math.random()*pool.length)];
   items.push({id:++id,productId:p[0],volume:p[1],route});left-=p[1];
  }
 }
 // First-fit decreasing with divisors 4, 2, 1 packs exactly 12 units per incoming box.
 const packs=[];
 for(const item of shuffle(items).sort((a,b)=>b.volume-a.volume)){
  let pack=packs.find(p=>p.volume+item.volume<=CAPACITY);
  if(!pack){pack={volume:0,goods:[]};packs.push(pack)}
  pack.volume+=item.volume;pack.goods.push(item);
 }
 if(packs.length!==ROUTES.length||packs.some(p=>p.volume!==CAPACITY))throw new Error('Invalid packing');
 return shuffle(packs).map(p=>shuffle(p.goods));
}
function start(old,now){
 return {...blank(),session:old.session+1,level:old.result?.win?Math.min(3,old.level+1):old.level,status:'active',sources:manifest(),deadline:now+240000,totals:copy(old.totals),daily:copy(old.daily||null),league:copy(old.league||null)};
}
function task(s){return s.sources[s.sourceIndex]?.[s.itemIndex]||null}
function finish(s,reason,now){
 const win=reason==='complete'&&s.dispatches.length===ROUTES.length;
 s.status='finished';s.result={win,reason,correct:s.correct,wrong:s.wrong,score:s.score,dispatched:s.dispatches.length,maxCombo:s.maxCombo};
 if(win)Object.assign(s.result,recordLeague(s,now));
 s.totals.completed++;s.totals.wins+=Number(win);s.totals.score+=s.score;
}
export function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw err('Invalid request','BAD_REQUEST');
 const keys={state:['op'],start:['op','revision'],move:['op','revision','session','step','itemId','choice']}[input.op];
 if(!Array.isArray(keys)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(input,k)))throw err('Invalid request','BAD_REQUEST');
 if(keys.some(k=>k!=='op'&&!safe(input[k]))||input.op==='move'&&input.choice>=ROUTES.length)throw err('Invalid argument','BAD_REQUEST');
}
export function transition(old,revision,input,now){
 let s=copy(old);const out=(changed=false,code='OK')=>({s,changed,code});
 if(s.status==='active'&&now>=s.deadline){finish(s,'timeout',now);return out(true,'TIMEOUT')}
 if(input.op==='state')return out();
 if(input.revision!==revision)return out(false,'CONFLICT');
 if(input.op==='start'){if(s.status==='active')return out(false,'ACTIVE');s=start(s,now);return out(true)}
 const t=task(s);
 if(s.status!=='active'||input.session!==s.session||input.step!==s.step||!t||input.itemId!==t.id)return out(false,'CONFLICT');
 if(input.choice!==t.route){
  s.wrong++;s.combo=0;s.deadline-=3000;s.feedback={type:'wrong',choice:input.choice,route:t.route};
  if(now>=s.deadline)finish(s,'timeout',now);return out(true);
 }
 const b=s.bins[t.route];if(b.volume+t.volume>CAPACITY)throw new Error('Capacity invariant');
 b.volume+=t.volume;b.items++;b.contents.push(t.productId);
 s.step++;s.correct++;s.combo++;s.maxCombo=Math.max(s.maxCombo,s.combo);
 let points=40+Math.min(60,s.combo*5),dispatched=null;
 if(b.volume===CAPACITY){
  dispatched={id:s.session+'-'+t.route+'-'+(b.sent+1),route:t.route,items:b.items,volume:b.volume,contents:b.contents.slice(),at:now};
  s.dispatches.push(dispatched);b.sent++;b.volume=0;b.items=0;b.contents=[];s.totals.sent++;points+=100;
 }
 s.score+=points;s.totals.sorted++;recordDaily(s,now,dispatched);
 s.itemIndex++;let replaced=false;
 if(s.itemIndex===s.sources[s.sourceIndex].length){s.sourceIndex++;s.itemIndex=0;replaced=!!s.sources[s.sourceIndex]}
 s.feedback={type:'correct',points,route:t.route,productId:t.productId,volume:t.volume,dispatched,replaced};
 if(!task(s))finish(s,'complete',now);
 return out(true);
}
async function read(id){
 const row=await db.get(sql`SELECT revision,state FROM sorting_polybox_v1 WHERE telegram_id=${id}`);
 return row?{revision:row.revision,s:JSON.parse(row.state)}:{revision:0,s:blank()};
}
function response(s,revision,code){
 const t=s.status==='active'?task(s):null;
 const remaining=t?s.sources[s.sourceIndex].slice(s.itemIndex):[];
 return {ok:true,version:VERSION,mode:'server',revision,code,serverTime:Date.now(),session:s.session,status:s.status,level:s.level,step:s.step,correct:s.correct,wrong:s.wrong,score:s.score,combo:s.combo,maxCombo:s.maxCombo,deadline:s.deadline||0,
  capacity:CAPACITY,routeCount:ROUTES.length,routes:ROUTES,totalItems:s.sources.reduce((a,b)=>a+b.length,0),totalVolume:TOTAL_VOLUME,sortedVolume:s.dispatches.length*CAPACITY+s.bins.reduce((n,b)=>n+b.volume,0),sourceIndex:s.sourceIndex,sourceCount:s.sources.length,sourceRemaining:remaining.length,sourceVolume:remaining.reduce((n,g)=>n+g.volume,0),sourceGoods:remaining.map(g=>g.productId),
  task:t?{id:t.id,productId:t.productId,volume:t.volume,routeCode:ROUTES[t.route].code,routeLabel:ROUTES[t.route].label,destination:ROUTES[t.route].destination}:null,
  bins:s.bins,dispatches:s.dispatches.map(({contents,...d})=>d),totals:s.totals,daily:dailyView(s,Date.now()),league:leagueView(s,Date.now()),feedback:s.feedback,result:s.result};
}
export default async function(input,ctx){
 const id=ctx?.initData?.user?.id;if(!safe(id)||id===0)throw err('Telegram authorization required','NO_TELEGRAM_USER');
 validate(input);const old=await read(id),t=transition(old.s,old.revision,input,Date.now());
 if(!t.changed)return response(t.s,old.revision,t.code);
 const next=old.revision+1,data=JSON.stringify(t.s);
 const result=old.revision===0?await db.run(sql`INSERT INTO sorting_polybox_v1 (telegram_id,revision,state) VALUES (${id},${next},${data}) ON CONFLICT(telegram_id) DO NOTHING`):await db.run(sql`UPDATE sorting_polybox_v1 SET revision=${next},state=${data} WHERE telegram_id=${id} AND revision=${old.revision}`);
 if(result.rowsAffected!==1){const fresh=await read(id);return response(fresh.s,fresh.revision,'CONFLICT')}
 return response(t.s,next,t.code);
}

