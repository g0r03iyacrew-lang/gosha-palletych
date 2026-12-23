import {db, EndpointError} from 'sdk';
import {sql} from 'sdk/db';

export const VERSION='0.50.7';
const DAY=86400000, MOSCOW=10800000;
export const dayIndex=now=>Math.floor((now+MOSCOW)/DAY);
export const GIFTS=Array.from({length:30},(_,i)=>i===29?40:(i+1)%7===0?20:(i+1)%5===0?10:5);
export const THEMES=[
 {id:'classic',title:'Классика',price:0},
 {id:'mint',title:'Зелёный квадрат',price:25},
 {id:'ice',title:'Северный склад',price:60},
 {id:'sunset',title:'Огни склада',price:120}
];
export const BONUS=5;
const int=n=>Number.isSafeInteger(n)&&n>=0;
const copy=o=>JSON.parse(JSON.stringify(o));
const err=(m,c)=>new EndpointError(m,{code:c});
export function blank(){
 return {claims:0,lastClaim:null,streak:0,bestStreak:0,tokens:0,bonuses:0,lastBonus:null,owned:['classic'],selected:'classic'};
}
export function activityComplete(state,day){
 return state?.daily?.day===day&&state.daily.last===day&&state.daily.correct>=15&&state.daily.sent>=3&&state.daily.combo>=8;
}
export function view(s,revision,now,activity,code='OK'){
 const day=dayIndex(now),claimed=s.lastClaim===day;
 // Show a completed 30-day calendar on its final day, then a fresh cycle.
 const base=s.claims>0&&s.claims%30===0&&claimed?s.claims-30:Math.floor(s.claims/30)*30;
 const count=s.claims-base;
 const streak=s.lastClaim!==null&&day-s.lastClaim>=0&&day-s.lastClaim<=1?s.streak:0;
 return {ok:true,version:VERSION,code,revision,day,serverTime:now,resetAt:(day+1)*DAY-MOSCOW,
  calendar:{cycle:base/30+1,claimed:count,gifts:GIFTS.slice(),nextGift:count<30?GIFTS[count]:GIFTS[0]},
  claimed,canClaim:s.lastClaim===null||s.lastClaim<day,streak,bestStreak:s.bestStreak,totalClaims:s.claims,tokens:s.tokens,
  bonus:{amount:BONUS,eligible:activity,claimed:s.lastBonus===day,total:s.bonuses},
  badges:[{title:'Первый подарок',unlocked:s.claims>=1},{title:'Неделя на складе',unlocked:s.bestStreak>=7},{title:'30 выходов',unlocked:s.claims>=30},{title:'Без выходных · 30',unlocked:s.bestStreak>=30}],
  themes:THEMES.map(t=>({...t,owned:s.owned.includes(t.id),selected:s.selected===t.id}))
 };
}
export function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw err('Invalid request','BAD_REQUEST');
 const keys={state:['op'],claim:['op','revision','day'],bonus:['op','revision','day'],redeem:['op','revision','theme'],select:['op','revision','theme']}[input.op];
 if(!Array.isArray(keys)||keys.length!==Object.keys(input).length||keys.some(k=>!Object.prototype.hasOwnProperty.call(input,k)))throw err('Invalid request','BAD_REQUEST');
 if(input.op!=='state'&&!int(input.revision))throw err('Invalid revision','BAD_REQUEST');
 if(['claim','bonus'].includes(input.op)&&!int(input.day))throw err('Invalid day','BAD_REQUEST');
 if(['redeem','select'].includes(input.op)&&!THEMES.some(t=>t.id===input.theme))throw err('Invalid theme','BAD_REQUEST');
}
export function transition(old,revision,input,now,activity){
 const s=copy(old),day=dayIndex(now);
 const out=(changed=false,code='OK')=>({s,changed,code});
 if(input.op==='state')return out();
 if(['claim','bonus'].includes(input.op)&&input.day!==day)return out(false,'DAY_CHANGED');
 if(input.op==='claim'&&s.lastClaim!==null&&s.lastClaim>=day)return out(false,'ALREADY_CLAIMED');
 if(input.op==='bonus'&&s.lastBonus!==null&&s.lastBonus>=day)return out(false,'ALREADY_CLAIMED');
 if(input.op==='redeem'&&s.owned.includes(input.theme))return out(false,'ALREADY_OWNED');
 if(input.op==='select'&&s.selected===input.theme)return out(false,'OK');
 if(input.revision!==revision)return out(false,'CONFLICT');
 if(input.op==='claim'){
  s.tokens+=GIFTS[s.claims%30];s.claims++;
  s.streak=s.lastClaim===day-1?s.streak+1:1;s.bestStreak=Math.max(s.bestStreak,s.streak);s.lastClaim=day;
 }else if(input.op==='bonus'){
  if(!activity)return out(false,'NOT_ELIGIBLE');s.tokens+=BONUS;s.bonuses++;s.lastBonus=day;
 }else if(input.op==='redeem'){
  const t=THEMES.find(t=>t.id===input.theme);
  if(s.tokens<t.price)return out(false,'NOT_ENOUGH');s.tokens-=t.price;s.owned.push(t.id);s.selected=t.id;
 }else if(input.op==='select'){
  if(!s.owned.includes(input.theme))return out(false,'LOCKED');s.selected=input.theme;
 }
 return out(true);
}
async function read(id){
 const row=await db.get(sql`SELECT revision,state FROM game_daily_rewards_v1 WHERE telegram_id=${id}`);
 return row?{revision:row.revision,s:JSON.parse(row.state)}:{revision:0,s:blank()};
}
async function active(id,day){
 const row=await db.get(sql`SELECT state FROM sorting_polybox_v1 WHERE telegram_id=${id}`);
 return row?activityComplete(JSON.parse(row.state),day):false;
}
export default async function(input,ctx){
 const id=ctx?.initData?.user?.id;if(!int(id)||id===0)throw err('Telegram authorization required','NO_TELEGRAM_USER');
 validate(input);
 const old=await read(id);let now=Date.now(),activity=await active(id,dayIndex(now));
 // Recheck the day after reading activity, including requests straddling midnight.
 const check=Date.now();if(dayIndex(now)!==dayIndex(check)){now=check;activity=await active(id,dayIndex(now));}
 const t=transition(old.s,old.revision,input,now,activity);
 if(!t.changed)return view(t.s,old.revision,now,activity,t.code);
 const next=old.revision+1,data=JSON.stringify(t.s);
 const result=old.revision===0?await db.run(sql`INSERT INTO game_daily_rewards_v1 (telegram_id,revision,state) VALUES (${id},${next},${data}) ON CONFLICT(telegram_id) DO NOTHING`):await db.run(sql`UPDATE game_daily_rewards_v1 SET revision=${next},state=${data} WHERE telegram_id=${id} AND revision=${old.revision}`);
 if(result.rowsAffected!==1){const fresh=await read(id);return view(fresh.s,fresh.revision,now,activity,'CONFLICT')}
 return view(t.s,next,now,activity,t.code);
}
