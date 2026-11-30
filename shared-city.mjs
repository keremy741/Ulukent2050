export const CITY_KEYS=['water','power','farm','nature','access','housing'];
export const sharedMode=r=>['coop','elimination'].includes(r.mode);
export const initialCity=()=>({values:[50,50,50,50,50,50],budget:100,lastDecision:null,hazard:null});
export const cityScore=a=>Math.round(Math.max(0,Math.min(100,.65*a.reduce((x,y)=>x+y,0)/6+.35*Math.min(...a)-.15*(Math.max(...a)-Math.min(...a)))));
export function stepShared(city,votes,scenario,hazard,captainVote){
 const counts=CITY_KEYS.map(k=>votes.filter(v=>v===k).length),max=Math.max(...counts);
 const candidates=CITY_KEYS.map((k,i)=>i).filter(i=>counts[i]===max);
 const captain=CITY_KEYS.indexOf(captainVote),chosen=candidates.includes(captain)?captain:candidates.sort((a,b)=>city.values[a]-city.values[b]||a-b)[0];
 const cost=city.budget>=8?8:0,values=city.values.map(v=>v-1),weak=values.map((v,i)=>i).filter(i=>i!==chosen).sort((a,b)=>values[a]-values[b]||a-b)[0];
 values[chosen]+=cost?14:5;values[weak]+=cost?5:2;
 if(scenario==='dry')values[0]-=2;if(scenario==='growth'){values[2]-=2;values[4]-=1;}
 for(const i of ({flood:[0,3],power:[1],slope:[5,4],leak:[0],drought:[0,2],heat:[0,1,3],traffic:[4,3],pollution:[3,2],recession:[5,4]}[hazard]||[]))values[i]-=i===chosen?3:8;
 return {values:values.map(v=>Math.max(0,Math.min(100,v))),budget:Math.max(0,city.budget-cost+5),lastDecision:CITY_KEYS[chosen],hazard:hazard||null};
}
export function initShared(r){if(sharedMode(r))r.sharedCities=Object.fromEntries([...new Set([...r.players.values()].map(p=>p.team))].filter(Boolean).map(t=>[t,initialCity()]));}
export function applySharedRound(r,active){if(!sharedMode(r))return;
 for(const team of new Set(active.map(p=>p.team))){const members=active.filter(p=>p.team===team),votes=members.map(p=>p.teamVote?.key),captain=members.find(p=>r.captains?.[team]===p.alias)?.teamVote?.key;
 const city=stepShared(r.sharedCities?.[team]||initialCity(),votes,r.scenario,r.schedule?.[r.round+1],captain);(r.sharedCities||={})[team]=city;
 for(const p of members)p.pending={turn:r.round+1,values:city.values.slice(),score:cityScore(city.values),decision:p.decisionConsent?'TEAM_'+city.lastDecision:null};
 }}
export function eliminateTeam(r){if(r.mode!=='elimination'||![5,10,15].includes(r.round))return;
 const active=[...r.players.values()].filter(p=>!p.forfeited&&!p.eliminated),teams=[...new Set(active.map(p=>p.team))];if(teams.length<=2)return;
 const ordered=teams.sort((a,b)=>cityScore(r.sharedCities[a].values)-cityScore(r.sharedCities[b].values)||b-a),out=ordered.slice(0,r.round===15?teams.length-2:1);(r.eliminatedTeams||=[]).push(...out);for(const p of active)if(out.includes(p.team))p.eliminated=true;
}
