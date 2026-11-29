import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import pg from 'pg';
const {Pool,types}=pg;
types.setTypeParser(20,Number); // count and epoch milliseconds
types.setTypeParser(1700,Number); // averages
export function postgresSQL(sql){
 let q=sql.replace(/PRAGMA journal_mode=WAL;\s*/g,'').replace(/\b(first_seen|last_seen|created_at) INTEGER\b/g,'$1 BIGINT');
 if(/^INSERT OR IGNORE INTO /i.test(q))q=q.replace(/^INSERT OR IGNORE INTO /i,'INSERT INTO ')+' ON CONFLICT DO NOTHING';
 if(/^INSERT OR REPLACE INTO translations /i.test(q))q=q.replace(/^INSERT OR REPLACE INTO /i,'INSERT INTO ')+' ON CONFLICT(lang,source) DO UPDATE SET target=excluded.target';
 let i=0;return q.replace(/\?/g,()=>'$'+(++i));
}
export async function openDatabase(root){
 const url=process.env.DATABASE_URL?.trim();
 if(!url){if(process.env.REQUIRE_PERSISTENT_DB==='1')throw Error('Persistent database required');const data=process.env.DATA_DIR||join(root,'data');mkdirSync(data,{recursive:true});const db=new DatabaseSync(join(data,'ulukent.sqlite'));return {mode:'sqlite',exec:async sql=>db.exec(sql),prepare:sql=>({get:async(...v)=>db.prepare(sql).get(...v),all:async(...v)=>db.prepare(sql).all(...v),run:async(...v)=>db.prepare(sql).run(...v)})};}
 const pool=new Pool({connectionString:url,max:4,idleTimeoutMillis:10000,connectionTimeoutMillis:15000,statement_timeout:20000});
 pool.on('error',()=>console.warn('Idle database connection error'));
 await pool.query('SELECT 1');
 return {mode:'postgres',exec:async sql=>pool.query(postgresSQL(sql)),prepare:sql=>{const q=postgresSQL(sql);return {get:async(...v)=>(await pool.query(q,v)).rows[0],all:async(...v)=>(await pool.query(q,v)).rows,run:async(...v)=>({changes:(await pool.query(q,v)).rowCount})};}};
}
