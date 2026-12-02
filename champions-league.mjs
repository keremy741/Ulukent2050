// V147: hosted individual strategy cup, 5-round stages, independent of research.
const cmp=(a,b)=>b.score-a.score||(b.shortCity?.budget||0)-(a.shortCity?.budget||0)||Math.min(...(b.shortCity?.values||[0]))-Math.min(...(a.shortCity?.values||[0]))||(b.shortCity?.tactics?.missions||0)-(a.shortCity?.tactics?.missions||0)||a.leagueSeed-b.leagueSeed;
const eligible=p=>!p.forfeited&&!p.eliminated;
export function initLeague(r,random=Math.random){
 if(r.mode!=='league20')return;
 const players=[...r.players.values()];
 // Assign a unique random priority before play, used only for otherwise exact ties.
 const order=players.slice();for(let i=order.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 order.forEach((p,i)=>{p.leagueSeed=i;});
 const groups=Array.from({length:Math.ceil(players.length/4)},()=>[]);
 order.forEach((p,i)=>groups[i%groups.length].push(p.alias));
 r.league={stage:'groups',groups,pairs:[],history:[],champion:null};
}
export function advanceLeague(r){
 if(r.mode!=='league20'||!r.league||![5,10,15,20].includes(r.round))return;
 const l=r.league,players=[...r.players.values()],byAlias=id=>players.find(p=>p.alias===id),active=players.filter(eligible);
 if(r.round===5){
  const groups=l.groups.map(g=>g.map(byAlias).filter(p=>p&&eligible(p)).sort(cmp));
  const order=[];for(let pos=0;pos<4;pos++){order.push(...groups.map(g=>g[pos]).filter(Boolean).sort(cmp));}
  const next=order.slice(0,8);const set=new Set(next.map(p=>p.alias));active.forEach(p=>{if(!set.has(p.alias))p.eliminated=true;});
  l.history.push({stage:'groups',qualified:next.map(p=>p.alias)});
  l.stage='quarterfinal';l.pairs=pair(next);return;
 }
 const winners=[];for(const pair of l.pairs){const candidates=pair.map(byAlias).filter(p=>p&&eligible(p)).sort(cmp);if(candidates.length){winners.push(candidates[0]);candidates.slice(1).forEach(p=>p.eliminated=true);}}
 if(r.round===20){l.stage='finished';l.champion=winners.sort(cmp)[0]?.alias||active.sort(cmp)[0]?.alias||null;l.history.push({stage:'final',qualified:l.champion?[l.champion]:[]});return;}
 l.history.push({stage:l.stage,qualified:winners.map(p=>p.alias)});l.stage=r.round===10?'semifinal':'final';l.pairs=pair(winners.sort(cmp));
}
function pair(players){const out=[];for(let i=0;i<Math.ceil(players.length/2);i++){const a=players[i],b=players[players.length-1-i];out.push(a===b?[a.alias]:[a.alias,b.alias]);}return out;}
