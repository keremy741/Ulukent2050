import {randomBytes} from 'node:crypto';
import {makeCompetition,competitionScore,roomAnalysisData} from './competition.mjs';
import {makeCosmetics,publicStyle} from './cosmetics.mjs';
import {makeRanks,RANK_MIN} from './ranks.mjs';
import {makeRoomChat,DAY} from './room-chat.mjs';
import {makeModeration} from './moderation.mjs';
import {makeTeamVoice,roomCapacity,voiceAllowed} from './team-voice.mjs';
import {roundLimit,shortSchedule,shortCity,shortDecision} from './short-tournament.mjs';
import {spectatorView,privateStats} from './spectator.mjs';
import {sharedMode,initShared,applySharedRound,eliminateTeam,tacticalPreview} from './shared-city.mjs';
import {initLeague,advanceLeague} from './champions-league.mjs';
import {classroomPayload,CLASSROOM_PROMPT,parseClassroomAnalysis} from './classroom-ai.mjs';
import {makeRoomStore,roomTokenKey,sharedSchedule,teamResults,teamPodiums,teamHighlights} from './room-store.mjs';
const TEAM_COLORS=['#66c6ff','#72d89a','#ffd477','#c69cff','#ffad73','#ff9696'];
const TEAM_ICONS=['💧','🌳','⚡','🏙️','🌾','🌍'];

function validateTeamNames(raw,count=6){
 if(raw===undefined)return Array.from({length:count},(_,i)=>'Takım '+(i+1));
 if(!Array.isArray(raw)||raw.length!==count||raw.some(n=>typeof n!=='string'))return null;
 const names=raw.map((n,i)=>n.normalize('NFKC').trim().replace(/\s+/gu,' ')||'Takım '+(i+1));
 if(names.some(n=>n.length>32||/[\p{Cc}\p{Cf}]/u.test(n))||new Set(names.map(n=>n.toLocaleLowerCase('tr-TR'))).size!==count)return null;
 return names;
}
export const QUIZ_KEYS={pre:[1,2,0,1,2,0,2,1,0,1],post:[2,0,1,2,1,0,1,2,1,0]};
export async function makeLiving(db,allow,body,json,ai,aiStatus){
 await db.exec("CREATE TABLE IF NOT EXISTS research(id TEXT PRIMARY KEY,created_at INTEGER NOT NULL,scenario TEXT NOT NULL,difficulty TEXT NOT NULL,pre INTEGER NOT NULL,post INTEGER,pre_answers TEXT NOT NULL,post_answers TEXT)");
 if(db.mode==='postgres')await db.exec('ALTER TABLE research ALTER COLUMN post DROP NOT NULL, ALTER COLUMN post_answers DROP NOT NULL');
 const competition=await makeCompetition(db,allow,body,json);
 const ranks=await makeRanks(db,competition,allow,body,json);
 const cosmetics=await makeCosmetics(db,competition,allow,body,json);
 const rooms=new Map(),keys=['water','power','farm','nature','access','housing'],scenarios=['balanced','dry','growth'],levels=['easy','normal','hard'];
 const store=await makeRoomStore(db);const chat=await makeRoomChat(db);const moderation=await makeModeration(db);const voice=makeTeamVoice();setInterval(()=>voice.prune(),3000).unref();let hostedCode=null;for(const r of await store.restore()){rooms.set(r.code,r);if(r.hosted&&(!hostedCode||(['waiting','playing'].includes(r.phase)&&!['waiting','playing'].includes(rooms.get(hostedCode)?.phase))))hostedCode=r.code;for(const p of r.players.values())if(p.research?.id){try{p.research=await competition.researchFor(p.research.id,p.profileId);}catch{p.research=null;}}}
 const clean=()=>{const now=Date.now();for(const [code,r] of rooms){if((r.phase==='finished'?now-(r.finishedAt||r.last)>=DAY:now-r.last>7200000)&&!r.classroomAnalyzing&&!r.settlement){if(['waiting','playing'].includes(r.phase)){r.phase='abandoned';void store.save(r).catch(()=>{});}rooms.delete(code);}}};
 const reply=async(res,r,p,extra={})=>{await ranks.refresh(r.players.values());await store.save(r);json(res,200,{...view(r,p),...extra});};
 async function pruneHistory(){clean();await store.prune();const cutoff=Date.now()-DAY;await db.prepare('DELETE FROM rank_match_rewards WHERE created_at<?').run(cutoff);await db.prepare('DELETE FROM cosmetic_rewards WHERE created_at<?').run(cutoff);await chat.prune();await db.prepare('DELETE FROM daily_mission_rewards WHERE day<?').run(Math.floor(Date.now()/DAY)-1);}
 await pruneHistory();setInterval(()=>{void pruneHistory().catch(e=>console.warn('History cleanup retry',e?.code||'db_error'));},60000).unref();
 const token=()=>randomBytes(24).toString('hex'),roomCode=()=>randomBytes(4).toString('hex').toUpperCase();
 function view(r,member){const players=[...r.players.values()].map(p=>({alias:p.alias,name:p.name,turn:p.turn,score:p.score,online:!p.left&&!p.forfeited&&Date.now()-p.last<35000,pre:p.shareScores?p.research?.pre??null:null,post:p.shareScores?p.research?.post??null:null,total:p.shareScores?competitionScore(p.score,p.research?.post):null,shareAnswers:!!p.share,owner:p===r.owner,ready:p.ready===true,submitted:!!p.pending,forfeited:!!p.forfeited,cityRank:p.cityRank??null,bonus:p.bonus||0,style:publicStyle(p.style),team:p.team??null,eliminated:!!p.eliminated,teamName:p.team?r.teamNames?.[p.team-1]??null:null,captain:!!p.team&&r.captains?.[p.team]===p.alias,teamColor:p.team?r.teamColors?.[p.team-1]??TEAM_COLORS[p.team-1]:null,teamIcon:p.team?r.teamIcons?.[p.team-1]??TEAM_ICONS[p.team-1]:null,teamBonus:p.teamBonus||0,extraBonus:p.extraBonus||0,rp:p.rp||0}));players.sort((a,b)=>Number(b.turn===20&&b.total!==null)-Number(a.turn===20&&a.total!==null)||(b.total??-1)-(a.total??-1)||b.score-a.score||b.turn-a.turn||a.alias.localeCompare(b.alias));return {code:r.code,scenario:r.scenario,difficulty:r.difficulty,capacity:roomCapacity(r),voiceEnabled:!!r.hosted&&!!r.teamMode&&!!r.voiceEnabled,voiceAvailable:voiceAllowed(r,member),mode:r.mode||'classic',league:r.league||null,roundLimit:roundLimit(r),autoAdvance:!!r.hosted&&!!r.autoAdvance,spectatorsEnabled:!!r.spectatorsEnabled,personalStats:privateStats(r,member),serverRank:!!r.serverRank,tacticsVersion:r.tacticsVersion,secretMission:member.secretGoal?{key:member.secretGoal,target:70,completed:r.phase==='finished'?((member.shortCity?.values?.[keys.indexOf(member.secretGoal)]??0)>=70&&!member.forfeited):null}:null,tactics:r.tacticsVersion===138&&member.alias&&r.phase==='playing'?tacticalPreview(sharedMode(r)?r.sharedCities?.[member.team]||shortCity(r,member):shortCity(r,member),r.scenario,r.schedule?.[r.round+1],r.round+1):null,shortCity:(r.serverRank||roundLimit(r)!==20)&&member.alias?shortCity(r,member):null,sharedCities:r.sharedCities||null,eliminatedTeams:r.eliminatedTeams||[],chatClosed:r.chatClosed||{},chatLatest:chat.latest(r,member),mutedUntil:member.mutedUntil||0,siteAnnouncement:moderation.settings.announcement||null,hosted:!!r.hosted,ranked:!!r.ranked,players,teamMode:!!r.teamMode,teamNames:r.teamNames||null,teamCount:r.teamCount||6,teamColors:r.teamColors||TEAM_COLORS,teamIcons:r.teamIcons||TEAM_ICONS,paused:!!r.paused,pausedRemaining:r.pausedRemaining??null,announcement:r.announcement||null,tournament:r.tournament||null,finishedAt:r.finishedAt??null,teamVotes:member.team?Object.fromEntries(keys.map(k=>[k,[...r.players.values()].filter(p=>!p.forfeited&&p.team===member.team&&p.teamVote?.round===r.round&&p.teamVote.key===k).length])):null,myTeamVote:member.teamVote?.round===r.round?member.teamVote.key:null,teams:teamResults(r),teamPodiums:teamPodiums(r),teamHighlights:teamHighlights(r),rematchCode:r.rematchCode||null,schedule:r.schedule||{},seconds:r.seconds||0,deadline:r.roundDeadline||null,serverNow:Date.now(),phase:r.phase,startedAt:r.startedAt||null,round:r.round||0,submitted:!!member.pending,forfeited:!!member.forfeited,reward:member.rewarded?member.award||100:0,rewardPending:!!member.award&&!member.rewarded,alias:member.alias,owner:member===r.owner,shareScores:!!member.shareScores,shareAnswers:!!member.share,decisionConsent:!!member.decisionConsent,allFinished:r.phase==='finished',classroomAnalysis:r.hosted&&r.classroomAnalysis?{summary:r.classroomAnalysis.summary,at:r.classroomAnalysis.at,feedback:r.classroomAnalysis.players.find(x=>x.id===member.alias)?.feedback??null}:null,classroomAnalyzing:!!r.classroomAnalyzing,analysis:member===r.owner?r.analysis??null:undefined};}
 function advance(r,adminNext=false){
  if(r.phase!=='playing'||r.paused||(r.hosted&&!adminNext&&!r.autoAdvance))return;
  const active=[...r.players.values()].filter(p=>!p.forfeited&&!p.eliminated);
  if(!active.length){r.phase='abandoned';return;}
  if(!active.every(p=>p.pending?.turn===r.round+1))return;
  applySharedRound(r,active);
  for(const p of active){if((r.serverRank||roundLimit(r)!==20)&&p.pending.shortCity)p.shortCity=p.pending.shortCity;p.turn=p.pending.turn;p.score=p.pending.score;(p.history||=[]).push({turn:p.turn,score:p.score,values:p.pending.values,...(p.decisionConsent&&p.pending.decision?{decision:p.pending.decision}:{} )});p.pending=null;}
  r.round++;eliminateTeam(r);advanceLeague(r);r.roundDeadline=r.seconds&&r.round<roundLimit(r)?(!r.hosted&&r.mode==='quick5'?Math.min(Date.now()+60000,r.startedAt+300000):Date.now()+r.seconds*1000):null;
  if(r.round===roundLimit(r)){
   r.phase='finished';r.finishedAt=Date.now();
   const finishers=active.sort((a,b)=>b.score-a.score||a.alias.localeCompare(b.alias));
   for(let i=0;i<finishers.length;i++){const p=finishers[i];p.cityRank=finishers.findIndex(x=>x.score===p.score)+1;p.bonus=!sharedMode(r)&&finishers.length>=2?({1:150,2:100,3:50}[p.cityRank]||0):0;p.award=(!r.hosted&&r.mode==='quick5'||r.ranked&&!r.serverRank&&!r.hosted)?0:100+p.bonus;const daily=['farm','water','nature','power','access','housing'][Math.floor(Date.now()/DAY)%6];if(roundLimit(r)===20&&p.history?.at(-1)?.values?.[keys.indexOf(daily)]>=65)p.dailyEligible=!r.ranked||!!r.serverRank;}
   if(r.teamMode&&r.teamBonusEnabled){const teams=teamResults(r);if(teams.length>=2)for(const p of finishers){if(teams.some(t=>t.team===p.team&&!t.eliminated&&t.score===teams[0].score)){p.teamBonus=100;p.award+=100;}}if(!sharedMode(r)){const highlights=teamHighlights(r);for(const p of finishers){let extra=0;if(highlights.mvp.some(x=>x.alias===p.alias))extra+=100;if(highlights.comeback.some(x=>x.team===p.team))extra+=50;if(teamPodiums(r).some(t=>t.team===p.team&&t.players.some(x=>x.alias===p.alias&&x.place===1)))extra+=50;p.extraBonus=extra;p.award+=extra;}}}
  }
 }
 function expire(r){if(r.phase!=='playing'||r.hosted)return;if(r.mode==='quick5'&&r.roundDeadline&&Date.now()>=r.roundDeadline){for(const p of r.players.values())if(!p.forfeited&&!p.eliminated&&!p.pending){p.forfeited=true;p.pending=null;}advance(r);if(r.phase!=='playing')return;}for(const p of r.players.values())if(!p.forfeited&&!p.eliminated&&Date.now()-p.last>=120000){p.forfeited=true;p.pending=null;}if(r.owner?.forfeited){r.owner=[...r.players.values()].find(p=>!p.forfeited)||r.owner;}advance(r);}
 async function settle(r){if(r.phase!=='finished'||Date.now()-(r.finishedAt||r.last)>=DAY)return;if(r.settlement)return r.settlement;
  r.settlement=(async()=>{if(r.ranked&&r.serverRank&&!r.hosted){await store.save(r);const finishers=[...r.players.values()].filter(p=>p.turn===20&&!p.forfeited);if(finishers.length>=2){for(const p of finishers){if(p.rankSettled)continue;try{await ranks.award(p.profileId,r.roundId,p.score,p.cityRank,finishers.length);p.rankSettled=true;}catch(e){console.warn('RP settlement retry required',e?.code||'db_error');}}}}for(const p of r.players.values()){if(!p.award)continue;try{if(!p.rewarded){await cosmetics.reward(p.profileId,r.roundId,p.award);p.rewarded=true;}if(p.dailyEligible&&!p.dailySettled){await cosmetics.daily(p.profileId,Math.floor(r.finishedAt/DAY));p.dailySettled=true;}}catch(e){console.warn('Room reward retry required',e?.code||'db_error');}}})();
  try{await r.settlement;}finally{r.settlement=null;}
 }
 const handler=async(req,res,path,ip)=>{
 if(await competition.handler(req,res,path,ip))return true;
 if(await cosmetics.handler(req,res,path,ip))return true;
 if(await ranks.handler(req,res,path,ip))return true;
 if(path==='/api/spectate'){if(req.method!=='GET'){json(res,405,{error:'method'});return true;}if(!allow('spectate:'+ip,1800,60000)){json(res,429,{error:'rate_limit'});return true;}const code=new URL(req.url,'http://localhost').searchParams.get('code')||'';const data=spectatorView(rooms.get(code.toUpperCase()));res.setHeader('Cache-Control','no-store');json(res,data?200:404,data||{error:'spectator_unavailable'});return true;}
 if(!['/api/rooms','/api/research','/api/team-voice'].includes(path))return false;
 if(req.method!=='POST'){json(res,405,{error:'method'});return true;}
 if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host){json(res,403,{error:'origin'});return true;}}catch{json(res,403,{error:'origin'});return true;}}
 if(!allow((path==='/api/team-voice'?'team-voice-ip:':'living:')+ip,5000,60000)){json(res,429,{error:'rate_limit'});return true;}
 const b=await body(req);
 if(path==='/api/team-voice'){
  const r=rooms.get(String(b.code||'').toUpperCase()),p=r?.players.get(roomTokenKey(b.token));if(!voiceAllowed(r,p)){json(res,403,{error:'voice_unavailable'});return true;}
  if(!allow('voice:'+p.profileId,100,60000)){json(res,429,{error:'rate_limit'});return true;}
  if(b.action==='send'&&!allow('voice-send:'+p.profileId,18,60000)){json(res,429,{error:'voice_busy'});return true;}
  const result=b.action==='send'?voice.send(r,p,b):b.action==='listen'?voice.listen(r,p,b.after):{status:400,error:'invalid_action'};const {status=200,...data}=result;json(res,status,data);return true;
 }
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
 if(b.action==='create'||b.action==='join'||b.action==='match'){
  if(moderation.settings.maintenance===true&&b.action!=='join'){json(res,503,{error:'maintenance'});return true;}
  if(!allow('room-join:'+ip,300,60000)){json(res,429,{error:'rate_limit'});return true;}
  const profile=await competition.profile(b);if(!profile){json(res,401,{error:'profile_required'});return true;}
  if(b.action==='match'){const {rp}=await ranks.get(profile.id),tier=n=>RANK_MIN.filter(x=>n>=x).length;const room=[...rooms.values()].find(r=>r.matchmaking&&r.serverRank&&r.phase==='waiting'&&r.scenario===b.scenario&&r.difficulty===b.difficulty&&r.players.size<(r.mode==='duel'?2:10)&&(r.mode||'classic')===(b.mode||'classic')&&r.players.size>0&&[...r.players.values()].every(p=>p.profileId!==profile.id&&tier(p.rp||0)===tier(rp)));if(room){b.action='join';b.code=room.code;}else{b.action='create';b.matchmaking=true;}}
  let r;if(b.action==='create'){if(rooms.size>=100||!scenarios.includes(b.scenario)||!levels.includes(b.difficulty)){json(res,400,{error:'room_limit'});return true;}let c;do{c=roomCode();}while(rooms.has(c));r={code:c,scenario:b.scenario,difficulty:b.difficulty,last:Date.now(),players:new Map(),counter:0,phase:'waiting',round:0,roundId:token(),tacticsVersion:138,ranked:!['coop','quick5'].includes(b.mode),serverRank:!['coop','quick5'].includes(b.mode),mode:['classic','duel','survival','coop','quick5'].includes(b.mode)?b.mode:'classic',seconds:b.mode==='quick5'?60:undefined,teamMode:b.mode==='coop',teamCount:b.mode==='coop'?1:undefined,teamNames:b.mode==='coop'?['Ortak Ulukent']:undefined,matchmaking:b.matchmaking===true,schedule:b.mode==='quick5'?shortSchedule():b.mode==='survival'?Object.fromEntries([3,5,7,9,11,13,15,17,19].map((t,i)=>[t,['flood','power','slope','leak','drought','heat','traffic','pollution','recession'][i]])):sharedSchedule()};rooms.set(c,r);}
  else{r=rooms.get(String(b.code||'').toUpperCase());if(!r){json(res,404,{error:'room_missing'});return true;}}
  if(r.phase!=='waiting'){json(res,409,{error:'room_started'});return true;}
  if(r.bannedProfiles?.includes(profile.id)){json(res,403,{error:'room_banned'});return true;}
  if(r.players.size>=roomCapacity(r)){json(res,409,{error:'room_full'});return true;}
  if([...r.players.values()].some(p=>p.profileId===profile.id)){json(res,409,{error:'already_joined'});return true;}
  const style=publicStyle(await cosmetics.wallet(profile.id));const {rp}=await ranks.get(profile.id);
  if(r.phase!=='waiting'||r.bannedProfiles?.includes(profile.id)||r.players.size>=roomCapacity(r)||[...r.players.values()].some(p=>p.profileId===profile.id)){json(res,409,{error:'room_changed'});return true;}
  const t=token(),p={alias:'U-'+(++r.counter),name:profile.name,profileId:profile.id,turn:0,score:50,last:Date.now(),shareScores:b.shareScores===true,share:b.shareScores===true&&b.shareAnswers===true,research:null,ready:false,style,rp,decisionConsent:b.decisionConsent===true,rewarded:false};if(r.teamMode){const counts=Array.from({length:r.teamCount||6},(_,i)=>[i+1,[...r.players.values()].filter(x=>x.team===i+1).length]);p.team=counts.sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0][0];}r.players.set(roomTokenKey(t),p);if(!r.hosted&&!r.owner)r.owner=p;r.last=Date.now();r.analysis=null;await reply(res,r,p,{token:t});return true;
 }
 const r=rooms.get(String(b.code||'').toUpperCase()),p=r?.players.get(roomTokenKey(b.token));if(!r||!p||p.left){json(res,404,{error:'room_missing'});return true;}
 if(b.action==='leave'){if(['playing','finished'].includes(r.phase)){if(r.phase==='finished'){await settle(r);if(p.award&&!p.rewarded){json(res,503,{error:'reward_pending'});return true;}}else{p.forfeited=true;p.pending=null;}p.left=true;p.last=0;r.last=Date.now();if(!r.hosted&&r.owner===p)r.owner=[...r.players.values()].find(x=>!x.forfeited&&!x.left)||r.owner;advance(r);await store.save(r);await settle(r);await store.save(r);json(res,200,{ok:true});return true;}if(r.phase==='finished'){await settle(r);if(p.award&&!p.rewarded){json(res,503,{error:'reward_pending'});return true;}}r.players.delete(roomTokenKey(b.token));if(!r.players.size){if(r.phase!=='finished')r.phase='abandoned';await store.save(r);rooms.delete(r.code);}else{if(!r.hosted&&r.owner===p)r.owner=[...r.players.values()].find(x=>!x.forfeited)||r.players.values().next().value;advance(r);await settle(r);}r.analysis=null;await store.save(r);json(res,200,{ok:true});return true;}
 if(r.phase==='abandoned'){await store.save(r);json(res,409,{error:'room_forfeited'});return true;}
 if(r.hosted||Date.now()-p.last<120000||r.phase!=='playing')p.last=r.last=Date.now();expire(r);if(p.forfeited){await store.save(r);json(res,409,{error:'room_forfeited'});return true;}
 if(b.action==='ready'){
  if(r.phase!=='waiting'){json(res,409,{error:'room_started'});return true;}
  p.ready=b.ready===true;p.last=r.last=Date.now();await reply(res,r,p);return true;
 }
 if(b.action==='start'){
  if(r.hosted||p!==r.owner){json(res,403,{error:'owner_only'});return true;}
  if(r.phase!=='waiting'){json(res,409,{error:'room_started'});return true;}
  const members=[...r.players.values()];
  if(members.length<2||members.some(x=>!x.ready||Date.now()-x.last>=35000)){json(res,409,{error:'players_not_ready'});return true;}
  r.phase='playing';initShared(r);initLeague(r);if(r.tacticsVersion===138&&!sharedMode(r)){for(const p of r.players.values())p.secretGoal=keys[randomBytes(1)[0]%keys.length];}r.startedAt=Date.now();r.last=r.startedAt;r.roundDeadline=r.seconds?r.startedAt+r.seconds*1000:null;await reply(res,r,p);return true;
 }
 if(b.action==='quick5-decision'){if(b.round!==r.round||!shortDecision(r,p,b.key)){json(res,409,{error:'invalid_vote'});return true;}p.last=r.last=Date.now();advance(r);await store.save(r);await settle(r);await reply(res,r,p);return true;}
 if(b.action==='team-vote'){
  if(!r.teamMode||!p.team||p.eliminated||r.phase!=='playing'||r.paused||b.round!==r.round||!keys.includes(b.key)){json(res,409,{error:'invalid_vote'});return true;}
  if(!allow('team-vote:'+p.profileId,15,10000)){json(res,429,{error:'rate_limit'});return true;}p.teamVote={round:r.round,key:b.key};if(sharedMode(r)){p.pending={turn:r.round+1};advance(r);if(r.hosted&&r.autoAdvance)await store.save(r);await settle(r);}await reply(res,r,p);return true;
 }
 if(b.action==='chat-list'||b.action==='chat-send'){
  if(!['waiting','playing','finished'].includes(r.phase)||!['public','team'].includes(b.channel)||(b.channel==='team'&&!p.team)){json(res,403,{error:'chat_unavailable'});return true;}
  if(!allow('chat-read:'+p.profileId,120,60000)){json(res,429,{error:'rate_limit'});return true;}
  if(b.action==='chat-send'){
   if((p.mutedUntil||0)>Date.now()){json(res,403,{error:'muted'});return true;}if(r.chatClosed?.[b.channel]){json(res,403,{error:'chat_closed'});return true;}
   if(!allow('chat-send:'+p.profileId,8,10000)){json(res,429,{error:'rate_limit'});return true;}
   if(!await chat.send(r,p,b.channel,b.message)){json(res,400,{error:'invalid_message'});return true;}
  }
  json(res,200,{messages:await chat.list(r,p,b.channel)});return true;
 }
 if(b.action==='style'){
  p.style=publicStyle(await cosmetics.wallet(p.profileId));p.last=r.last=Date.now();await reply(res,r,p);return true;
 }
 if(b.action==='privacy'){if(b.decisionConsent===false){p.decisionConsent=false;if(p.pending)delete p.pending.decision;for(const x of p.history||[])delete x.decision;}p.shareScores=b.shareScores===true;p.share=p.shareScores&&b.shareAnswers===true;r.analysis=null;p.last=r.last=Date.now();await reply(res,r,p);return true;}
 if(b.action==='analyze'){
  if(r.hosted||r.owner!==p){json(res,403,{error:'owner_only'});return true;}
  if(r.phase!=='finished'){json(res,409,{error:'room_not_finished'});return true;}
  const candidates=roomAnalysisData([...r.players.values()]);
  if(!candidates.length){json(res,422,{error:'no_consented_results'});return true;}
  if(!aiStatus?.().configured||typeof ai!=='function'){json(res,503,{error:'ai_not_configured'});return true;}
  if(!allow('room-ai-global',6,3600000)){json(res,429,{error:'rate_limit'});return true;}
  const payload=candidates.map(({alias,name,...safe})=>safe),best=payload[0].total,winners=candidates.filter(x=>x.total===best).map(x=>({alias:x.alias,name:x.name,label:x.label}));
  const answer=await ai('Türkçe veya istenen oyun dilinde, eğitim amaçlı yarışmanın gönüllü paylaşım yapan ve oyunu bitiren katılımcılarını değerlendir. Yalnızca verilen P kodlarını, hesaplanmış şehir puanlarını, ön/son test puanlarını ve konu bazlı doğru/yanlış sonuçlarını, işaretlenen seçenekleri ve doğru seçenekleri kullan. Toplam puan %70 şehir + %30 son test yüzdesi. En yüksek toplam puan kazanan; eşitlik varsa ortak kazanan. Başka bir kazanan uydurma. Puan farkı nedensel öğrenme kanıtı değildir. Kısa şekilde her katılımcının güçlü ve geliştirilecek yönlerini, kazananı ve sınırlılıkları yaz. İsim, kimlik veya kişilik çıkarımı yapma. Verilmeyen katılımcıları değerlendirme.',JSON.stringify({language:['tr','en','az','es','de','fr','ar','ru'].includes(b.lang)?b.lang:'tr',players:payload}),1000,{id:p.profileId,kind:'room_analysis'});
  // Refuse to retain an analysis if a player withdrew consent or left during the request.
  const current=roomAnalysisData([...r.players.values()]);
  if(rooms.get(r.code)!==r||r.owner!==p||JSON.stringify(current)!==JSON.stringify(candidates)){json(res,409,{error:'room_changed'});return true;}
  r.analysis={answer,winners,labels:candidates.map(x=>({label:x.label,name:x.name,alias:x.alias})),at:Date.now()};
  await reply(res,r,p);return true;
 }
 if(b.action!=='sync'){json(res,400,{error:'invalid_action'});return true;}
 p.last=r.last=Date.now();
 if((r.serverRank||sharedMode(r)||roundLimit(r)!==20)&&b.submit===true){json(res,400,{error:'shared_vote_required'});return true;}
 // Invalid input is logged as a diagnostic, not proof of cheating.
 if(b.submit===true&&r.phase==='playing'&&!r.paused&&!p.pending&&b.turn===r.round+1&&p.turn===r.round&&!keys.every(k=>Number.isInteger(b.scores?.[k])&&b.scores[k]>=0&&b.scores[k]<=100)){p.invalidSubmissions=Math.min(10000,(p.invalidSubmissions||0)+1);await store.save(r);json(res,400,{error:'invalid_scores'});return true;}
 // An authenticated member can submit exactly one decision for the current shared round.
 if(b.submit===true&&r.phase==='playing'&&!r.paused&&!p.pending&&b.turn===r.round+1&&p.turn===r.round&&keys.every(k=>Number.isInteger(b.scores?.[k])&&b.scores[k]>=0&&b.scores[k]<=100)){
  const a=keys.map(k=>b.scores[k]),mean=a.reduce((x,y)=>x+y,0)/6,min=Math.min(...a),gap=Math.max(...a)-min;
  p.pending={turn:b.turn,values:a,decision:p.decisionConsent&&typeof b.decision==='string'&&/^[a-zA-Z0-9_.:-]{1,80}$/.test(b.decision)?b.decision:null,score:Math.round(Math.max(0,Math.min(100,.65*mean+.35*min-.15*gap)))};
  advance(r);if(r.hosted&&r.autoAdvance)await store.save(r);
 }

 if(r.tacticsVersion!==138&&roundLimit(r)===20&&typeof b.researchId==='string'&&!p.research?.post&&(p.research?.id!==b.researchId||p.turn===20)){const row=await competition.researchFor(b.researchId,p.profileId);if(row&&row.study_group!=='comparison'&&p.research?.post==null&&(!p.research||p.research.id===row.id)&&(row.post==null||(p.turn===20&&row.scenario===r.scenario&&row.difficulty===r.difficulty))){if(JSON.stringify(p.research)!==JSON.stringify(row)){p.research=row;r.analysis=null;}}}
 await settle(r);
 p.last=r.last=Date.now();await reply(res,r,p);return true;
 };
 // Called exclusively from the authenticated /api/admin route, never from a player request.
 function hostedView(r){if(!r)return null;const v=view(r,{});return {code:v.code,scenario:v.scenario,difficulty:v.difficulty,phase:v.phase,round:v.round,capacity:v.capacity,voiceEnabled:v.voiceEnabled,mode:v.mode,league:v.league,roundLimit:v.roundLimit,autoAdvance:v.autoAdvance,spectatorsEnabled:v.spectatorsEnabled,sharedCities:v.sharedCities,eliminatedTeams:v.eliminatedTeams,teamMode:v.teamMode,teamNames:v.teamNames,teamCount:v.teamCount,teamColors:v.teamColors,teamIcons:v.teamIcons,paused:v.paused,pausedRemaining:v.pausedRemaining,announcement:v.announcement,tournament:v.tournament,teams:v.teams,teamPodiums:v.teamPodiums,teamHighlights:v.teamHighlights,rematchCode:v.rematchCode,chatClosed:v.chatClosed,seconds:v.seconds,deadline:v.deadline,serverNow:v.serverNow,schedule:v.schedule,players:v.players.map(p=>({alias:p.alias,name:p.name,turn:p.turn,score:p.score,online:p.online,ready:p.ready,submitted:p.submitted,forfeited:p.forfeited,cityRank:p.cityRank,bonus:p.bonus,style:p.style,team:p.team,eliminated:p.eliminated,teamName:p.teamName,captain:p.captain,teamColor:p.teamColor,teamIcon:p.teamIcon,teamBonus:p.teamBonus,extraBonus:p.extraBonus,rp:p.rp,mutedUntil:[...r.players.values()].find(x=>x.alias===p.alias)?.mutedUntil||0,invalidSubmissions:[...r.players.values()].find(x=>x.alias===p.alias)?.invalidSubmissions||0,values:[...r.players.values()].find(x=>x.alias===p.alias)?.history?.at(-1)?.values||[50,50,50,50,50,50]})),classroomAnalyzing:!!r.classroomAnalyzing,classroomAnalysis:r.classroomAnalysis?{summary:r.classroomAnalysis.summary,at:r.classroomAnalysis.at,players:r.classroomAnalysis.players.map(x=>({...x,name:[...r.players.values()].find(p=>p.alias===x.id)?.name||x.id}))}:null,rewardPending:[...r.players.values()].filter(p=>p.award&&!p.rewarded).length};}
 handler.adminLive=async(b)=>{
  clean();let r=rooms.get(hostedCode);
  if(b.action==='profile-reset'){
   if(!/^[a-f0-9]{32}$/.test(b.profileId||''))return {status:400,error:'invalid_profile'};
   const profile=await db.prepare('SELECT id,name FROM player_profiles WHERE id=? AND disabled=false').get(b.profileId);
   if(!profile)return {status:404,error:'profile_missing'};
   const anonymous='Silinmiş-'+profile.id.slice(0,12);
   await db.prepare('UPDATE player_profiles SET name=?,token_hash=?,disabled=true,recovery_hash=NULL,recovery_expires=NULL,name_key=NULL WHERE id=?').run(anonymous,token()+token(),profile.id);
   await db.prepare('UPDATE player_ranks SET listed=false WHERE profile_id=?').run(profile.id);
   for(const room of rooms.values()){let changed=false;for(const [key,p] of room.players){if(p.profileId!==profile.id)continue;changed=true;p.name=anonymous;await db.prepare('UPDATE room_chat SET name=? WHERE round_id=? AND alias=?').run(anonymous,room.roundId,p.alias);if(room.phase==='waiting'){room.players.delete(key);if(room.owner===p)room.owner=[...room.players.values()][0];if(p.team&&room.captains?.[p.team]===p.alias)delete room.captains[p.team];}else{p.left=true;p.last=0;if(room.phase==='playing'){p.forfeited=true;p.pending=null;}if(room.owner===p)room.owner=[...room.players.values()].find(x=>!x.left&&!x.forfeited);}}if(changed){room.analysis=null;voice.clear(room);advance(room);await store.save(room);}}
   return {ok:true};
  }
  if(b.action==='system-status')return {maintenance:!!moderation.settings.maintenance,announcement:moderation.settings.announcement||null,rooms:[...rooms.values()].filter(x=>['waiting','playing'].includes(x.phase)).map(x=>({code:x.code,phase:x.phase,mode:x.mode||'classic',hosted:!!x.hosted,players:x.players.size,round:x.round,chatClosed:x.chatClosed||{}})),history:await moderation.history()};
  if(b.action==='maintenance'||b.action==='site-announce'){
   if(b.action==='maintenance'){if(typeof b.enabled!=='boolean')return {status:400,error:'invalid_setting'};await moderation.set('maintenance',b.enabled);await moderation.log(b.action,null,String(b.enabled));}
   else{if(typeof b.message!=='string'||b.message.length>180)return {status:400,error:'invalid_message'};const announcement=b.message.trim()?{text:b.message.trim(),at:Date.now()}:null;await moderation.set('announcement',announcement);try{await moderation.log(b.action,null,b.message);}catch(e){console.warn('Announcement audit log failed',e?.code||'db_error');}return {ok:true,announcement};}
   return {ok:true};
  }
  if(['mute','ban','chat-toggle','special-reward'].includes(b.action)){
   const target=rooms.get(String(b.code||'').toUpperCase());if(!target)return {status:404,error:'room_missing'};
   if(b.action==='chat-toggle'){if(!['public','team'].includes(b.channel)||typeof b.closed!=='boolean')return {status:400,error:'invalid_setting'};(target.chatClosed||={})[b.channel]=b.closed;await moderation.log(b.action,target.code,b.channel+' '+b.closed);}
   else if(b.action==='special-reward'){
    if(!Number.isInteger(b.amount)||b.amount<1||b.amount>1000||typeof b.requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(b.requestId))return {status:400,error:'invalid_reward'};
    const recipients=[...target.players.values()].filter(p=>!p.forfeited&&(b.team?Number(b.team)===p.team:b.alias===p.alias));if(!recipients.length)return {status:404,error:'player_missing'};
    for(const p of recipients)await cosmetics.reward(p.profileId,'special:'+b.requestId,b.amount);await moderation.log(b.action,target.code,recipients.length+' × '+b.amount+' KDY');
   }else{
    const entry=[...target.players.entries()].find(([,p])=>p.alias===b.alias);if(!entry)return {status:404,error:'player_missing'};const [k,p]=entry;
    if(b.action==='mute'){if(![0,5,15,30].includes(b.minutes))return {status:400,error:'invalid_time'};p.mutedUntil=b.minutes?Date.now()+b.minutes*60000:0;}
    else {if(!['waiting','playing'].includes(target.phase))return {status:409,error:'room_finished'};target.bannedProfiles=[...new Set([...(target.bannedProfiles||[]),p.profileId])];if(target.phase==='waiting')target.players.delete(k);else{p.forfeited=true;p.pending=null;}if(target.owner===p)target.owner=[...target.players.values()].find(x=>!x.forfeited)||null;advance(target);}
    await moderation.log(b.action,target.code,p.alias+' · '+(b.minutes??''));
   }
   await store.save(target);await settle(target);await store.save(target);return {ok:true,room:hostedView(rooms.get(hostedCode))};
  }
  if(b.action==='chat-list'){
   const code=typeof b.code==='string'?b.code.trim().toUpperCase():'',channel=b.channel||'all';
   if((code&&!/^[A-F0-9]{8}$/.test(code))||!['all','public','team'].includes(channel))return {status:400,error:'invalid_filter'};
   return {messages:await chat.adminList(code,channel)};
  }
  if(b.action==='chat-delete'){
   if(typeof b.id!=='string'||!/^[a-f0-9]{32}$/.test(b.id))return {status:400,error:'invalid_id'};
   const ok=await chat.remove(b.id);if(ok)await moderation.log('chat-delete',null,b.id);return {ok};
  }
  if(b.action==='archives')return {archives:await store.archives()};
  if(b.action==='decision-stats')return {decisions:await store.decisionStats()};
  if(b.action==='status'){if(r){await settle(r);await store.save(r);}return {room:hostedView(r)};}
  if(b.action==='create'){
   if(moderation.settings.maintenance===true)return {status:503,error:'maintenance'};
   if(r?.classroomAnalyzing||r&&['waiting','playing'].includes(r.phase))return {status:409,error:'live_already_active'};
   if(r?.phase==='finished'){await settle(r);await store.save(r);if([...r.players.values()].some(p=>p.award&&!p.rewarded))return {status:409,error:'reward_pending'};}
   if(!scenarios.includes(b.scenario)||!levels.includes(b.difficulty)||rooms.size>=100)return {status:400,error:'invalid_room'};
   const capacity=b.capacity??30;if(!Number.isInteger(capacity)||capacity<2||capacity>100)return {status:400,error:'invalid_capacity'};const mode=['league20','arena20','coop','elimination','quick5','quick10'].includes(b.mode)?b.mode:'classic';if(mode==='league20'){if(capacity<8||capacity>32)return {status:400,error:'league_capacity'};b.teamMode=false;}if(mode==='elimination'&&(!b.teamMode||Number(b.teamCount)<3))return {status:400,error:'elimination_requires_three_teams'};if(mode==='coop'&&!b.teamMode){b.teamMode=true;b.teamCount=1;b.teamNames=['Ortak Ulukent'];}const teamCount=b.teamMode===true?(b.teamCount??6):0;if(b.teamMode===true&&(!Number.isInteger(teamCount)||teamCount<(mode==='coop'?1:2)||teamCount>6))return {status:400,error:'invalid_team_count'};const teamNames=b.teamMode===true?validateTeamNames(b.teamNames,teamCount):null;if(b.teamMode===true&&!teamNames)return {status:400,error:'invalid_team_names'};if(b.teamMode===true&&teamCount>capacity)return {status:400,error:'too_many_teams'};const tournament=typeof b.tournament==='string'?b.tournament.trim().slice(0,60):'';
   let c;do{c=roomCode();}while(rooms.has(c));r={code:c,scenario:b.scenario,difficulty:b.difficulty,last:Date.now(),players:new Map(),counter:0,phase:'waiting',round:0,roundId:token(),hosted:true,serverRank:['arena20','league20'].includes(mode),tacticsVersion:mode==='classic'?undefined:138,autoAdvance:b.autoAdvance===true,spectatorsEnabled:b.spectatorsEnabled===true,capacity,voiceEnabled:b.teamMode===true&&b.voiceEnabled===true,mode,schedule:['quick5','quick10'].includes(mode)?shortSchedule(Math.random,mode==='quick10'?10:5):sharedSchedule(),teamMode:b.teamMode===true,teamNames,teamCount,teamColors:TEAM_COLORS.slice(0,teamCount),teamIcons:TEAM_ICONS.slice(0,teamCount),captains:{},teamBonusEnabled:b.teamMode===true,tournament,seconds:[30,60,90].includes(b.seconds)?b.seconds:0};rooms.set(c,r);hostedCode=c;await store.save(r);return {room:hostedView(r)};
  }
  if(!r||b.code!==r.code)return {status:409,error:'room_changed'};
  if(b.action==='team-names'){
   if(!r.teamMode||r.phase!=='waiting')return {status:409,error:'room_started'};
   const names=validateTeamNames(b.teamNames,r.teamCount||6);if(!names)return {status:400,error:'invalid_team_names'};
   r.teamNames=names;r.last=Date.now();await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='team-style'||b.action==='team-move'||b.action==='team-captain'){
   if(!r.teamMode||r.phase!=='waiting')return {status:409,error:'room_started'};
   const team=b.team;if(!Number.isInteger(team)||team<1||team>(r.teamCount||6))return {status:400,error:'invalid_team'};
   if(b.action==='team-style'){
    if(!TEAM_COLORS.includes(b.color)||!TEAM_ICONS.includes(b.icon))return {status:400,error:'invalid_style'};
    (r.teamColors||=TEAM_COLORS.slice())[team-1]=b.color;(r.teamIcons||=TEAM_ICONS.slice())[team-1]=b.icon;
   }else{
    const p=[...r.players.values()].find(p=>p.alias===b.alias&&!p.forfeited);if(!p)return {status:404,error:'player_missing'};
    r.captains||={};if(b.action==='team-move'){if([...r.players.values()].filter(x=>x.team===team&&x!==p).length>=Math.ceil(roomCapacity(r)/(r.teamCount||6)))return {status:409,error:'team_full'};if(r.captains[p.team]===p.alias)delete r.captains[p.team];p.team=team;p.ready=false;}else{if(p.team!==team)return {status:400,error:'invalid_team'};r.captains[team]=p.alias;}
   }
   r.last=Date.now();await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='rematch'){
   if(moderation.settings.maintenance===true||r.phase!=='finished'||r.classroomAnalyzing)return {status:409,error:'room_not_finished'};
   await settle(r);if([...r.players.values()].some(p=>p.award&&!p.rewarded))return {status:409,error:'reward_pending'};
   const roster=[...r.players.entries()].filter(([,p])=>!p.left&&!p.forfeited);if(roster.length<2)return {status:409,error:'players_not_ready'};
   let code;do{code=roomCode();}while(rooms.has(code));
   const next={code,roundId:token(),hosted:true,serverRank:['arena20','league20'].includes(r.mode),tacticsVersion:r.mode==='classic'?undefined:138,autoAdvance:!!r.autoAdvance,spectatorsEnabled:!!r.spectatorsEnabled,capacity:roomCapacity(r),voiceEnabled:!!r.voiceEnabled,mode:r.mode,scenario:r.scenario,difficulty:r.difficulty,phase:'waiting',round:0,counter:r.counter,last:Date.now(),teamMode:r.teamMode,teamCount:r.teamCount,teamNames:r.teamNames,teamColors:r.teamColors,teamIcons:r.teamIcons,captains:{...r.captains},teamBonusEnabled:r.teamBonusEnabled,tournament:r.tournament,seconds:r.seconds,schedule:roundLimit(r)!==20?shortSchedule(Math.random,roundLimit(r)):sharedSchedule(),players:new Map(roster.map(([k,p])=>[k,{alias:p.alias,name:p.name,profileId:p.profileId,team:p.team,style:p.style,rp:p.rp,turn:0,score:50,last:0,ready:false,shareScores:p.shareScores,share:p.share,decisionConsent:p.decisionConsent,mutedUntil:p.mutedUntil||0,rewarded:false}]))};
   await store.save(next);r.rematchCode=code;await store.save(r);rooms.set(code,next);hostedCode=code;await moderation.log('rematch',code,'Önceki oda '+r.code);return {room:hostedView(next)};
  }
  if(b.action==='auto-advance-toggle'){if(!r.hosted||!['waiting','playing'].includes(r.phase)||typeof b.enabled!=='boolean')return {status:400,error:'invalid_setting'};r.autoAdvance=b.enabled;advance(r);r.last=Date.now();await store.save(r);await settle(r);await store.save(r);return {room:hostedView(r)};}
  if(b.action==='spectator-toggle'){if(!r.hosted||typeof b.enabled!=='boolean')return {status:400,error:'invalid_setting'};r.spectatorsEnabled=b.enabled;await store.save(r);return {room:hostedView(r)};}
  if(b.action==='voice-toggle'){if(!r.hosted||!r.teamMode||!['waiting','playing'].includes(r.phase)||typeof b.enabled!=='boolean')return {status:400,error:'voice_unavailable'};r.voiceEnabled=b.enabled;if(!b.enabled)voice.clear(r);await store.save(r);await moderation.log('voice-toggle',r.code,String(b.enabled));return {room:hostedView(r)};}
  if(b.action==='announce'){
   if(!['waiting','playing'].includes(r.phase)||typeof b.message!=='string'||!b.message.trim()||b.message.length>180)return {status:400,error:'invalid_message'};
   r.announcement={text:b.message.trim(),at:Date.now()};r.last=Date.now();await store.save(r);return {room:hostedView(r)};
  }
  if(['pause','resume','extra-time'].includes(b.action)){
   if(r.phase!=='playing')return {status:409,error:'round_changed'};
   const now=Date.now();
   if(b.action==='pause'){if(!r.paused){r.pausedRemaining=r.roundDeadline?Math.max(0,r.roundDeadline-now):null;r.paused=true;r.roundDeadline=null;}}
   else if(b.action==='resume'){if(r.paused){r.roundDeadline=r.pausedRemaining==null?null:now+r.pausedRemaining;r.pausedRemaining=null;r.paused=false;}}
   else{if(![15,30,60,90,120].includes(b.seconds))return {status:400,error:'invalid_time'};if(r.paused)r.pausedRemaining=Math.min(600000,(r.pausedRemaining||0)+b.seconds*1000);else r.roundDeadline=Math.min(now+600000,Math.max(now,r.roundDeadline||now)+b.seconds*1000);}
   r.last=now;if(b.action==='resume'&&r.autoAdvance)advance(r);await store.save(r);await settle(r);await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='analyze'){
   if(r.phase!=='finished')return {status:409,error:'room_not_finished'};
   if(r.classroomAnalysis){await store.save(r);return {room:hostedView(r)};}
   if(r.classroomAnalyzing)return {status:409,error:'analysis_in_progress'};
   if(!aiStatus?.().configured||typeof ai!=='function')return {status:503,error:'ai_not_configured'};
   const payload=classroomPayload(r);
   if(!payload.players.length)return {status:422,error:'no_game_data'};
   if(!allow('classroom-ai-global',4,3600000))return {status:429,error:'rate_limit'};
   r.classroomAnalyzing=true;r.last=Date.now();
   try{const raw=await ai(CLASSROOM_PROMPT,JSON.stringify(payload),4600);const analysis=parseClassroomAnalysis(raw,payload);if(rooms.get(r.code)!==r||r.phase!=='finished')return {status:409,error:'room_changed'};r.classroomAnalysis=analysis;r.last=Date.now();await store.save(r);}
   catch(e){const reason=['daily_limit','ai_not_configured','ai_invalid_key','ai_permission','ai_quota','ai_rate_limit','ai_model_unavailable','ai_request_invalid','ai_unavailable','ai_empty_response','invalid_analysis'].includes(e.message)?e.message:'invalid_analysis';return {status:502,error:reason};}
   finally{r.classroomAnalyzing=false;}
   return {room:hostedView(r)};
  }
  if(b.action==='start'){
   if(r.phase!=='waiting')return {status:409,error:'room_started'};
   const members=[...r.players.values()];if(r.mode==='league20'&&(members.length<8||members.length>32))return {status:409,error:'league_players'};if(members.length<2||members.some(p=>!p.ready||Date.now()-p.last>=35000))return {status:409,error:'players_not_ready'};
   r.phase='playing';initShared(r);initLeague(r);if(r.tacticsVersion===138&&!sharedMode(r)){for(const p of r.players.values())p.secretGoal=keys[randomBytes(1)[0]%keys.length];}r.startedAt=r.last=Date.now();r.roundDeadline=r.seconds?r.startedAt+r.seconds*1000:null;await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='next'){
   if(r.phase!=='playing'||r.paused||b.round!==r.round)return {status:409,error:'round_changed'};
   let active=[...r.players.values()].filter(p=>!p.forfeited&&!p.eliminated);if(b.closeLate===true&&r.roundDeadline&&Date.now()>=r.roundDeadline&&active.some(p=>p.pending)){for(const p of active)if(!p.pending){p.forfeited=true;}active=active.filter(p=>!p.forfeited);}if(!active.length||active.some(p=>p.pending?.turn!==r.round+1))return {status:409,error:'decisions_pending'};
   advance(r,true);r.last=Date.now();await store.save(r);await settle(r);await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='remove'){
   if(!['waiting','playing'].includes(r.phase))return {status:409,error:'room_finished'};
   const entry=[...r.players.entries()].find(([,p])=>p.alias===b.alias&&!p.forfeited);if(!entry)return {status:404,error:'player_missing'};
   const [t,p]=entry;if(r.phase==='waiting'){if(r.captains?.[p.team]===p.alias)delete r.captains[p.team];r.players.delete(t);}else{p.forfeited=true;p.pending=null;if(r.autoAdvance)advance(r);}r.last=Date.now();await store.save(r);await settle(r);await store.save(r);return {room:hostedView(r)};
  }
  if(b.action==='cancel'){
   if(!['waiting','playing'].includes(r.phase))return {status:409,error:'room_finished'};
   r.phase='abandoned';r.last=Date.now();await store.save(r);return {room:hostedView(r)};
  }
  return {status:400,error:'invalid_action'};
 };
 const rawAdmin=handler.adminLive;handler.adminLive=async(b)=>{const result=await rawAdmin(b);if(!result.error&&['create','start','next','remove','cancel','team-names','team-style','team-move','team-captain','announce','pause','resume','extra-time','auto-advance-toggle'].includes(b.action)){try{await moderation.log(b.action,b.code||result.room?.code,b.alias||'');}catch(e){console.warn('Admin log failed',e?.code||'db_error');}}return result;};
 handler.publicConfig=()=>({maintenance:!!moderation.settings.maintenance,announcement:moderation.settings.announcement||null});
 return handler;
}
