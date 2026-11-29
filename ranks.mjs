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
 async function ensure(id){await db.prepare('INSERT INTO player_ranks(profile_id) VALUES(?) ON CONFLICT DO NOTHING').run(id);}
 async function get(id){return await db.prepare('SELECT rp,listed FROM player_ranks WHERE profile_id=?').get(id)||{rp:0,listed:false};}
 async function award(id,roundId,score,place,count){
  if(count<2)return;
  await ensure(id);
  // Ledger and credit/debit are atomic; retries never grant RP twice.
  const low=placementRP(score,place,count,0),high=placementRP(score,place,count,2000);
  await db.prepare('WITH awarded AS (INSERT INTO rank_match_rewards(round_id,profile_id,score,place,finishers,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING profile_id) UPDATE player_ranks r SET rp=GREATEST(0,LEAST(1000000,r.rp+CASE WHEN r.rp>=2000 THEN ? ELSE ? END)) FROM awarded a WHERE r.profile_id=a.profile_id').run(roundId,id,score,place,count,Date.now(),high,low);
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
  const rows=await db.prepare('SELECT p.name,r.rp FROM player_ranks r JOIN player_profiles p ON p.id=r.profile_id WHERE r.listed=true ORDER BY r.rp DESC,p.name,p.id LIMIT 100').all();
  json(res,200,{...await get(p.id),rows});return true;
 }
 return {get,award,refresh,handler};
}
