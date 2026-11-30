export const WEEK=7*86400000, LIMIT=10;
// Istanbul UTC+3, Monday 00:00. Period boundaries do not depend on server time zone.
export function weekStart(now=Date.now()){const offset=10800000,local=new Date(now+offset),day=(local.getUTCDay()+6)%7;return Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()-day)-offset;}
export async function makeAIUsage(db){
 await db.exec("CREATE TABLE IF NOT EXISTS player_ai_usage(profile_id TEXT NOT NULL REFERENCES player_profiles(id),week_start BIGINT NOT NULL,calls INTEGER NOT NULL CHECK(calls BETWEEN 0 AND 10),tutor INTEGER NOT NULL DEFAULT 0,reflection INTEGER NOT NULL DEFAULT 0,room_analysis INTEGER NOT NULL DEFAULT 0,input_tokens BIGINT NOT NULL DEFAULT 0,output_tokens BIGINT NOT NULL DEFAULT 0,last_at BIGINT NOT NULL,PRIMARY KEY(profile_id,week_start));");
 const kinds=['tutor','reflection','room_analysis'];
 function status(row,week){const used=row?.calls||0;return {limit:LIMIT,used,remaining:Math.max(0,LIMIT-used),weekStart:week,resetAt:week+WEEK,tutor:row?.tutor||0,reflection:row?.reflection||0,roomAnalysis:row?.room_analysis||0,inputTokens:row?.input_tokens||0,outputTokens:row?.output_tokens||0,lastAt:row?.last_at||null};}
 async function get(id){const week=weekStart();return status(await db.prepare('SELECT * FROM player_ai_usage WHERE profile_id=? AND week_start=?').get(id,week),week);}
 async function reserve(id,kind){
  if(!kinds.includes(kind))throw Error('invalid_ai_kind');
  const now=Date.now(),week=weekStart(now);
  const p=await db.prepare('SELECT id FROM player_profiles WHERE id=? AND disabled=false').get(id);if(!p)throw Error('profile_required');
  const inc=kinds.map(k=>Number(k===kind));
  const row=await db.prepare('INSERT INTO player_ai_usage(profile_id,week_start,calls,tutor,reflection,room_analysis,last_at) VALUES(?,?,1,?,?,?,?) ON CONFLICT(profile_id,week_start) DO UPDATE SET calls=player_ai_usage.calls+1,tutor=player_ai_usage.tutor+excluded.tutor,reflection=player_ai_usage.reflection+excluded.reflection,room_analysis=player_ai_usage.room_analysis+excluded.room_analysis,last_at=excluded.last_at WHERE player_ai_usage.calls<10 RETURNING calls').get(id,week,...inc,now);
  if(!row)throw Error('weekly_ai_limit');return {id,week,kind};
 }
 async function refund(t){if(!kinds.includes(t.kind))return;await db.prepare('UPDATE player_ai_usage SET calls=calls-1,'+t.kind+'='+t.kind+'-1 WHERE profile_id=? AND week_start=? AND calls>0 AND '+t.kind+'>0').run(t.id,t.week);}
 async function record(t,usage){if(!t)return;const n=x=>Number.isSafeInteger(x)&&x>=0?x:0;await db.prepare('UPDATE player_ai_usage SET input_tokens=input_tokens+?,output_tokens=output_tokens+? WHERE profile_id=? AND week_start=?').run(n(usage?.input_tokens),n(usage?.output_tokens),t.id,t.week);}
 async function list(){const week=weekStart();const rows=await db.prepare('SELECT p.id,p.name,p.disabled,u.* FROM player_profiles p LEFT JOIN player_ai_usage u ON u.profile_id=p.id AND u.week_start=? WHERE p.disabled=false OR u.calls>0 ORDER BY COALESCE(u.calls,0) DESC,p.name LIMIT 2000').all(week);return {weekStart:week,resetAt:week+WEEK,limit:LIMIT,rows:rows.map(r=>({name:r.disabled?'Silinmiş profil':r.name,...status(r,week)}))};}
 return {get,reserve,refund,record,list};
}
