import {db,EndpointError} from 'sdk';
import {sql} from 'sdk/db';
import {blank,weekIndex,leagueView} from './polyboxEngine.js';
export const VERSION='0.50.8';
const validId=n=>Number.isSafeInteger(n)&&n>0;
const error=(m,code)=>new EndpointError(m,{code});
const alias=code=>/^[A-Z0-9]{10}$/.test(code||'')?'Кладовщик '+code:'Кладовщик';
export async function rankRows(week,id,includeQA=false){
 return await db.all(sql`WITH candidate AS (
  SELECT telegram_id,json_extract(state,'$.league.alias') AS alias,
    CASE WHEN json_extract(state,'$.league.current.week')=${week} THEN json_extract(state,'$.league.current')
         WHEN json_extract(state,'$.league.previous.week')=${week} THEN json_extract(state,'$.league.previous') END AS result
  FROM sorting_polybox_v1 WHERE json_valid(state) AND (${includeQA?1:0}=1 OR telegram_id<9007199254740700)
 ), scores AS (
  SELECT telegram_id,alias,json_extract(result,'$.rp') AS rp,json_extract(result,'$.wins') AS wins,json_array_length(result,'$.scores') AS counted
  FROM candidate WHERE result IS NOT NULL
 ), ranked AS (
  SELECT *,RANK() OVER(ORDER BY rp DESC) AS position,ROW_NUMBER() OVER(ORDER BY rp DESC,alias ASC,telegram_id ASC) AS ordinal,COUNT(*) OVER() AS participants
  FROM scores WHERE rp>0
 )
 SELECT * FROM ranked WHERE ordinal<=20 OR telegram_id=${id} ORDER BY ordinal`);
}
export default async function(input,ctx){
 const id=ctx?.initData?.user?.id;
 if(!validId(id))throw error('Telegram authorization required','NO_TELEGRAM_USER');
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||input.op!=='state'||!['current','previous'].includes(input.period))throw error('Invalid request','BAD_REQUEST');
 const now=Date.now(),period=input.period,week=weekIndex(now)-(period==='previous'?1:0);
 const own=await db.get(sql`SELECT state FROM sorting_polybox_v1 WHERE telegram_id=${id}`);
 const view=leagueView(own?JSON.parse(own.state):blank(),now,period);
 const rows=await rankRows(week,id);
 const publicRow=r=>({position:r.position,alias:alias(r.alias),rp:r.rp,wins:r.wins,me:r.telegram_id===id});
 const self=rows.find(r=>r.telegram_id===id);
 return {ok:true,version:VERSION,period,serverTime:now,...view,position:self?.position??null,participants:rows[0]?.participants??0,leaders:rows.filter(r=>r.ordinal<=20).map(publicRow)};
}
