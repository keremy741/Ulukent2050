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

/* V138 competitive sandbox only. All players face the same objectives and hazards. */
const TACTICS=[
 [10,[16,0,4,3,0,-2]], [12,[0,19,0,-2,4,2]],
 [8,[2,0,13,6,0,-4]], [9,[4,-1,5,15,0,-3]],
 [11,[0,-2,-2,2,18,5]], [13,[-3,-4,-4,-3,6,22]]
];
const clamp=v=>Math.max(0,Math.min(100,v));
const affected=h=>({flood:[0,3],power:[1],slope:[5,4],leak:[0],drought:[0,2],heat:[0,1,3],traffic:[4,3],pollution:[3,2],recession:[5,4]}[h]||[]);
export function tacticalObjective(round,scenario,hazard){
 const offset={balanced:0,dry:2,growth:4}[scenario]||0;
 return CITY_KEYS[affected(hazard)[0]??((round-1+offset)%6)];
}
export function tacticalStep(city,key,scenario,hazard,round){
 const i=CITY_KEYS.indexOf(key);if(i<0)throw Error('invalid_tactic');
 const [base,delta]=TACTICS[i],recent=city.tactics?.recent||[],repeat=recent.filter(x=>x===key).length;
 const cost=base+repeat*2,affordable=city.budget>=cost,values=city.values.map((v,j)=>v-1+(affordable?delta[j]:j===i?4:0));
 if(affordable)values[i]-=repeat*4;
 if(scenario==='dry')values[0]-=2;if(scenario==='growth'){values[2]-=2;values[4]-=1;}
 for(const j of affected(hazard))values[j]-=affordable&&j===i?2:9;
 const mission=tacticalObjective(round,scenario,hazard);
 const completed=affordable&&key===mission;
 const combo=affordable&&recent.length>=2&&!recent.includes(key);
 const budget=city.budget-(affordable?cost:0)+8+(completed?4:0)+(combo?2:0);
 return {values:values.map(clamp),budget,lastDecision:key,hazard:hazard||null,tactics:{recent:[...recent,key].slice(-2),missions:(city.tactics?.missions||0)+Number(completed),combos:(city.tactics?.combos||0)+Number(combo),last:{cost:affordable?cost:0,maintenance:!affordable,repeat,completed,combo}}};
}
// Competitive ranking includes balanced growth, mission achievement and fiscal health.
// Keep the old cityScore and research protocol unchanged; integer result for existing DB schema.
export function tacticalScore(city,round){
 const a=city.values,mean=a.reduce((x,y)=>x+y,0)/6,min=Math.min(...a),gap=Math.max(...a)-min;
 return Math.round(clamp(.70*mean+.20*min-.08*gap+Math.min(6,city.budget/20)+4*(city.tactics?.missions||0)/Math.max(1,round)+2*(city.tactics?.combos||0)/Math.max(1,round)));
}
export function tacticalPreview(city,scenario,hazard,round){
 return {objective:tacticalObjective(round,scenario,hazard),hazard:hazard||null,cards:CITY_KEYS.map((key,i)=>{const next=tacticalStep(city,key,scenario,hazard,round);return {key,cost:TACTICS[i][0]+(city.tactics?.recent||[]).filter(k=>k===key).length,maintenance:next.tactics.last.maintenance,changes:next.values.map((v,j)=>v-city.values[j]),budget:next.budget,score:tacticalScore(next,round),mission:next.tactics.last.completed,combo:next.tactics.last.combo};})};
}

export function initShared(r){if(sharedMode(r))r.sharedCities=Object.fromEntries([...new Set([...r.players.values()].map(p=>p.team))].filter(Boolean).map(t=>[t,initialCity()]));}
export function applySharedRound(r,active){if(!sharedMode(r))return;
 for(const team of new Set(active.map(p=>p.team))){const members=active.filter(p=>p.team===team),votes=members.map(p=>p.teamVote?.key),captain=members.find(p=>r.captains?.[team]===p.alias)?.teamVote?.key;
 const previous=r.sharedCities?.[team]||initialCity();const selected=stepShared(previous,votes,r.scenario,r.schedule?.[r.round+1],captain).lastDecision;const city=r.tacticsVersion===138?tacticalStep(previous,selected,r.scenario,r.schedule?.[r.round+1],r.round+1):stepShared(previous,votes,r.scenario,r.schedule?.[r.round+1],captain);(r.sharedCities||={})[team]=city;
 for(const p of members)p.pending={turn:r.round+1,values:city.values.slice(),score:r.tacticsVersion===138?tacticalScore(city,r.round+1):cityScore(city.values),decision:p.decisionConsent?'TEAM_'+city.lastDecision:null};
 }}
export function eliminateTeam(r){if(r.mode!=='elimination'||![5,10,15].includes(r.round))return;
 const active=[...r.players.values()].filter(p=>!p.forfeited&&!p.eliminated),teams=[...new Set(active.map(p=>p.team))];if(teams.length<=2)return;
 const ordered=teams.sort((a,b)=>(r.tacticsVersion===138?tacticalScore(r.sharedCities[a],r.round)-tacticalScore(r.sharedCities[b],r.round):cityScore(r.sharedCities[a].values)-cityScore(r.sharedCities[b].values))||b-a),out=ordered.slice(0,r.round===15?teams.length-2:1);(r.eliminatedTeams||=[]).push(...out);for(const p of active)if(out.includes(p.team))p.eliminated=true;
}
