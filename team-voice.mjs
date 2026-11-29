export const roomCapacity=r=>r.hosted?(Number.isInteger(r.capacity)&&r.capacity>=2&&r.capacity<=100?r.capacity:30):r.mode==='duel'?2:10;
export const voiceAllowed=(r,p)=>!!(r?.hosted&&r.teamMode&&r.voiceEnabled&&['waiting','playing'].includes(r.phase)&&p?.team&&!p.left&&!p.forfeited&&!p.eliminated);
const TTL=12000,MAX_CLIPS=24;
const MIMES=new Set(['audio/webm','audio/webm;codecs=opus','audio/ogg','audio/ogg;codecs=opus','audio/mp4','audio/mp4;codecs=mp4a.40.2']);
export function makeTeamVoice(now=()=>Date.now()){
 const channels=new Map();let seq=0;
 const key=(r,p)=>r.roundId+':'+p.team;
 function prune(){const cutoff=now()-TTL;for(const [k,a] of channels){const fresh=a.filter(x=>x.at>cutoff);if(fresh.length)channels.set(k,fresh);else channels.delete(k);}}
 function clear(r){for(const k of channels.keys())if(k.startsWith(r.roundId+':'))channels.delete(k);}
 function send(r,p,b){
  if(!voiceAllowed(r,p)||(p.mutedUntil||0)>now()||r.chatClosed?.team)return {status:403,error:'voice_unavailable'};
  if(!MIMES.has(b.mime)||typeof b.audio!=='string'||b.audio.length>48000||!b.audio.length||b.audio.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.audio))return {status:400,error:'invalid_audio'};
  prune();const k=key(r,p),a=channels.get(k)||[];
  if(a.filter(x=>x.at>now()-3000).length>=4)return {status:429,error:'voice_busy'};
  a.push({id:++seq,at:now(),alias:p.alias,name:p.name,mime:b.mime,audio:b.audio});channels.set(k,a.slice(-MAX_CLIPS));return {ok:true};
 }
 function listen(r,p,after){
  if(!voiceAllowed(r,p))return {status:403,error:'voice_unavailable'};
  prune();const a=channels.get(key(r,p))||[];
  const cursor=Number.isSafeInteger(after)&&after>=0&&after<=seq?after:seq;
  return {cursor:seq,clips:a.filter(x=>x.id>cursor&&x.alias!==p.alias).slice(-4)};
 }
 return {send,listen,prune,clear};
}
