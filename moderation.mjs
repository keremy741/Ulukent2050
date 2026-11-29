import {randomBytes} from 'node:crypto';
export async function makeModeration(db){
 await db.exec("CREATE TABLE IF NOT EXISTS game_settings(key TEXT PRIMARY KEY,value JSONB NOT NULL); CREATE TABLE IF NOT EXISTS game_moderation_log(id TEXT PRIMARY KEY,action TEXT NOT NULL,room TEXT,detail TEXT NOT NULL,created_at BIGINT NOT NULL)");
 const rows=await db.prepare('SELECT key,value FROM game_settings').all(),settings=Object.fromEntries(rows.map(x=>[x.key,x.value]));
 async function set(key,value){await db.prepare('INSERT INTO game_settings(key,value) VALUES(?,?::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));settings[key]=value;}
 async function log(action,room,detail){await db.prepare('INSERT INTO game_moderation_log VALUES(?,?,?,?,?)').run(randomBytes(12).toString('hex'),action,room||null,String(detail).slice(0,300),Date.now());}
 async function history(){return db.prepare('SELECT action,room,detail,created_at FROM game_moderation_log ORDER BY created_at DESC LIMIT 100').all();}
 return {settings,set,log,history};
}
