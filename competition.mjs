import {randomBytes,createHash} from 'node:crypto';
import {canonicalize,publicQuiz,QUIZ_KEYS,topicResults,quizForm} from './quiz-bank.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const hash=s=>createHash('sha256').update(s).digest('hex');
export function normalizePlayerName(name){return name.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase().replace(/i\u0307/g,'i').replace(/\u0131/g,'i');}
const valid=a=>Array.isArray(a)&&a.length===10&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=2);
const score=(a,k)=>a.reduce((n,x,i)=>n+Number(x===k[i]),0);
const scenarios=['balanced','dry','growth'],levels=['easy','normal','hard'];
export async function makeCompetition(db,allow,body,json){
 await db.exec('CREATE TABLE IF NOT EXISTS player_profiles(id TEXT PRIMARY KEY,name TEXT NOT NULL,token_hash TEXT UNIQUE NOT NULL,created_at BIGINT NOT NULL); CREATE TABLE IF NOT EXISTS research_identity(research_id TEXT PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES player_profiles(id),pre_raw TEXT NOT NULL,post_raw TEXT);');
 await db.exec("ALTER TABLE research_identity ADD COLUMN IF NOT EXISTS study_group TEXT NOT NULL DEFAULT 'unassigned', ADD COLUMN IF NOT EXISTS min_minutes INTEGER NOT NULL DEFAULT 0; CREATE TABLE IF NOT EXISTS study_assignments(profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),study_group TEXT NOT NULL,min_minutes INTEGER NOT NULL)");
 async function assignment(id){return await db.prepare('SELECT study_group,min_minutes FROM study_assignments WHERE profile_id=?').get(id)||{study_group:'unassigned',min_minutes:0};}
 // Reserve all historical names without modifying any existing profile or research result.
 await db.exec('CREATE TABLE IF NOT EXISTS player_name_claims(name_key TEXT PRIMARY KEY)');
 await db.exec('ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS disabled BOOLEAN NOT NULL DEFAULT false; ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS name_key TEXT; ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS recovery_hash TEXT; ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS recovery_expires BIGINT; CREATE UNIQUE INDEX IF NOT EXISTS profile_recovery_hash ON player_profiles(recovery_hash) WHERE recovery_hash IS NOT NULL; CREATE INDEX IF NOT EXISTS profile_name_key ON player_profiles(name_key) WHERE disabled=false');
 const existing=await db.prepare('SELECT id,name,name_key FROM player_profiles WHERE disabled=false').all();
 for(const name of new Set(existing.map(p=>normalizePlayerName(p.name))))await db.prepare('INSERT INTO player_name_claims(name_key) VALUES(?) ON CONFLICT DO NOTHING').run(name);for(const p of existing){const key=normalizePlayerName(p.name);if(p.name_key!==key)await db.prepare('UPDATE player_profiles SET name_key=? WHERE id=? AND disabled=false').run(key,p.id);}
 async function profile(b){if(typeof b?.profileToken!=='string'||!/^[a-f0-9]{64}$/.test(b.profileToken))return null;return (await db.prepare('SELECT id,name FROM player_profiles WHERE token_hash=? AND disabled=false').get(hash(b.profileToken)))||null;}
 async function researchFor(id,profileId){if(!uuid(id))return null;return (await db.prepare('SELECT r.id,r.created_at,r.pre,r.post,r.pre_answers,r.post_answers,r.scenario,r.difficulty,i.pre_raw,i.post_raw,i.study_group,i.min_minutes FROM research r JOIN research_identity i ON i.research_id=r.id WHERE r.id=? AND i.profile_id=?').get(id,profileId))||null;}
 async function handler(req,res,path,ip){
  if(!['/api/profile','/api/quiz','/api/research-v20'].includes(path))return false;
  if(req.method!=='POST'){json(res,405,{error:'method'});return true;}
  if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host){json(res,403,{error:'origin'});return true;}}catch{json(res,403,{error:'origin'});return true;}}
  if(!allow('competition:'+ip,300,60000)){json(res,429,{error:'rate_limit'});return true;}
  const b=await body(req);
  if(path==='/api/profile'){
   if(b.action==='recovery-create'){const p=await profile(b);if(!p){json(res,401,{error:'profile_required'});return true;}if(!allow('recovery-create:'+p.id,5,3600000)){json(res,429,{error:'rate_limit'});return true;}const code=randomBytes(20).toString('hex');const updated=await db.prepare('UPDATE player_profiles SET recovery_hash=?,recovery_expires=NULL WHERE id=? AND token_hash=? AND disabled=false RETURNING id').get(hash(code),p.id,hash(b.profileToken));if(!updated){json(res,401,{error:'profile_required'});return true;}json(res,200,{code});return true;}
   if(b.action==='recover'){if(!allow('profile-recover:'+ip,20,900000)){json(res,429,{error:'rate_limit'});return true;}const code=typeof b.code==='string'?b.code.trim().toLowerCase():'';if(!/^[a-f0-9]{40}$/.test(code)){json(res,400,{error:'invalid_recovery'});return true;}const token=randomBytes(32).toString('hex'),next=randomBytes(20).toString('hex');const p=await db.prepare('UPDATE player_profiles SET token_hash=?,recovery_hash=?,recovery_expires=NULL WHERE recovery_hash=? AND disabled=false AND (recovery_expires IS NULL OR recovery_expires>=?) RETURNING id,name').get(hash(token),hash(next),hash(code),Date.now());if(!p){json(res,401,{error:'invalid_recovery'});return true;}json(res,200,{...p,token,recoveryCode:next});return true;}
   if(b.action==='get'){const p=await profile(b);const a=p?await assignment(p.id):null;json(res,p?200:401,p?{id:p.id,name:p.name,studyGroup:a.study_group,minMinutes:a.min_minutes}:{error:'profile_required'});return true;}
   if(!allow('profile-create:'+ip,25,3600000)){json(res,429,{error:'rate_limit'});return true;}
   const name=typeof b.name==='string'?b.name.normalize('NFKC').trim().replace(/\s+/gu,' '):'';
   if(b.action!=='register'||b.consent!==true||name.length<2||name.length>24||!(/^[\p{L}\p{M}\p{N} _.-]+$/u.test(name))||/\d{6,}/.test(name)){json(res,400,{error:'invalid_name'});return true;}
   const token=randomBytes(32).toString('hex'),id=randomBytes(16).toString('hex');
   const claim=await db.prepare('WITH reserved AS (INSERT INTO player_name_claims(name_key) VALUES(?) ON CONFLICT DO NOTHING RETURNING name_key) INSERT INTO player_profiles(id,name,token_hash,created_at,name_key) SELECT ?,?,?,?,name_key FROM reserved').run(normalizePlayerName(name),id,name,hash(token),Date.now());
   if(!claim.changes){json(res,409,{error:'name_taken'});return true;}json(res,201,{id,name,token});return true;
  }
  const p=await profile(b);if(!p){json(res,401,{error:'profile_required'});return true;}
  if(!uuid(b.id)){json(res,400,{error:'invalid_id'});return true;}
  if(path==='/api/quiz'){if(!['pre','post'].includes(b.phase)){json(res,400,{error:'invalid_phase'});return true;}if(b.phase==='post'&&!await researchFor(b.id,p.id)){json(res,404,{error:'research_missing'});return true;}json(res,200,{questions:publicQuiz(b.id,b.phase)});return true;}
  if(b.consent!==true||!scenarios.includes(b.scenario)||!levels.includes(b.difficulty)||!valid(b.answers)||!['pre','post'].includes(b.phase)){json(res,400,{error:'invalid_research'});return true;}
  if(!allow('v20-research:'+ip,180,3600000)){json(res,429,{error:'rate_limit'});return true;}
  const a=canonicalize(b.id,b.phase,b.answers),raw=JSON.stringify(b.answers),canon=JSON.stringify(a),points=score(a,QUIZ_KEYS[b.phase]);
  if(b.phase==='pre'){
   const a=await assignment(p.id);if(a.study_group==='comparison'&&b.comparison!==true){json(res,409,{error:'comparison_assigned'});return true;}
   // One statement links the new record to its authenticated display-name profile.
   await db.prepare('WITH added AS (INSERT INTO research(id,created_at,scenario,difficulty,pre,post,pre_answers,post_answers) VALUES(?,?,?,?,?,NULL,?,NULL) ON CONFLICT(id) DO NOTHING RETURNING id) INSERT INTO research_identity(research_id,profile_id,pre_raw,study_group,min_minutes) SELECT id,?,?,?,? FROM added').run(b.id,Date.now(),b.scenario,b.difficulty,points,canon,p.id,raw,a.study_group,a.min_minutes);
  }else{
   const prior=await researchFor(b.id,p.id);if(prior?.study_group==='comparison'&&(b.noGame!==true||Date.now()-prior.created_at<prior.min_minutes*60000)){json(res,409,{error:'comparison_wait_or_confirm'});return true;}
   // Only the owning profile can complete its existing attempt; retries never replace answers.
   await db.prepare('WITH updated AS (UPDATE research r SET post=?,post_answers=?,scenario=?,difficulty=? FROM research_identity i WHERE r.id=? AND i.research_id=r.id AND i.profile_id=? AND r.post IS NULL RETURNING r.id) UPDATE research_identity i SET post_raw=? FROM updated u WHERE i.research_id=u.id').run(points,canon,b.scenario,b.difficulty,b.id,p.id,raw);
  }
  const result=await researchFor(b.id,p.id);const meta=await db.prepare('SELECT pre_raw,post_raw FROM research_identity WHERE research_id=? AND profile_id=?').get(b.id,p.id);
  if(!result||!meta||(b.phase==='pre'?meta.pre_raw:meta.post_raw)!==raw){json(res,409,{error:'research_conflict'});return true;}
  json(res,200,{ok:true,pre:result.pre,post:result.post,complete:result.post!=null,studyGroup:result.study_group,minMinutes:result.min_minutes,createdAt:result.created_at});return true;
 }
 return {handler,profile,researchFor};
}
export function competitionScore(map,post){return post==null?null:Math.round((.7*map+.3*post*10)*10)/10;}
function selectedTopics(r){
 const topics=topicResults(JSON.parse(r.pre_answers),JSON.parse(r.post_answers));
 for(const phase of ['pre','post']){
  const raw=JSON.parse(r[phase+'_raw']||'null');if(!valid(raw))continue;
  quizForm(r.id,phase).forEach((item,i)=>{
   const chosen=item.options[raw[i]]?.split('|')[0],expected=item.options[item.correct]?.split('|')[0];
   if(chosen&&expected)topics[item.topic][phase+'Answer']={chosen,expected};
  });
 }
 return topics;
}
export function roomAnalysisData(players){
 return players.filter(p=>p.share&&p.turn===20&&p.research?.post!=null).sort((a,b)=>competitionScore(b.score,b.research.post)-competitionScore(a.score,a.research.post)||b.score-a.score||a.alias.localeCompare(b.alias)).map((p,i)=>({label:'P'+(i+1),map:p.score,pre:p.research.pre,post:p.research.post,total:competitionScore(p.score,p.research.post),topics:selectedTopics(p.research),alias:p.alias,name:p.name}));
}
