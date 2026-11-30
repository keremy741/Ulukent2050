import {teamResults} from './room-store.mjs';
import {roundLimit} from './short-tournament.mjs';
export function spectatorView(r,now=Date.now()){
 if(!r?.hosted||!r.spectatorsEnabled||!['waiting','playing','finished'].includes(r.phase))return null;
 const players=[...r.players.values()].map(p=>({alias:p.alias,team:p.team??null,score:p.score,turn:p.turn,ready:!!p.ready,submitted:!!p.pending,forfeited:!!p.forfeited,eliminated:!!p.eliminated,cityRank:p.cityRank??null,online:!p.left&&!p.forfeited&&now-p.last<35000})).sort((a,b)=>Number(a.forfeited)-Number(b.forfeited)||b.score-a.score||a.alias.localeCompare(b.alias));
 return {code:r.code,tournament:r.tournament||null,phase:r.phase,round:r.round,roundLimit:roundLimit(r),paused:!!r.paused,deadline:r.roundDeadline||null,serverNow:now,capacity:r.capacity||30,teamMode:!!r.teamMode,teams:teamResults(r),players};
}
export function privateStats(r,p){
 if(r.phase!=='finished'||!p?.alias||!p.history?.length)return null;
 const history=p.history.filter(h=>Array.isArray(h.values)&&h.values.length===6&&h.values.every(Number.isFinite)).map(h=>({turn:h.turn,score:h.score,values:h.values.slice()}));
 if(!history.length)return null;
 return {initial:[50,50,50,50,50,50],history,final:history.at(-1).values,rounds:p.turn,score:p.score,rank:p.cityRank??null,reward:p.rewarded?p.award||0:0,completed:p.turn===roundLimit(r)&&!p.forfeited};
}
