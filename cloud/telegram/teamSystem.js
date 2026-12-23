import {db,EndpointError} from 'sdk';
import {sql} from 'sdk/db';
import {weekIndex,weekStart} from './polyboxEngine.js';
export const VERSION='0.50.9',LIMIT=8,GOALS={rp:900,wins:8,contributors:3};
const QA_MIN=9007199254740700;
const int=n=>Number.isSafeInteger(n)&&n>=0;
const idOk=n=>int(n)&&n>0;
const error=(msg,code)=>new EndpointError(msg,{code});
const key=(n=12)=>Array.from({length:n},()=>Math.floor(Math.random()*36).toString(36)).join('').toUpperCase();
const validName=n=>typeof n==='string'&&n.length>=3&&n.length<=24&&/^[А-Яа-яЁёA-Za-z0-9]+(?:[ -][А-Яа-яЁёA-Za-z0-9]+)*$/.test(n);
const validCode=c=>typeof c==='string'&&/^[A-Z0-9]{12}$/.test(c);
export function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw error('Invalid request','BAD_REQUEST');
 const keys={state:['op'],create:['op','revision','week','name'],join:['op','revision','week','code'],leave:['op','revision','week']}[input.op];
 if(!Array.isArray(keys)||keys.length!==Object.keys(input).length||keys.some(k=>!Object.prototype.hasOwnProperty.call(input,k)))throw error('Invalid request','BAD_REQUEST');
 if(input.op!=='state'&&(!int(input.revision)||!int(input.week)))throw error('Invalid revision/week','BAD_REQUEST');
 if(input.op==='create'&&!validName(input.name))throw error('Invalid team name','BAD_REQUEST');
 if(input.op==='join'&&!validCode(input.code))throw error('Invalid invite code','BAD_REQUEST');
}
async function read(id){return await db.get(sql`SELECT * FROM game_team_members_v1 WHERE telegram_id=${id}`)}
const active=r=>!!r&&r.left_week===-1;
const allowed=(r,week)=>!r||!active(r)&&r.left_week<week;
async function captain(code){return await db.get(sql`SELECT * FROM game_team_members_v1 WHERE team_code=${code} AND captain=1 AND left_week=-1`)}
async function slots(code,week){const r=await db.get(sql`SELECT COUNT(*) AS n FROM game_team_members_v1 WHERE team_code=${code} AND (left_week=-1 OR left_week=${week})`);return r.n}
function taskView(t){return Object.entries(GOALS).map(([id,target])=>({id,target,value:t[id]||0,complete:(t[id]||0)>=target}))}
// Baseline and membership are written by one SQLite statement; there is no separate award call.
// Departing slots remain reserved until next Monday, keeping a maximum of eight scoring accounts.
async function enter(id,rev,week,code,name,isCaptain){
 const r=await db.run(sql`INSERT INTO game_team_members_v1
 (telegram_id,revision,team_code,team_name,captain,member_alias,joined_week,base_rp,base_wins,left_week,exit_rp,exit_wins)
 SELECT ${id},${rev+1},${code},${name},${isCaptain?1:0},${key(10)},${week},
 COALESCE((SELECT CASE WHEN json_extract(state,'$.league.current.week')=${week} THEN json_extract(state,'$.league.current.rp') ELSE 0 END FROM sorting_polybox_v1 WHERE telegram_id=${id}),0),
 COALESCE((SELECT CASE WHEN json_extract(state,'$.league.current.week')=${week} THEN json_extract(state,'$.league.current.wins') ELSE 0 END FROM sorting_polybox_v1 WHERE telegram_id=${id}),0),-1,0,0
 WHERE ((${rev}=0 AND NOT EXISTS(SELECT 1 FROM game_team_members_v1 WHERE telegram_id=${id}))
 OR EXISTS(SELECT 1 FROM game_team_members_v1 WHERE telegram_id=${id} AND revision=${rev} AND left_week>=0 AND left_week<${week}))
 AND ((${isCaptain?1:0}=1 AND NOT EXISTS(SELECT 1 FROM game_team_members_v1 WHERE team_code=${code}))
 OR (${isCaptain?1:0}=0 AND EXISTS(SELECT 1 FROM game_team_members_v1 WHERE team_code=${code} AND captain=1 AND left_week=-1)
 AND (SELECT COUNT(*) FROM game_team_members_v1 WHERE team_code=${code} AND (left_week=-1 OR left_week=${week}))<${LIMIT}))
 ON CONFLICT(telegram_id) DO UPDATE SET revision=excluded.revision,team_code=excluded.team_code,team_name=excluded.team_name,captain=excluded.captain,member_alias=excluded.member_alias,joined_week=excluded.joined_week,base_rp=excluded.base_rp,base_wins=excluded.base_wins,left_week=-1,exit_rp=0,exit_wins=0
 WHERE game_team_members_v1.revision=${rev} AND game_team_members_v1.left_week>=0 AND game_team_members_v1.left_week<${week}`);
 return r.rowsAffected===1;
}
async function leave(id,rev,week){
 const r=await db.run(sql`UPDATE game_team_members_v1 AS m SET revision=revision+1,left_week=${week},
 exit_rp=MAX(0,COALESCE((SELECT CASE WHEN json_extract(state,'$.league.current.week')=${week} THEN json_extract(state,'$.league.current.rp') ELSE 0 END FROM sorting_polybox_v1 WHERE telegram_id=${id}),0)-CASE WHEN joined_week=${week} THEN base_rp ELSE 0 END),
 exit_wins=MAX(0,COALESCE((SELECT CASE WHEN json_extract(state,'$.league.current.week')=${week} THEN json_extract(state,'$.league.current.wins') ELSE 0 END FROM sorting_polybox_v1 WHERE telegram_id=${id}),0)-CASE WHEN joined_week=${week} THEN base_wins ELSE 0 END)
 WHERE telegram_id=${id} AND revision=${rev} AND captain=0 AND left_week=-1`);
 return r.rowsAffected===1;
}
export async function roster(code,week){
 return await db.all(sql`WITH progress AS (
 SELECT m.*,CASE WHEN json_extract(p.state,'$.league.current.week')=${week} THEN json_extract(p.state,'$.league.current.rp') ELSE 0 END AS current_rp,
 CASE WHEN json_extract(p.state,'$.league.current.week')=${week} THEN json_extract(p.state,'$.league.current.wins') ELSE 0 END AS current_wins
 FROM game_team_members_v1 m LEFT JOIN sorting_polybox_v1 p ON p.telegram_id=m.telegram_id AND json_valid(p.state)
 WHERE m.team_code=${code} AND m.joined_week<=${week} AND (m.left_week=-1 OR m.left_week=${week})
 ) SELECT telegram_id,captain,member_alias,left_week,
 CASE WHEN left_week=${week} THEN exit_rp ELSE MAX(0,current_rp-CASE WHEN joined_week=${week} THEN base_rp ELSE 0 END) END AS rp,
 CASE WHEN left_week=${week} THEN exit_wins ELSE MAX(0,current_wins-CASE WHEN joined_week=${week} THEN base_wins ELSE 0 END) END AS wins
 FROM progress ORDER BY captain DESC,rp DESC,member_alias ASC`);
}
export async function rankRows(week,ownCode='',includeQA=false){
 return await db.all(sql`WITH progress AS (
 SELECT m.team_code,m.captain,m.team_name,m.joined_week,m.left_week,m.base_rp,m.exit_rp,
 CASE WHEN json_extract(p.state,'$.league.current.week')=${week} THEN json_extract(p.state,'$.league.current.rp') ELSE 0 END AS current_rp
 FROM game_team_members_v1 m LEFT JOIN sorting_polybox_v1 p ON p.telegram_id=m.telegram_id AND json_valid(p.state)
 WHERE m.joined_week<=${week} AND (m.left_week=-1 OR m.left_week=${week}) AND (${includeQA?1:0}=1 OR m.telegram_id<${QA_MIN})
 ), totals AS (
 SELECT team_code,MAX(CASE WHEN captain=1 THEN team_name ELSE '' END) AS name,
 SUM(CASE WHEN left_week=${week} THEN exit_rp ELSE MAX(0,current_rp-CASE WHEN joined_week=${week} THEN base_rp ELSE 0 END) END) AS rp,
 SUM(CASE WHEN left_week=-1 THEN 1 ELSE 0 END) AS members,
 SUM(captain) AS has_captain
 FROM progress GROUP BY team_code
 ), ranked AS (
 SELECT *,RANK() OVER(ORDER BY rp DESC) AS position,ROW_NUMBER() OVER(ORDER BY rp DESC,team_code ASC) AS ordinal,COUNT(*) OVER() AS participants
 FROM totals WHERE has_captain=1 AND rp>0
 ) SELECT * FROM ranked WHERE ordinal<=20 OR team_code=${ownCode} ORDER BY ordinal`);
}
async function view(id,now,code='OK'){
 const week=weekIndex(now),r=await read(id),inTeam=active(r),teamCode=inTeam?r.team_code:'';
 const ranks=await rankRows(week,teamCode);
 let team=null;
 if(inTeam){
  const cap=await captain(teamCode),members=await roster(teamCode,week);
  if(cap){
   const totals=members.reduce((a,m)=>({rp:a.rp+m.rp,wins:a.wins+m.wins,contributors:a.contributors+Number(m.rp>0||m.wins>0)}),{rp:0,wins:0,contributors:0});
   team={name:cap.team_name,inviteCode:teamCode,role:r.captain?'captain':'member',members:members.filter(m=>m.left_week===-1).length,slots:members.length,limit:LIMIT,...totals,position:ranks.find(m=>m.team_code===teamCode)?.position??null,
   tasks:taskView(totals),roster:members.map(m=>({alias:'Кладовщик '+m.member_alias,me:m.telegram_id===id,role:m.captain?'captain':'member',active:m.left_week===-1,rp:m.rp,wins:m.wins}))};
  }
 }
 return {ok:true,version:VERSION,code,week,revision:r?.revision||0,serverTime:now,endsAt:weekStart(week+1),limit:LIMIT,canJoin:allowed(r,week),team,participants:ranks[0]?.participants||0,leaders:ranks.filter(m=>m.ordinal<=20).map(m=>({name:m.name,rp:m.rp,position:m.position,members:m.members,me:m.team_code===teamCode}))};
}
export async function handle(input,ctx,now){
 const id=ctx?.initData?.user?.id;if(!idOk(id))throw error('Telegram authorization required','NO_TELEGRAM_USER');
 validate(input);
 if(input.op==='state')return view(id,now);
 const week=weekIndex(now),r=await read(id);
 if(input.week!==week)return view(id,now,'WEEK_CHANGED');
 if(input.revision!==(r?.revision||0))return view(id,now,'CONFLICT');
 if(input.op==='leave'){
  if(!active(r))return view(id,now,'NOT_MEMBER');
  if(r.captain)return view(id,now,'CAPTAIN_LOCKED');
  return view(id,now,await leave(id,input.revision,week)?'LEFT':'CONFLICT');
 }
 if(!allowed(r,week))return view(id,now,active(r)?'ALREADY_MEMBER':'WEEK_LOCKED');
 if(input.op==='join'){
  if(!await captain(input.code))return view(id,now,'NOT_FOUND');
  if(await slots(input.code,week)>=LIMIT)return view(id,now,'FULL');
  if(await enter(id,input.revision,week,input.code,'',false))return view(id,now,'JOINED');
  return view(id,now,await slots(input.code,week)>=LIMIT?'FULL':'CONFLICT');
 }
 const teamCode=key();
 return view(id,now,await enter(id,input.revision,week,teamCode,input.name,true)?'CREATED':'CONFLICT');
}
export default async function(input,ctx){return handle(input,ctx,Date.now())}
