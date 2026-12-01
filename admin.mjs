import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {normalizePlayerName} from './competition.mjs';
import {summarizeResearch,studySummary,researchQuality,RESEARCH_INSTRUCTIONS} from './research-ai.mjs';
export async function makeAdmin(db,root,allow,body,json,aiStatus,ai,adminLive,aiUsage){
 await db.exec("CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL,scenario TEXT NOT NULL,score INTEGER NOT NULL,water INTEGER NOT NULL,power INTEGER NOT NULL,farm INTEGER NOT NULL,nature INTEGER NOT NULL,access INTEGER NOT NULL,housing INTEGER NOT NULL)");
 await db.exec('CREATE TABLE IF NOT EXISTS admin_kdy_grants(id TEXT PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES player_profiles(id),amount INTEGER NOT NULL CHECK(amount>0),reason TEXT NOT NULL,created_at BIGINT NOT NULL)');
 await db.exec("ALTER TABLE research ADD COLUMN IF NOT EXISTS protocol_version TEXT; ALTER TABLE research ALTER COLUMN protocol_version SET DEFAULT 'research-v40'");
 const hash=process.env.ADMIN_PASSWORD_HASH||'',sessions=new Map(),page=readFileSync(new URL('./public/admin.html',import.meta.url));
 const digest=t=>createHash('sha256').update(t).digest('hex');
 function verify(p){if(typeof p!=='string'||p.length>200)return false;try{const [salt,h]=hash.split(':');if(!/^[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{128}$/.test(h))return false;return timingSafeEqual(scryptSync(p,Buffer.from(salt,'hex'),64),Buffer.from(h,'hex'));}catch{return false;}}
 function session(req){const t=(req.headers.cookie||'').match(/(?:^|;\s*)ulukent_admin=([a-f0-9]{64})(?:;|$)/)?.[1];if(!t)return null;const k=digest(t);if((sessions.get(k)||0)<=Date.now()){sessions.delete(k);return null;}return k;}
 function cookie(t,n){return 'ulukent_admin='+t+'; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age='+n;}
 setInterval(()=>{for(const [k,v] of sessions)if(v<Date.now())sessions.delete(k);},60000).unref();
 function csvCell(v){let x=String(v??'');if(/^\s*[=+\-@]|^[\t\r]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"';}
 function csv(res,name,cols,rows){res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end('\uFEFF'+[cols.map(csvCell).join(';'),...rows.map(r=>cols.map(c=>csvCell(r[c])).join(';'))].join('\r\n'));}

 const labGate='<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ulukent2050 · Yetkili laboratuvar girişi</title><style> *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#102725;color:#eff7eb;font:16px/1.55 system-ui,sans-serif;padding:16px}main{width:min(100%,440px);background:#1b3934;border:1px solid #52776b;border-radius:18px;padding:24px}h1{font-size:26px;margin:8px 0}p{color:#b9d2c6}label{display:block;font-weight:700}input,button{font:inherit;width:100%;min-height:48px;margin-top:8px;border-radius:10px;padding:10px;border:1px solid #52776b}input{color:#fff;background:#142e2b}button{background:#c3ee93;color:#14332a;font-weight:800;cursor:pointer}button:disabled{opacity:.55}a{color:#c3ee93}#status{min-height:24px;color:#ffe391}small{color:#b9d2c6}input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #ffe391;outline-offset:3px}</style></head><body><main><small>ULUKENT 2050 · YETKİLİ ERİŞİM</small><h1>🔒 Belediye ve Bilim Laboratuvarı</h1><p>Bu alan yönetici erişimine özeldir. Mevcut yönetici şifrenle giriş yap.</p><form id="gate" method="post" action="/api/admin/login"><label for="password">Yönetici şifresi</label><input id="password" name="password" type="password" maxlength="200" autocomplete="current-password" required autofocus><button id="submit" type="submit">Laboratuvara giriş yap</button></form><p id="status" role="status" aria-live="polite"></p><a href="/">← Ana oyuna dön</a></main><script>document.getElementById("gate").addEventListener("submit",async function(e){e.preventDefault();const input=document.getElementById("password"),button=document.getElementById("submit"),status=document.getElementById("status");button.disabled=true;status.textContent="Giriş kontrol ediliyor…";try{const res=await fetch("/api/admin/login",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:input.value})});input.value="";if(res.ok){location.reload();return;}status.textContent=res.status===429?"Çok fazla deneme. Daha sonra tekrar dene.":res.status===503?"Yönetici girişi yapılandırılmamış.":"Şifre yanlış veya giriş yapılamadı.";}catch{input.value="";status.textContent="Bağlantı hatası.";}finally{button.disabled=false;}});</script></body></html>';
 const labPage=readFileSync(new URL('./public/city-lab.html',import.meta.url));
 return async(req,res,path,ip)=>{
  if(path==='/city-lab.html'||path==='/city-lab'||path==='/city-lab/'){
   if(req.method!=='GET'&&req.method!=='HEAD'){json(res,405,{error:'method_not_allowed'});return true;}
   res.writeHead(302,{Location:'/api/admin/city-lab','Cache-Control':'no-store'});res.end();return true;
  }
  if(path==='/api/admin/city-lab'||path==='/api/admin/city-lab/'){
   if(req.method!=='GET'&&req.method!=='HEAD'){json(res,405,{error:'method_not_allowed'});return true;}
   const authorized=!!session(req);
   res.writeHead(authorized?200:401,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' blob: data:; frame-src https://www.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
   res.end(req.method==='HEAD'?undefined:authorized?labPage:labGate);return true;
  }
  if(req.method==='GET'&&(path==='/admin'||path==='/admin/')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(page);return true;}
  if(path==='/api/results'&&req.method==='POST'){
   if(req.headers.origin&&req.headers.origin!=='https://'+req.headers.host){json(res,403,{error:'origin'});return true;}
   if(!allow('result:'+ip,40,3600000)){json(res,429,{error:'rate_limit'});return true;}
   const b=await body(req),keys=['water','power','farm','nature','access','housing'];
   if(b.consent!==true||typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id)||!['balanced','dry','growth'].includes(b.scenario)||keys.some(k=>!Number.isInteger(b.scores?.[k])||b.scores[k]<0||b.scores[k]>100)){json(res,400,{error:'invalid_result'});return true;}
   const vals=keys.map(k=>b.scores[k]),mean=vals.reduce((a,c)=>a+c,0)/6,min=Math.min(...vals),gap=Math.max(...vals)-min,score=Math.round(Math.max(0,Math.min(100,.65*mean+.35*min-.15*gap)));
   (await db.prepare('INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)').run(b.id,Date.now(),b.scenario,score,...vals));json(res,200,{ok:true});return true;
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
  if(a==='profile-recovery'&&req.method==='POST'){if(!allow('admin-profile-sensitive-global',12,900000)||!allow('admin-recovery:'+auth,8,900000)){json(res,429,{error:'rate_limit'});return true;}const b=await body(req);if(!verify(b.password)){json(res,403,{error:'wrong_password'});return true;}if(!/^[a-f0-9]{32}$/.test(b.profileId||'')){json(res,400,{error:'invalid_profile'});return true;}const code=randomBytes(20).toString('hex'),expires=Date.now()+900000;const p=await db.prepare('UPDATE player_profiles SET recovery_hash=?,recovery_expires=? WHERE id=? AND disabled=false RETURNING id,name').get(digest(code),expires,b.profileId);if(!p){json(res,404,{error:'profile_missing'});return true;}json(res,200,{code,name:p.name,expires});return true;}
  if(a==='profile-release-name'&&req.method==='POST'){if(!allow('admin-profile-sensitive-global',12,900000)||!allow('admin-release:'+auth,8,900000)){json(res,429,{error:'rate_limit'});return true;}const b=await body(req);if(!verify(b.password)){json(res,403,{error:'wrong_password'});return true;}if(typeof b.name!=='string'||b.name.length<2||b.name.length>24||!(/^[\p{L}\p{M}\p{N} _.-]+$/u.test(b.name))){json(res,400,{error:'invalid_name'});return true;}const k=normalizePlayerName(b.name);const row=await db.prepare('DELETE FROM player_name_claims c WHERE c.name_key=? AND NOT EXISTS(SELECT 1 FROM player_profiles p WHERE p.name_key=c.name_key AND p.disabled=false) RETURNING name_key').get(k);if(!row){json(res,409,{error:'name_active_or_not_reserved'});return true;}json(res,200,{ok:true});return true;}
  if(a==='logout'&&req.method==='POST'){sessions.delete(auth);res.setHeader('Set-Cookie',cookie('',0));json(res,200,{ok:true});return true;}
  if(a==='live-room'&&(req.method==='GET'||req.method==='POST')){
   if(typeof adminLive!=='function'){json(res,503,{error:'live_unavailable'});return true;}
   if(!allow('admin-live',180,60000)){json(res,429,{error:'rate_limit'});return true;}
   const b=req.method==='GET'?{action:'status'}:await body(req);const result=await adminLive(b||{});const {status=200,...payload}=result;json(res,status,payload);return true;
  }
  if(a==='kdy-grants'&&req.method==='GET'){
   const rows=await db.prepare('SELECT g.id,g.amount,g.reason,g.created_at,p.name FROM admin_kdy_grants g JOIN player_profiles p ON p.id=g.profile_id ORDER BY g.created_at DESC LIMIT 50').all();json(res,200,{rows});return true;
  }
  if(a==='grant-kdy'&&req.method==='POST'){
   const b=await body(req),reason=typeof b.reason==='string'?b.reason.trim():'';
   if(!/^[a-f0-9]{32}$/.test(b.profileId||'')||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(b.id||'')||!Number.isInteger(b.amount)||b.amount<1||b.amount>10000||reason.length<1||reason.length>120){json(res,400,{error:'invalid_grant'});return true;}
   if(!allow('admin-kdy-grants',30,60000)){json(res,429,{error:'rate_limit'});return true;}
   const profile=await db.prepare('SELECT id,name FROM player_profiles WHERE id=?').get(b.profileId);
   if(!profile){json(res,404,{error:'profile_missing'});return true;}
   await db.prepare('INSERT INTO player_wallets(profile_id) VALUES(?) ON CONFLICT DO NOTHING').run(profile.id);
   await db.prepare('WITH granted AS (INSERT INTO admin_kdy_grants(id,profile_id,amount,reason,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING profile_id,amount) UPDATE player_wallets w SET balance=w.balance+g.amount FROM granted g WHERE w.profile_id=g.profile_id').run(b.id,profile.id,b.amount,reason,Date.now());
   const g=await db.prepare('SELECT profile_id,amount,reason FROM admin_kdy_grants WHERE id=?').get(b.id);
   if(!g||g.profile_id!==profile.id||g.amount!==b.amount||g.reason!==reason){json(res,409,{error:'grant_conflict'});return true;}
   const w=await db.prepare('SELECT balance FROM player_wallets WHERE profile_id=?').get(profile.id);json(res,200,{ok:true,name:profile.name,balance:w.balance,amount:g.amount});return true;
  }
  if(a==='ai-usage'&&req.method==='GET'){json(res,200,await aiUsage.list());return true;}
  if(a==='ratings'&&req.method==='GET'){const rows=await db.prepare('SELECT g.vote_id AS id,g.score,g.created_at,g.updated_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name,CASE WHEN g.profile_id IS NULL THEN 0 ELSE 1 END AS named_rating FROM game_ratings g LEFT JOIN player_profiles p ON p.id=g.profile_id ORDER BY g.updated_at DESC LIMIT 1000').all();json(res,200,{rows});return true;}
  if(a==='ratings.csv'&&req.method==='GET'){csv(res,'ulukent-ratings.csv',['player_name','identity_status','score','created_at','updated_at'],(await db.prepare('SELECT g.score,g.created_at,g.updated_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name,CASE WHEN g.profile_id IS NULL THEN 0 ELSE 1 END AS named_rating FROM game_ratings g LEFT JOIN player_profiles p ON p.id=g.profile_id ORDER BY g.updated_at DESC').all()).map(x=>({...x,identity_status:x.player_name?'named':Number(x.named_rating)?'profile_disabled':'legacy_anonymous',created_at:new Date(Number(x.created_at)).toISOString(),updated_at:new Date(Number(x.updated_at)).toISOString()})));return true;}
  if(a==='rating-delete'&&req.method==='POST'){const b=await body(req);if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id)){json(res,400,{error:'invalid_rating'});return true;}const r=await db.prepare('DELETE FROM game_ratings WHERE vote_id=?').run(b.id);json(res,r.changes?200:404,r.changes?{ok:true}:{error:'rating_missing'});return true;}
  if(a==='player-analytics'&&req.method==='GET'){
   if(!allow('admin-player-analytics',120,60000)){json(res,429,{error:'rate_limit'});return true;}
   const now=Date.now(),cutoff=now-90000;
   const ratings=await db.prepare('SELECT count(*) AS count,avg(score) AS average,min(score) AS lowest,max(score) AS highest FROM game_ratings').get();
   const distribution=await db.prepare('SELECT score,count(*) AS count FROM game_ratings GROUP BY score ORDER BY score').all();
   const visitors=await db.prepare('SELECT alias,session_started,last_seen FROM visitors WHERE last_seen>=? ORDER BY session_started ASC NULLS LAST,alias LIMIT 500').all(cutoff);
   const active=(await db.prepare('SELECT count(*) AS n FROM visitors WHERE last_seen>=?').get(cutoff)).n;
   const ratingRows=await db.prepare('SELECT g.vote_id AS id,g.score,g.created_at,g.updated_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name,CASE WHEN g.profile_id IS NULL THEN 0 ELSE 1 END AS named_rating FROM game_ratings g LEFT JOIN player_profiles p ON p.id=g.profile_id ORDER BY g.updated_at DESC LIMIT 1000').all();json(res,200,{ratings,distribution,ratingRows,active,at:now,visitors:visitors.map(v=>({alias:v.alias,started:v.session_started,lastSeen:v.last_seen,seconds:v.session_started==null?null:Math.floor(Math.max(0,v.last_seen-v.session_started)/1000)}))});return true;
  }
  if(a==='room-behavior'&&req.method==='GET'){const rows=await db.prepare("SELECT snapshot FROM live_room_snapshots WHERE phase IN ('finished','abandoned') ORDER BY updated_at DESC LIMIT 100").all();let started=0,finished=0,minutes=0,timed=0;const stops=Array(21).fill(0);for(const {snapshot:s} of rows){if(!s.startedAt)continue;const limit=s.hosted&&s.mode==='quick5'?5:s.hosted&&s.mode==='quick10'?10:20;for(const [,p] of s.players||[]){if(!p.decisionConsent)continue;started++;if(p.turn>=limit&&!p.forfeited){finished++;if(s.finishedAt>s.startedAt){minutes+=(s.finishedAt-s.startedAt)/60000;timed++;}}else stops[Math.max(0,Math.min(20,Number(p.turn)||0))]++;}}json(res,200,{started,finished,completion:started?Math.round(100*finished/started):null,meanRoomMinutes:timed?Math.round(minutes/timed*10)/10:null,stops,scope:'Son en fazla 100 bitmiş/terk edilmiş oda, ayrı karar paylaşımı onaylı oturumlar. Tekil kişi veya aktif oyun süresi değildir.'});return true;}
  if(a==='dashboard'&&req.method==='GET'){
   const n=async(q,...v)=>(await db.prepare(q).get(...v)).n;
   json(res,200,{total:await n('SELECT count(*) n FROM visitors'),active:await n('SELECT count(*) n FROM visitors WHERE last_seen>=?',Date.now()-90000),privateCount:await n("SELECT count(*) n FROM feedback WHERE visibility='private'"),publicCount:await n("SELECT count(*) n FROM feedback WHERE visibility='public'"),reviews:(await db.prepare('SELECT f.id,f.message,f.visibility,f.created_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name FROM feedback f LEFT JOIN player_profiles p ON f.profile_id=p.id ORDER BY f.created_at DESC LIMIT 500').all()),games:(await db.prepare('SELECT * FROM results ORDER BY created_at DESC LIMIT 500').all()),averages:(await db.prepare('SELECT count(*) AS count,avg(score) AS score,avg(water) AS water,avg(power) AS power,avg(farm) AS farm,avg(nature) AS nature,avg(access) AS access,avg(housing) AS housing FROM results').get()),daily:(await db.prepare('SELECT day,calls FROM daily ORDER BY day DESC LIMIT 30').all()),research:(await db.prepare('SELECT count(*) AS total,count(post) AS count,count(*)-count(post) AS pending,avg(pre) AS all_pre,avg(CASE WHEN post IS NOT NULL THEN pre END) AS pre,avg(post) AS post FROM research').get()),storage:db.mode,ai:aiStatus()});return true;
  }
  if(a==='study-assign'&&req.method==='POST'){
   const b=await body(req);if(!/^[a-f0-9]{32}$/.test(b.profileId||'')||!['game','comparison','unassigned'].includes(b.group)||!Number.isInteger(b.minutes)||b.minutes<5||b.minutes>120){json(res,400,{error:'invalid_assignment'});return true;}
   const p=await db.prepare('SELECT id FROM player_profiles WHERE id=?').get(b.profileId);if(!p){json(res,404,{error:'profile_missing'});return true;}
   await db.prepare('INSERT INTO study_assignments(profile_id,study_group,min_minutes) VALUES(?,?,?) ON CONFLICT(profile_id) DO UPDATE SET study_group=excluded.study_group,min_minutes=excluded.min_minutes').run(p.id,b.group,b.minutes);json(res,200,{ok:true});return true;
  }
  async function protocolStats(){const rows=await db.prepare("SELECT r.id,r.created_at,r.pre,r.post,r.protocol_version,i.profile_id,i.study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id ORDER BY r.created_at,r.id LIMIT 10001").all();return rows.length>10000?null:studySummary(rows);}
  if(a==='protocol-quality.csv'&&req.method==='GET'){const records=await db.prepare("SELECT r.id,r.created_at,r.pre,r.post,r.protocol_version,i.profile_id,i.study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id ORDER BY r.created_at,r.id LIMIT 10001").all();if(records.length>10000){json(res,422,{error:'research_too_large'});return true;}csv(res,'ulukent-protocol-quality.csv',['protocol','group','enrolled','paired','missing','invalid','preCeiling','postCeiling','medianChange'],researchQuality(records));return true;}
  if(a==='protocol-stats'&&req.method==='GET'){const stats=await protocolStats();json(res,stats?200:422,stats||{error:'research_too_large'});return true;}
  if(a==='protocol-stats.csv'&&req.method==='GET'){const stats=await protocolStats();if(!stats){json(res,422,{error:'research_too_large'});return true;}const rows=Object.entries(stats.groups).filter(([_,v])=>v.enrolled>=5&&v.paired>=5).map(([group,v])=>({protocol:stats.protocol,group,...v}));csv(res,'ulukent-protocol-stats.csv',['protocol','group','enrolled','paired','missing','completion','preMean','postMean','meanChange','changeSD','dz','changeCI'],rows);return true;}
  if(a==='research-stats'&&req.method==='GET'){
   const rows=await db.prepare('SELECT pre_answers,post,post_answers FROM research ORDER BY created_at LIMIT 10001').all();
   if(rows.length>10000){json(res,422,{error:'research_too_large'});return true;}
   const summary=summarizeResearch(rows);const grouped=await db.prepare("SELECT r.pre_answers,r.post,r.post_answers,COALESCE(i.study_group,'unassigned') AS study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id ORDER BY r.created_at LIMIT 10001").all();const groups=Object.fromEntries(['game','comparison','unassigned'].map(g=>[g,summarizeResearch(grouped.filter(x=>x.study_group===g))]));json(res,200,{summary,groups,at:Date.now()});return true;
  }
  if(a==='research-analysis'&&req.method==='POST'){
   const b=await body(req);
   const focuses={general:'Genel değerlendirme',topics:'Konu bazında öğrenme kazanımları',method:'Yöntem ve bilimsel sınırlılıklar',report:'Araştırma raporuna uygun bulgular ve sınırlılıklar'};
   if(!b||!Object.hasOwn(focuses,b.focus)){json(res,400,{error:'invalid_focus'});return true;}
   const selected=b.profileId||null;if(selected!==null&&(typeof selected!=='string'||!/^[a-f0-9]{32}$/.test(selected))){json(res,400,{error:'invalid_profile'});return true;}
   const rows=selected?await db.prepare('SELECT r.pre_answers,r.post,r.post_answers,i.study_group FROM research r JOIN research_identity i ON i.research_id=r.id WHERE i.profile_id=? ORDER BY r.created_at LIMIT 10001').all(selected):await db.prepare("SELECT r.pre_answers,r.post,r.post_answers,COALESCE(i.study_group,'unassigned') AS study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id ORDER BY r.created_at LIMIT 10001").all();
   if(rows.length>10000){json(res,422,{error:'research_too_large'});return true;}
   const summary=summarizeResearch(rows),at=new Date().toISOString();
   if(!summary.paired){json(res,200,{usedAI:false,summary,at,analysis:'Henüz eşleştirilmiş ön test ve son test bulunmuyor. Ön testler kaydedilmiş olsa bile öğrenme puanı farkı hesaplanamaz. Son testler tamamlandıktan sonra yeniden analiz edebilirsin. Bu işlemde yapay zekâ kullanılmadı.'});return true;}
   if(!aiStatus().configured||typeof ai!=='function'){json(res,503,{error:'ai_not_configured'});return true;}
   if(!allow('research-ai-global',6,3600000)){json(res,429,{error:'rate_limit'});return true;}
   const analysis=await ai(RESEARCH_INSTRUCTIONS+' Gruplar ayrı verilmişse oyun, karşılaştırma ve atanmamış oturumları ayrı yorumla; karma ortalamayı oyunun etkisi sayma. Grup ataması veya öz beyan tek başına randomize deney kanıtı değildir.',JSON.stringify({focus:focuses[b.focus],scope:selected?'Tek seçili oyuncunun gönüllü test oturumları':'Tüm gönüllü oturumlar',summary,groups:Object.fromEntries(['game','comparison','unassigned'].map(g=>[g,summarizeResearch(rows.filter(x=>(x.study_group||'unassigned')===g))]))}),1200);
   json(res,200,{usedAI:true,summary,at,analysis});return true;
  }
  if(a==='restore'&&req.method==='POST'){
   const b=await body(req),spec={
    feedback:['id','visibility','message','created_at'],
    results:['id','created_at','scenario','score','water','power','farm','nature','access','housing'],
    research:['id','created_at','scenario','difficulty','pre','post','pre_answers','post_answers'],
    daily:['day','calls']
   };
   if(!Object.hasOwn(spec,b.kind)||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>25){json(res,400,{error:'invalid_backup'});return true;}
   const num=(v,min,max)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
   const date=v=>{const n=typeof v==='number'?v:Date.parse(v);return Number.isInteger(n)&&n>0&&n<=Date.now()+86400000?n:null;};
   const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v);
   const scenario=v=>['balanced','dry','growth'].includes(v);
   const answers=v=>{try{const a=typeof v==='string'?JSON.parse(v):v;return Array.isArray(a)&&a.length===10&&a.every(n=>num(n,0,2))?JSON.stringify(a):null;}catch{return null;}};
   const rows=[];for(const x of b.rows){if(!x||typeof x!=='object'){json(res,400,{error:'invalid_row'});return true;}const ts=date(x.created_at);
    if(b.kind==='feedback'){if(!ts||typeof x.id!=='string'||!/^[a-f0-9]{24}$/.test(x.id)||!['private','public'].includes(x.visibility)||typeof x.message!=='string'||x.message.length<10||x.message.length>801){json(res,400,{error:'invalid_row'});return true;}rows.push([x.id,x.message,x.visibility,ts]);}
    else if(b.kind==='results'){const k=['score','water','power','farm','nature','access','housing'];if(!ts||!uuid(x.id)||!scenario(x.scenario)||!k.every(v=>num(x[v],0,100))){json(res,400,{error:'invalid_row'});return true;}rows.push([x.id,ts,x.scenario,...k.map(v=>x[v])]);}
    else if(b.kind==='research'){const pre=answers(x.pre_answers),pending=x.post==null||x.post==='',post=pending?null:answers(x.post_answers);if(!ts||!uuid(x.id)||!scenario(x.scenario)||!['easy','normal','hard'].includes(x.difficulty)||!num(x.pre,0,10)||(!pending&&(!num(x.post,0,10)||!post))||!pre||(pending&&x.post_answers!=null&&x.post_answers!=='')){json(res,400,{error:'invalid_row'});return true;}rows.push([x.id,ts,x.scenario,x.difficulty,x.pre,pending?null:x.post,pre,post]);}
    else{if(typeof x.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.day)||!num(x.calls,0,1000000)){json(res,400,{error:'invalid_row'});return true;}rows.push([x.day,x.calls]);}
   }
   const queries={feedback:'INSERT OR IGNORE INTO feedback(id,message,visibility,created_at) VALUES(?,?,?,?)',results:'INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)',research:'INSERT INTO research VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET post=excluded.post,post_answers=excluded.post_answers,scenario=excluded.scenario,difficulty=excluded.difficulty WHERE research.post IS NULL AND excluded.post IS NOT NULL AND research.pre_answers=excluded.pre_answers',daily:'INSERT INTO daily VALUES(?,?) ON CONFLICT(day) DO UPDATE SET calls=CASE WHEN excluded.calls>daily.calls THEN excluded.calls ELSE daily.calls END'};
   let written=0;for(const v of rows)written+=(await db.prepare(queries[b.kind]).run(...v)).changes||0;json(res,200,{ok:true,written});return true;
  }
  if(a==='player-history'&&req.method==='POST'){
   const b=await body(req);if(typeof b.profileId!=='string'||!/^[a-f0-9]{32}$/.test(b.profileId)){json(res,400,{error:'invalid_profile'});return true;}
   const p=await db.prepare('SELECT p.name,COALESCE(r.rp,0) AS rp,COALESCE(w.balance,0) AS balance FROM player_profiles p LEFT JOIN player_ranks r ON r.profile_id=p.id LEFT JOIN player_wallets w ON w.profile_id=p.id WHERE p.id=?').get(b.profileId);if(!p){json(res,404,{error:'profile_missing'});return true;}
   const matches=await db.prepare('SELECT m.score,m.place,m.finishers,m.rp_delta,m.created_at,COALESCE(w.amount,0) AS kdy FROM rank_match_rewards m LEFT JOIN cosmetic_rewards w ON w.profile_id=m.profile_id AND w.round_id=m.round_id WHERE m.profile_id=? AND m.created_at>=? ORDER BY m.created_at DESC LIMIT 100').all(b.profileId,Date.now()-86400000);
   const rewards=await db.prepare('SELECT amount,created_at FROM cosmetic_rewards WHERE profile_id=? AND created_at>=? ORDER BY created_at DESC LIMIT 100').all(b.profileId,Date.now()-86400000);
   const changes=await db.prepare('SELECT previous_rp,new_rp,reason,created_at FROM admin_rank_changes WHERE profile_id=? ORDER BY created_at DESC LIMIT 50').all(b.profileId);
   json(res,200,{profile:p,matches,rewards,changes});return true;
  }
  if(a==='rank-history'&&req.method==='GET'){
   const rows=await db.prepare('SELECT g.previous_rp,g.new_rp,g.reason,g.created_at,p.name FROM admin_rank_changes g JOIN player_profiles p ON p.id=g.profile_id ORDER BY g.created_at DESC LIMIT 50').all();json(res,200,{rows});return true;
  }
  if(a==='set-rank'&&req.method==='POST'){
   const b=await body(req),reason=typeof b.reason==='string'?b.reason.trim():'';
   if(!/^[a-f0-9]{32}$/.test(b.profileId||'')||!Number.isInteger(b.rp)||b.rp<0||b.rp>1000000||!reason||reason.length>120){json(res,400,{error:'invalid_rank'});return true;}
   if(!allow('admin-rank',30,60000)){json(res,429,{error:'rate_limit'});return true;}
   const p=await db.prepare('SELECT id,name FROM player_profiles WHERE id=?').get(b.profileId);
   if(!p){json(res,404,{error:'profile_missing'});return true;}
   await db.prepare('INSERT INTO player_ranks(profile_id) VALUES(?) ON CONFLICT DO NOTHING').run(p.id);
   const change=await db.prepare('WITH prior AS MATERIALIZED (SELECT rp FROM player_ranks WHERE profile_id=? FOR UPDATE), updated AS (UPDATE player_ranks r SET rp=? FROM prior WHERE r.profile_id=? RETURNING prior.rp AS previous_rp,r.rp AS new_rp) INSERT INTO admin_rank_changes(id,profile_id,previous_rp,new_rp,reason,created_at) SELECT ?,?,previous_rp,new_rp,?,? FROM updated RETURNING previous_rp,new_rp').get(p.id,b.rp,p.id,randomBytes(16).toString('hex'),p.id,reason,Date.now());
   json(res,200,{name:p.name,...change});return true;
  }
  if(a==='profiles'&&req.method==='GET'){const profiles=await db.prepare('SELECT p.id,p.name,count(i.research_id) AS attempts,COALESCE(w.balance,0) AS balance,COALESCE(pr.rp,0) AS rp,COALESCE(s.study_group,\'unassigned\') AS study_group FROM player_profiles p LEFT JOIN research_identity i ON i.profile_id=p.id LEFT JOIN player_wallets w ON w.profile_id=p.id LEFT JOIN player_ranks pr ON pr.profile_id=p.id LEFT JOIN study_assignments s ON s.profile_id=p.id WHERE p.disabled=false GROUP BY p.id,p.name,w.balance,pr.rp,s.study_group ORDER BY p.name,p.id LIMIT 5000').all();json(res,200,{profiles});return true;}
  if(a==='records'&&req.method==='POST'){const b=await body(req);const queries={research:'SELECT r.*,p.name AS player_name,i.pre_raw,i.post_raw,i.study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id LEFT JOIN player_profiles p ON p.id=i.profile_id ORDER BY r.created_at DESC LIMIT 50 OFFSET ?',visitors:'SELECT alias,first_seen,last_seen FROM visitors ORDER BY first_seen DESC,alias LIMIT 50 OFFSET ?',results:'SELECT * FROM results ORDER BY created_at DESC LIMIT 50 OFFSET ?',feedback:'SELECT f.id,f.message,f.visibility,f.created_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name FROM feedback f LEFT JOIN player_profiles p ON f.profile_id=p.id ORDER BY f.created_at DESC LIMIT 50 OFFSET ?',daily:'SELECT day,calls FROM daily ORDER BY day DESC LIMIT 50 OFFSET ?'};if(!Object.hasOwn(queries,b.kind)||!Number.isInteger(b.offset)||b.offset<0||b.offset>1000000){json(res,400,{error:'invalid_page'});return true;}const selected=b.profileId||null;if(selected!==null&&(typeof selected!=='string'||!/^[a-f0-9]{32}$/.test(selected))){json(res,400,{error:'invalid_profile'});return true;}const rows=b.kind==='research'&&selected?await db.prepare('SELECT r.*,p.name AS player_name,i.pre_raw,i.post_raw,i.study_group FROM research r JOIN research_identity i ON i.research_id=r.id JOIN player_profiles p ON p.id=i.profile_id WHERE p.id=? ORDER BY r.created_at DESC LIMIT 50 OFFSET ?').all(selected,b.offset):await db.prepare(queries[b.kind]).all(b.offset);json(res,200,{rows,offset:b.offset,more:rows.length===50});return true;}
  if(a==='visitors.csv'&&req.method==='GET'){csv(res,'ulukent-visitors.csv',['alias','first_seen','last_seen'],(await db.prepare('SELECT alias,first_seen,last_seen FROM visitors ORDER BY first_seen DESC').all()).map(x=>({...x,first_seen:new Date(x.first_seen).toISOString(),last_seen:new Date(x.last_seen).toISOString()})));return true;}
  if(a==='delete-feedback'&&req.method==='POST'){const b=await body(req);if(typeof b.id!=='string'||!/^[a-f0-9]{24}$/.test(b.id)){json(res,400,{error:'invalid_id'});return true;}json(res,200,{ok:(await db.prepare('DELETE FROM feedback WHERE id=?').run(b.id)).changes>0});return true;}
  if(a==='feedback.csv'&&req.method==='GET'){csv(res,'ulukent-feedback.csv',['id','visibility','message','created_at','player_name'],(await db.prepare('SELECT f.id,f.visibility,f.message,f.created_at,CASE WHEN p.disabled=false THEN p.name ELSE NULL END AS player_name FROM feedback f LEFT JOIN player_profiles p ON f.profile_id=p.id ORDER BY f.created_at DESC').all()).map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='results.csv'&&req.method==='GET'){csv(res,'ulukent-results.csv',['id','created_at','scenario','score','water','power','farm','nature','access','housing'],(await db.prepare('SELECT * FROM results ORDER BY created_at DESC').all()).map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='research-aggregate.csv'&&req.method==='GET'){const rows=await db.prepare('SELECT r.scenario,r.difficulty,count(*) AS paired_count,avg(r.pre) AS pre_mean,avg(r.post) AS post_mean,avg(r.post-r.pre) AS mean_change FROM research r WHERE r.post IS NOT NULL GROUP BY r.scenario,r.difficulty HAVING count(*)>=5 ORDER BY r.scenario,r.difficulty').all();csv(res,'ulukent-research-aggregate.csv',['scenario','difficulty','paired_count','pre_mean','post_mean','mean_change'],rows);return true;}
  if(a==='research.csv'&&req.method==='GET'){csv(res,'ulukent-research.csv',['id','created_at','scenario','difficulty','pre','post','pre_answers','post_answers','player_name','pre_raw','post_raw','study_group','protocol_version'],(await db.prepare('SELECT r.*,p.name AS player_name,i.pre_raw,i.post_raw,i.study_group FROM research r LEFT JOIN research_identity i ON i.research_id=r.id LEFT JOIN player_profiles p ON p.id=i.profile_id ORDER BY r.created_at DESC').all()).map(x=>({...x,created_at:new Date(x.created_at).toISOString()})));return true;}
  if(a==='usage.csv'&&req.method==='GET'){csv(res,'ulukent-ai-usage.csv',['day','calls'],(await db.prepare('SELECT day,calls FROM daily ORDER BY day DESC').all()));return true;}
  json(res,404,{error:'not_found'});return true;
 };
}
