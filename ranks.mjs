// Ranked play is independent of KDY and voluntary research scores.
export const RANK_MIN=[0,500,1000,1500,2000,2500,3000,4000];
export const MAX_RP=1000000;
export function placementRP(score,place,count,rp){
 if(count<2||!Number.isInteger(place)||place<1||place>count)return 0;
 if(place<=Math.ceil(count/2)&&place<count)return Math.round(20+score*.4+40*(count-place)/(count-1));
 return rp>=2000?-Math.round(20+(100-score)*.3):Math.round(5+score*.15);
}
export async function makeRanks(db,competition,allow,body,json){
 await db.exec("CREATE TABLE IF NOT EXISTS player_ranks(profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),rp INTEGER NOT NULL DEFAULT 0 CHECK(rp>=0 AND rp<=1000000),listed BOOLEAN NOT NULL DEFAULT false); CREATE TABLE IF NOT EXISTS rank_match_rewards(round_id TEXT NOT NULL,profile_id TEXT NOT NULL REFERENCES player_profiles(id),score INTEGER NOT NULL,place INTEGER NOT NULL,finishers INTEGER NOT NULL,created_at BIGINT NOT NULL,PRIMARY KEY(round_id,profile_id)); CREATE TABLE IF NOT EXISTS admin_rank_changes(id TEXT PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES player_profiles(id),previous_rp INTEGER NOT NULL,new_rp INTEGER NOT NULL,reason TEXT NOT NULL,created_at BIGINT NOT NULL);");
 await db.exec('ALTER TABLE rank_match_rewards ADD COLUMN IF NOT EXISTS rp_delta INTEGER; CREATE TABLE IF NOT EXISTS rank_season_totals(season TEXT NOT NULL,profile_id TEXT NOT NULL REFERENCES player_profiles(id),rp INTEGER NOT NULL DEFAULT 0,matches INTEGER NOT NULL DEFAULT 0,wins INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(season,profile_id))');
 async function ensure(id){await db.prepare('INSERT INTO player_ranks(profile_id) VALUES(?) ON CONFLICT DO NOTHING').run(id);}
 async function get(id){return await db.prepare('SELECT rp,listed FROM player_ranks WHERE profile_id=?').get(id)||{rp:0,listed:false};}
 async function award(id,roundId,score,place,count){
  if(count<2)return;
  await ensure(id);
  // Ledger and credit/debit are atomic; retries never grant RP twice.
  const low=placementRP(score,place,count,0),high=placementRP(score,place,count,2000);
  await db.prepare('WITH prior AS MATERIALIZED (SELECT profile_id,rp FROM player_ranks WHERE profile_id=? FOR UPDATE), awarded AS (INSERT INTO rank_match_rewards(round_id,profile_id,score,place,finishers,created_at,rp_delta) SELECT ?,profile_id,?,?,?,?,GREATEST(0,LEAST(1000000,rp+CASE WHEN rp>=2000 THEN ? ELSE ? END))-rp FROM prior ON CONFLICT DO NOTHING RETURNING profile_id,rp_delta), updated AS (UPDATE player_ranks r SET rp=r.rp+a.rp_delta FROM awarded a WHERE r.profile_id=a.profile_id RETURNING r.profile_id,a.rp_delta) INSERT INTO rank_season_totals(season,profile_id,rp,matches,wins) SELECT ?,profile_id,rp_delta,1,? FROM updated ON CONFLICT(season,profile_id) DO UPDATE SET rp=rank_season_totals.rp+excluded.rp,matches=rank_season_totals.matches+1,wins=rank_season_totals.wins+excluded.wins').run(id,roundId,score,place,count,Date.now(),high,low,new Date().toISOString().slice(0,7),place===1?1:0);
 }
 async function refresh(players){const all=[...players];if(!all.length)return;const rows=await db.prepare('SELECT profile_id,rp FROM player_ranks WHERE profile_id=ANY(?::text[])').all(all.map(p=>p.profileId));const by=new Map(rows.map(r=>[r.profile_id,r.rp]));for(const p of all)p.rp=by.get(p.profileId)||0;}
 async function handler(req,res,path,ip){
  if(path!=='/api/ranks')return false;
  if(req.method!=='POST'){json(res,405,{error:'method'});return true;}
  if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host){json(res,403,{error:'origin'});return true;}}catch{json(res,403,{error:'origin'});return true;}}
  if(!allow('ranks:'+ip,90,60000)){json(res,429,{error:'rate_limit'});return true;}
  const b=await body(req),p=await competition.profile(b);if(!p){json(res,401,{error:'profile_required'});return true;}
  if(b.action==='visibility'&&typeof b.listed==='boolean'){await ensure(p.id);await db.prepare('UPDATE player_ranks SET listed=? WHERE profile_id=?').run(b.listed,p.id);}
  else if(b.action!=='get'){json(res,400,{error:'invalid_action'});return true;}
  const rows=await db.prepare('SELECT p.name,r.rp FROM player_ranks r JOIN player_profiles p ON p.id=r.profile_id WHERE r.listed=true AND p.disabled=false ORDER BY r.rp DESC,p.name,p.id LIMIT 100').all();
  const since=Date.now()-86400000,season=new Date().toISOString().slice(0,7);
  const seasonRows=await db.prepare('SELECT p.name,GREATEST(0,m.rp) AS rp,m.matches,m.wins FROM rank_season_totals m JOIN player_profiles p ON p.id=m.profile_id JOIN player_ranks r ON r.profile_id=p.id WHERE r.listed=true AND p.disabled=false AND m.season=? ORDER BY rp DESC,p.name LIMIT 100').all(season);
  const ownSeason=await db.prepare('SELECT GREATEST(0,COALESCE(SUM(rp),0)) AS rp FROM rank_season_totals WHERE profile_id=? AND season=?').get(p.id,season);
  const history=await db.prepare('SELECT m.score,m.place,m.finishers,m.rp_delta,m.created_at,COALESCE(w.amount,0) AS kdy FROM rank_match_rewards m LEFT JOIN cosmetic_rewards w ON w.profile_id=m.profile_id AND w.round_id=m.round_id WHERE m.profile_id=? AND m.created_at>=? ORDER BY m.created_at DESC LIMIT 100').all(p.id,since);
  const stats=await db.prepare('SELECT count(*) AS matches,avg(score) AS average,max(score) AS best,count(*) FILTER (WHERE place=1) AS wins FROM rank_match_rewards WHERE profile_id=? AND created_at>=?').get(p.id,since);json(res,200,{...await get(p.id),rows,season,seasonRows,seasonRP:ownSeason.rp,history,stats,seasonArchive:await db.prepare('SELECT season,GREATEST(0,rp) AS rp,matches,wins FROM rank_season_totals WHERE profile_id=? ORDER BY season DESC LIMIT 12').all(p.id)});return true;
 }
 return {get,award,refresh,handler};
}
