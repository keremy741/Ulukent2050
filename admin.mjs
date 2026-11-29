import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
export function makeAdmin(db,root,allow,body,json,aiStatus){
 db.exec("CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL,scenario TEXT NOT NULL,score INTEGER NOT NULL,water INTEGER NOT NULL,power INTEGER NOT NULL,farm INTEGER NOT NULL,nature INTEGER NOT NULL,access INTEGER NOT NULL,housing INTEGER NOT NULL)");
 const hash=process.env.ADMIN_PASSWORD_HASH||'',sessions=new Map(),page=readFileSync(new URL('./public/admin.html',import.meta.url));
 const digest=t=>createHash('sha256').update(t).digest('hex');
 function verify(p){if(typeof p!=='string'||p.length>200)return false;try{const [salt,h]=hash.split(':');if(!/^[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{128}$/.test(h))return false;return timingSafeEqual(scryptSync(p,Buffer.from(salt,'hex'),64),Buffer.from(h,'hex'));}catch{return false;}}
 function session(req){const t=(req.headers.cookie||'').match(/(?:^|;\s*)ulukent_admin=([a-f0-9]{64})(?:;|$)/)?.[1];if(!t)return null;const k=digest(t);if((sessions.get(k)||0)<=Date.now()){sessions.delete(k);return null;}return k;}
 function cookie(t,n){return 'ulukent_admin='+t+'; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age='+n;}
 setInterval(()=>{for(const [k,v] of sessions)if(v<Date.now())sessions.delete(k);},60000).unref();
 function csvCell(v){let x=String(v??'');if(/^\s*[=+\-@]|^[\t\r]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"';}
 function csv(res,name,cols,rows){res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end('\uFEFF'+[cols.map(csvCell).join(';'),...rows.map(r=>cols.map(c=>csvCell(r[c])).join(';'))].join('\r\n'));}
 return async(req,res,path,ip)=>{
  if(req.method==='GET'&&(path==='/admin'||path==='/admin/')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(page);return true;}
  if(path==='/api/results'&&req.method==='POST'){
   if(req.headers.origin&&req.headers.origin!=='https://'+req.headers.host){json(res,403,{error:'origin'});return true;}
   if(!allow('result:'+ip,40,3600000)){json(res,429,{error:'rate_limit'});return true;}
   const b=await body(req),keys=['water','power','farm','nature','access','housing'];
   if(b.consent!==true||typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id)||!['balanced','dry','growth'].includes(b.scenario)||keys.some(k=>!Number.isInteger(b.scores?.[k])||b.scores[k]<0||b.scores[k]>100)){json(res,400,{error:'invalid_result'});return true;}
   const vals=keys.map(k=>b.scores[k]),mean=vals.reduce((a,c)=>a+c,0)/6,min=Math.min(...vals),gap=Math.max(...vals)-min,score=Math.round(Math.max(0,Math.min(100,.65*mean+.35*min-.15*gap)));
   db.prepare('INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)').run(b.id,Date.now(),b.scenario,score,...vals);json(res,200,{ok:true});return true;
  }
  if(!path.startsWith('/api/admin/'))return false;
  const a=path.slice(11);
  if(req.method==='POST'&&req.headers.origin&&req.headers.origin!=='https://'+req.headers.host){json(res,403,{error:'origin'});return true;}
  if(a==='login'&&req.method==='POST'){
   if(!hash){json(res,503,{error:'admin_not_configured'});return true;}
   if(!allow('admin-login-global',12,900000)||!allow('admin-login:'+ip,6,900000)){json(res,429,{error:'rate_limit'});return true;}
   const b=await body(req);if(!verify(b.password)){json(res,401,{error:'wrong_password'});return true;}
   const t=randomBytes(32).toString('hex');sessions.set(digest(t),Date.now()+8*3600000);res.setHeader('Set-Cookie',cookie(t,28800));json(res,200,{ok:true});return true;
  }
  const auth=session(req);if(!auth){json(res,401,{error:'login_required'});return true;}
  if(a==='logout'&&req.method==='POST'){sessions.delete(auth);res.setHeader('Set-Cookie',cookie('',0));json(res,200,{ok:true});return true;}
  if(a==='dashboard'&&req.method==='GET'){
   const n=(q,...v)=>db.prepare(q).get(...v).n;
   json(res,200,{total:n('SELECT count(*) n FROM visitors'),active:n('SELECT count(*) n FROM visitors WHERE last_seen>=?',Date.now()-90000),privateCount:n("SELECT count(*) n FROM feedback WHERE visibility='private'"),publicCount:n("SELECT count(*) n FROM feedback WHERE visibility='public'"),reviews:db.prepare('SELECT id,message,visibility,created_at FROM feedback ORDER BY created_at DESC LIMIT 500').all(),games:db.prepare('SELECT * FROM results ORDER BY created_at DESC LIMIT 500').all(),averages:db.prepare('SELECT count(*) AS count,avg(score) AS score,avg(water) AS water,avg(power) AS power,avg(farm) AS farm,avg(nature) AS nature,avg(access) AS access,avg(housing) AS housing FROM results').get(),daily:db.prepare('SELECT day,calls FROM daily ORDER BY day DESC LIMIT 30').all(),research:db.prepare('SELECT count(*) AS count,avg(pre) AS pre,avg(post) AS post FROM research').get(),ai:aiStatus()});return true;
  }
  if(a==='delete-feedback'&&req.method==='POST'){const b=await body(req);if(typeof b.id!=='string'||!/^[a-f0-9]{24}$/.test(b.id)){json(res,400,{error:'invalid_id'});return true;}json(res,200,{ok:db.prepare('DELETE FROM feedback WHERE id=?').run(b.id).changes>0});return true;}
  if(a==='feedback.csv'&&req.method==='GET'){csv(res,'ulukent-feedback.csv',['id','visibility','message','created_at'],db.prepare('SELECT * FROM feedback ORDER BY created_at DESC').all().map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='results.csv'&&req.method==='GET'){csv(res,'ulukent-results.csv',['id','created_at','scenario','score','water','power','farm','nature','access','housing'],db.prepare('SELECT * FROM results ORDER BY created_at DESC').all().map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='research.csv'&&req.method==='GET'){csv(res,'ulukent-research.csv',['id','created_at','scenario','difficulty','pre','post','pre_answers','post_answers'],db.prepare('SELECT * FROM research ORDER BY created_at DESC').all().map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='usage.csv'&&req.method==='GET'){csv(res,'ulukent-ai-usage.csv',['day','calls'],db.prepare('SELECT day,calls FROM daily ORDER BY day DESC').all());return true;}
  json(res,404,{error:'not_found'});return true;
 };
}
