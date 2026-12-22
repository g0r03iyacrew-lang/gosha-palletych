import { db, EndpointError } from 'sdk';
import { sql } from 'sdk/db';

// Untrusted device backup only. Never read or credit game wallets from this table.
const version = '0.50.1';
const shape = {
  settings: { sound:'bool', music:'bool', vibration:'bool', goshaVoice:'bool' },
  progress: { arrangementLevel:'int', sortingLevel:'int', pickingLevel:'int', tutorialDone:'bool' },
  stats: { shifts:'int', score:'int', arrangementWins:'int', sortingWins:'int', pickingWins:'int', bestArrangement:'int', bestSorting:'int', bestPicking:'int' },
  warehouse: { inbound:'int', buffer:'int', stock:'int', ordersReady:'int', shipped:'int' }
};
function exact(value, model) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== Object.keys(model).length) return false;
  return Object.keys(model).every(k => Object.prototype.hasOwnProperty.call(value,k) &&
    (typeof model[k] === 'object' ? exact(value[k],model[k]) :
      model[k] === 'bool' ? typeof value[k] === 'boolean' :
      Number.isSafeInteger(value[k]) && value[k] >= 0 && value[k] <= 1000000000));
}
async function read(id) {
  const row=await db.get(sql`SELECT revision, payload, updated_at FROM cloud_progress_v1 WHERE telegram_id = ${id}`);
  return row ? {ok:true,version,revision:row.revision,updatedAt:row.updated_at,backup:JSON.parse(row.payload)} :
    {ok:true,version,revision:0,updatedAt:null,backup:null};
}
export default async function(input,ctx) {
  const id=ctx?.initData?.user?.id;
  if (!Number.isSafeInteger(id)||id<=0) throw new EndpointError('Telegram authorization required',{code:'NO_TELEGRAM_USER'});
  if(input?.op==='read' && Object.keys(input).length===1) return read(id);
  const rev=input?.expectedRevision;
  if(input?.op!=='save' || Object.keys(input).length!==3 ||
    !Number.isSafeInteger(rev)||rev<0||rev>=1000000000||!exact(input.backup,shape)) {
    throw new EndpointError('Invalid backup',{code:'BAD_BACKUP'});
  }
  const payload=JSON.stringify(input.backup), now=Math.floor(Date.now()/1000);
  const result=rev===0?
    await db.run(sql`INSERT INTO cloud_progress_v1 (telegram_id,revision,payload,updated_at)
      VALUES (${id},1,${payload},${now}) ON CONFLICT(telegram_id) DO NOTHING`):
    await db.run(sql`UPDATE cloud_progress_v1 SET revision=${rev+1},payload=${payload},updated_at=${now}
      WHERE telegram_id=${id} AND revision=${rev}`);
  if(result.rowsAffected!==1) return {ok:false,version,code:'CONFLICT'};
  return {ok:true,version,revision:rev+1,updatedAt:now,backup:input.backup};
}
