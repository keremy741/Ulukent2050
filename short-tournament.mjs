import {initialCity,stepShared,cityScore,CITY_KEYS,tacticalStep,tacticalScore} from './shared-city.mjs';
export const roundLimit=r=>r?.mode==='quick5'?5:r?.hosted&&r.mode==='quick10'?10:20;
export const shortSchedule=(random=Math.random,limit=5)=>Object.fromEntries((limit===10?[3,7]:[3]).map(t=>[t,['flood','power','slope','leak'][Math.floor(random()*4)]]));
export function shortCity(r,p){return p.shortCity||{...initialCity(),budget:({easy:130,normal:100,hard:85}[r.difficulty]||100)};}
export function shortDecision(r,p,key){
 if((roundLimit(r)===20&&!r.serverRank)||r.phase!=='playing'||r.paused||p.forfeited||p.eliminated||p.pending||p.turn!==r.round||r.round>=roundLimit(r)||!CITY_KEYS.includes(key))return false;
 const city=r.tacticsVersion===138?tacticalStep(shortCity(r,p),key,r.scenario,r.schedule?.[r.round+1],r.round+1):stepShared(shortCity(r,p),[key],r.scenario,r.schedule?.[r.round+1]);
 p.pending={turn:r.round+1,values:city.values,score:r.tacticsVersion===138?tacticalScore(city,r.round+1):cityScore(city.values),decision:p.decisionConsent?'SERVER_'+key:null,shortCity:city};return true;
}
