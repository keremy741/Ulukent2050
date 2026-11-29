import {randomBytes} from 'node:crypto';
import {makeCompetition,competitionScore,roomAnalysisData} from './competition.mjs';
export const QUIZ_KEYS={pre:[1,2,0,1,2,0,2,1,0,1],post:[2,0,1,2,1,0,1,2,1,0]};
export async function makeLiving(db,allow,body,json,ai,aiStatus){
 await db.exec("CREATE TABLE IF NOT EXISTS research(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL,scenario TEXT NOT NULL,difficulty TEXT NOT NULL,pre INTEGER NOT NULL,post INTEGER,pre_answers TEXT NOT NULL,post_answers TEXT)");
 if(db.mode==='postgres')await db.exec('ALTER TABLE research ALTER COLUMN post DROP NOT NULL, ALTER COLUMN post_answers DROP NOT NULL');
 const competition=await makeCompetition(db,allow,body,json);
 const rooms=new Map(),keys=['water','power','farm','nature','access','housing'],scenarios=['balanced','dry','growth'],levels=['easy','normal','hard'];
 const clean=()=>{const now=Date.now();for(const [code,r] of rooms){if(now-r.last>7200000)rooms.delete(code);}};
 setInterval(clean,60000).unref();
 const token=()=>randomBytes(24).toString('hex'),roomCode=()=>randomBytes(4).toString('hex').toUpperCase();
 function view(r,member){const players=[...r.players.values()].map(p=>({alias:p.alias,name:p.name,turn:p.turn,score:p.score,online:Date.now()-p.last<35000,pre:p.shareScores?p.research?.pre??null:null,post:p.shareScores?p.research?.post??null:null,total:p.shareScores?competitionScore(p.score,p.research?.post):null,shareAnswers:!!p.share,owner:p===r.owner}));players.sort((a,b)=>Number(b.turn===20&&b.total!==null)-Number(a.turn===20&&a.total!==null)||(b.total??-1)-(a.total??-1)||b.score-a.score||b.turn-a.turn||a.alias.localeCompare(b.alias));return {code:r.code,scenario:r.scenario,difficulty:r.difficulty,capacity:10,players,alias:member.alias,owner:member===r.owner,shareScores:!!member.shareScores,shareAnswers:!!member.share,allFinished:players.length>0&&players.every(p=>p.turn===20),analysis:member===r.owner?r.analysis??null:undefined};}
 return async(req,res,path,ip)=>{
 if(await competition.handler(req,res,path,ip))return true;
 if(!['/api/rooms','/api/research'].includes(path))return false;
 if(req.method!=='POST'){json(res,405,{error:'method'});return true;}
 if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host){json(res,403,{error:'origin'});return true;}}catch{json(res,403,{error:'origin'});return true;}}
 if(!allow('living:'+ip,240,60000)){json(res,429,{error:'rate_limit'});return true;}
 const b=await body(req);
 if(path==='/api/research'){
  const valid=a=>Array.isArray(a)&&a.length===10&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=2);
  const hasPost=b.post!==undefined&&b.post!==null;
  if(b.consent!==true||typeof b.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(b.id)||!valid(b.pre)||(hasPost&&!valid(b.post))||!scenarios.includes(b.scenario)||!levels.includes(b.difficulty)){json(res,400,{error:'invalid_research'});return true;}
  if(!allow('research:'+ip,30,3600000)){json(res,429,{error:'rate_limit'});return true;}
  if(await db.prepare('SELECT research_id FROM research_identity WHERE research_id=?').get(b.id)){json(res,409,{error:'use_named_research'});return true;}
  const score=(a,k)=>a.reduce((n,x,i)=>n+Number(x===k[i]),0),pre=JSON.stringify(b.pre),post=hasPost?JSON.stringify(b.post):null;
  if(hasPost){
   await db.prepare('INSERT INTO research(id,created_at,scenario,difficulty,pre,post,pre_answers,post_answers) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET post=excluded.post,post_answers=excluded.post_answers,scenario=excluded.scenario,difficulty=excluded.difficulty WHERE research.post IS NULL AND research.pre_answers=excluded.pre_answers').run(b.id,Date.now(),b.scenario,b.difficulty,score(b.pre,QUIZ_KEYS.pre),score(b.post,QUIZ_KEYS.post),pre,post);
  }else{
   await db.prepare('INSERT INTO research(id,created_at,scenario,difficulty,pre,post,pre_answers,post_answers) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(b.id,Date.now(),b.scenario,b.difficulty,score(b.pre,QUIZ_KEYS.pre),null,pre,null);
  }
  const row=await db.prepare('SELECT pre,post,pre_answers,post_answers FROM research WHERE id=?').get(b.id);
  if(!row||row.pre_answers!==pre||(hasPost&&row.post_answers!==post)){json(res,409,{error:'research_conflict'});return true;}
  json(res,200,{ok:true,pre:row.pre,post:row.post,complete:row.post!==null});return true;
 }
 clean();
 if(b.action==='create'||b.action==='join'){
  if(!allow('room-join:'+ip,30,60000)){json(res,429,{error:'rate_limit'});return true;}
  const profile=await competition.profile(b);if(!profile){json(res,401,{error:'profile_required'});return true;}
  let r;if(b.action==='create'){if(rooms.size>=100||!scenarios.includes(b.scenario)||!levels.includes(b.difficulty)){json(res,400,{error:'room_limit'});return true;}let c;do{c=roomCode();}while(rooms.has(c));r={code:c,scenario:b.scenario,difficulty:b.difficulty,last:Date.now(),players:new Map(),counter:0};rooms.set(c,r);}
  else{r=rooms.get(String(b.code||'').toUpperCase());if(!r){json(res,404,{error:'room_missing'});return true;}}
  if(r.players.size>=10){json(res,409,{error:'room_full'});return true;}
  if([...r.players.values()].some(p=>p.profileId===profile.id)){json(res,409,{error:'already_joined'});return true;}
  const t=token(),p={alias:'U-'+(++r.counter),name:profile.name,profileId:profile.id,turn:0,score:50,last:Date.now(),shareScores:b.shareScores===true,share:b.shareScores===true&&b.shareAnswers===true,research:null};r.players.set(t,p);if(!r.owner)r.owner=p;r.last=Date.now();r.analysis=null;json(res,200,{...view(r,p),token:t});return true;
 }
 const r=rooms.get(String(b.code||'').toUpperCase()),p=r?.players.get(b.token);if(!r||!p){json(res,404,{error:'room_missing'});return true;}
 if(b.action==='leave'){r.players.delete(b.token);if(!r.players.size)rooms.delete(r.code);else if(r.owner===p)r.owner=r.players.values().next().value;r.analysis=null;json(res,200,{ok:true});return true;}
 if(b.action==='privacy'){p.shareScores=b.shareScores===true;p.share=p.shareScores&&b.shareAnswers===true;r.analysis=null;p.last=r.last=Date.now();json(res,200,view(r,p));return true;}
 if(b.action==='analyze'){
  if(r.owner!==p){json(res,403,{error:'owner_only'});return true;}
  if(![...r.players.values()].every(x=>x.turn===20)){json(res,409,{error:'room_not_finished'});return true;}
  const candidates=roomAnalysisData([...r.players.values()]);
  if(!candidates.length){json(res,422,{error:'no_consented_results'});return true;}
  if(!aiStatus?.().configured||typeof ai!=='function'){json(res,503,{error:'ai_not_configured'});return true;}
  if(!allow('room-ai-global',6,3600000)){json(res,429,{error:'rate_limit'});return true;}
  const payload=candidates.map(({alias,name,...safe})=>safe),best=payload[0].total,winners=candidates.filter(x=>x.total===best).map(x=>({alias:x.alias,name:x.name,label:x.label}));
  const answer=await ai('Türkçe veya istenen oyun dilinde, eğitim amaçlı yarışmanın gönüllü paylaşım yapan ve oyunu bitiren katılımcılarını değerlendir. Yalnızca verilen P kodlarını, hesaplanmış şehir puanlarını, ön/son test puanlarını ve konu bazlı doğru/yanlış sonuçlarını, işaretlenen seçenekleri ve doğru seçenekleri kullan. Toplam puan %70 şehir + %30 son test yüzdesi. En yüksek toplam puan kazanan; eşitlik varsa ortak kazanan. Başka bir kazanan uydurma. Puan farkı nedensel öğrenme kanıtı değildir. Kısa şekilde her katılımcının güçlü ve geliştirilecek yönlerini, kazananı ve sınırlılıkları yaz. İsim, kimlik veya kişilik çıkarımı yapma. Verilmeyen katılımcıları değerlendirme.',JSON.stringify({language:['tr','en','az','es','de','fr','ar','ru'].includes(b.lang)?b.lang:'tr',players:payload}),1000);
  // Refuse to retain an analysis if a player withdrew consent or left during the request.
  const current=roomAnalysisData([...r.players.values()]);
  if(rooms.get(r.code)!==r||r.owner!==p||JSON.stringify(current)!==JSON.stringify(candidates)){json(res,409,{error:'room_changed'});return true;}
  r.analysis={answer,winners,labels:candidates.map(x=>({label:x.label,name:x.name,alias:x.alias})),at:Date.now()};
  json(res,200,view(r,p));return true;
 }
 if(b.action!=='sync'){json(res,400,{error:'invalid_action'});return true;}
 if(Number.isInteger(b.turn)&&b.turn>=p.turn&&b.turn<=20&&keys.every(k=>Number.isInteger(b.scores?.[k])&&b.scores[k]>=0&&b.scores[k]<=100)){
  const a=keys.map(k=>b.scores[k]),mean=a.reduce((x,y)=>x+y,0)/6,min=Math.min(...a),gap=Math.max(...a)-min;
  if(p.turn<20){p.turn=b.turn;p.score=Math.round(Math.max(0,Math.min(100,.65*mean+.35*min-.15*gap)));}
 }
 if(typeof b.researchId==='string'&&!p.research?.post){const row=await competition.researchFor(b.researchId,p.profileId);if(row&&p.research?.post==null&&(!p.research||p.research.id===row.id)&&(row.post==null||(p.turn===20&&row.scenario===r.scenario&&row.difficulty===r.difficulty))){if(JSON.stringify(p.research)!==JSON.stringify(row)){p.research=row;r.analysis=null;}}}
 p.last=r.last=Date.now();json(res,200,view(r,p));return true;
 };
}
