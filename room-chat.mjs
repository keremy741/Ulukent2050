import {randomBytes} from 'node:crypto';
export const DAY=86400000;
export async function makeRoomChat(db){
 await db.exec("CREATE TABLE IF NOT EXISTS room_chat(id TEXT PRIMARY KEY,round_id TEXT NOT NULL,room_code TEXT NOT NULL,team INTEGER NOT NULL,team_name TEXT,alias TEXT NOT NULL,name TEXT NOT NULL,message TEXT NOT NULL,created_at BIGINT NOT NULL); CREATE INDEX IF NOT EXISTS room_chat_room_time ON room_chat(round_id,created_at); CREATE INDEX IF NOT EXISTS room_chat_time ON room_chat(created_at)");
 const cutoff=()=>Date.now()-DAY,latestByChannel=new Map();for(const row of await db.prepare('SELECT round_id,team,max(created_at) AS at FROM room_chat WHERE created_at>=? GROUP BY round_id,team').all(cutoff()))latestByChannel.set(row.round_id+':'+row.team,row.at);
 async function list(r,p,channel){
  const team=channel==='team'?p.team:0;if(channel==='team'&&!team)return [];
  const rows=await db.prepare('SELECT id,alias,name,message,created_at FROM room_chat WHERE round_id=? AND team=? AND created_at>=? ORDER BY created_at DESC,id DESC LIMIT 80').all(r.roundId,team,cutoff());return rows.reverse();
 }
 async function send(r,p,channel,message){
  const team=channel==='team'?p.team:0;
  if(!['public','team'].includes(channel)||channel==='team'&&!team||typeof message!=='string')return false;
  const clean=message.normalize('NFKC').trim();
  if(!clean||clean.length>300||/[\p{Cc}\p{Cf}]/u.test(clean))return false;
  await db.prepare('INSERT INTO room_chat(id,round_id,room_code,team,team_name,alias,name,message,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(randomBytes(16).toString('hex'),r.roundId,r.code,team,team?r.teamNames?.[team-1]||'Takım '+team:null,p.alias,p.name,clean,Date.now());latestByChannel.set(r.roundId+':'+team,Date.now());return true;
 }
 async function adminList(code,channel){
  return await db.prepare("SELECT id,room_code,team,team_name,name,alias,message,created_at FROM room_chat WHERE created_at>=? AND (?='' OR room_code=?) AND (?='all' OR (?='public' AND team=0) OR (?='team' AND team>0)) ORDER BY created_at DESC,id DESC LIMIT 200").all(cutoff(),code,code,channel,channel,channel);
 }
 async function remove(id){return (await db.prepare('DELETE FROM room_chat WHERE id=?').run(id)).changes>0;}
 async function prune(){await db.prepare('DELETE FROM room_chat WHERE created_at<?').run(cutoff());for(const [key,at] of latestByChannel)if(at<cutoff())latestByChannel.delete(key);}
 return {list,send,adminList,remove,prune,latest:(r,p)=>({public:latestByChannel.get(r.roundId+':0')||0,team:p.team?latestByChannel.get(r.roundId+':'+p.team)||0:0})};
}
