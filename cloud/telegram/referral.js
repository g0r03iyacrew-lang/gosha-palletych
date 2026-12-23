import {db, EndpointError} from 'sdk';
import {sql} from 'sdk/db';

export const VERSION='0.50.6';
export const MILESTONES=[{count:1,title:'Напарник'},{count:3,title:'Бригадир'},{count:10,title:'Лидер склада'},{count:25,title:'Наставник'}];
const validId=id=>Number.isSafeInteger(id)&&id>0;
const validCode=code=>typeof code==='string'&&/^[a-z0-9]{21}$/.test(code);
const publicCode=()=>Array.from({length:21},()=>Math.floor(Math.random()*36).toString(36)).join('');
const read=id=>db.get(sql`SELECT telegram_id,code,inviter_id FROM game_referral_v1 WHERE telegram_id=${id}`);

export default async function(input,ctx){
 const id=ctx?.initData?.user?.id;
 if(!validId(id))throw new EndpointError('Telegram authorization required',{code:'NO_TELEGRAM_USER'});
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||input.op!=='state')throw new EndpointError('Invalid request',{code:'BAD_REQUEST'});
 // Only Telegram-verified launch data can attribute an invite, never client-supplied IDs or codes.
 const param=ctx?.initData?.start_param;
 const candidate=typeof param==='string'&&param.startsWith('gp_')?param.slice(3):null;
 let self=await read(id);
 for(let i=0;!self&&i<5;i++){
  const code=publicCode();
  // One atomic statement excludes old server players and locks first attribution, including concurrent launches.
  await db.run(sql`INSERT OR IGNORE INTO game_referral_v1 (telegram_id,code,inviter_id,created_at)
  SELECT ${id},${code},CASE WHEN EXISTS (SELECT 1 FROM users WHERE telegram_id=${id})
    OR EXISTS (SELECT 1 FROM sorting_qa WHERE telegram_id=${id})
    OR EXISTS (SELECT 1 FROM cloud_progress_v1 WHERE telegram_id=${id})
    OR EXISTS (SELECT 1 FROM sorting_engine_v1 WHERE telegram_id=${id})
    OR EXISTS (SELECT 1 FROM warehouse_engine_v1 WHERE telegram_id=${id})
    OR EXISTS (SELECT 1 FROM sorting_polybox_v1 WHERE telegram_id=${id})
    THEN NULL
    ELSE (SELECT telegram_id FROM game_referral_v1 WHERE code=${validCode(candidate)?candidate:''} AND telegram_id<>${id}) END,
    unixepoch()`);
  self=await read(id);
 }
 if(!self)throw new EndpointError('Could not allocate referral code',{code:'REFERRAL_RETRY'});
 // A qualification is a successfully completed, authoritative polybox shift, not a local save or repeated request.
 const totals=await db.get(sql`SELECT COUNT(*) AS invited,
 COALESCE(SUM(CASE WHEN json_valid(p.state) THEN CASE WHEN json_extract(p.state,'$.totals.wins')>0 THEN 1 ELSE 0 END ELSE 0 END),0) AS activated
 FROM game_referral_v1 r LEFT JOIN sorting_polybox_v1 p ON p.telegram_id=r.telegram_id WHERE r.inviter_id=${id}`);
 const own=await db.get(sql`SELECT CASE WHEN json_valid(state) THEN CASE WHEN json_extract(state,'$.totals.wins')>0 THEN 1 ELSE 0 END ELSE 0 END AS qualified FROM sorting_polybox_v1 WHERE telegram_id=${id}`);
 const invited=Number(totals.invited),activated=Number(totals.activated);
 const joinedByInvite=self.inviter_id!=null;
 return {ok:true,version:VERSION,code:self.code,invited,activated,pending:invited-activated,joinedByInvite,
 yourInviteStatus:joinedByInvite?(own?.qualified?'active':'pending'):'none',
 milestones:MILESTONES.map(m=>({...m,unlocked:activated>=m.count}))};
}
