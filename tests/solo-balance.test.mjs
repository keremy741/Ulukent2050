import {test} from 'node:test';
import assert from 'node:assert/strict';
import loadSoloEngine from './helpers/solo-engine.cjs';

const j=x=>JSON.parse(JSON.stringify(x));
test('new classic solo only; legacy saves, research, rooms and story retain their rules',()=>{
 const a=loadSoloEngine();
 const old=a.start('growth','normal');delete old.living.soloBalance;
 for(const s of [
  old, a.start('growth','normal',{research:{studyGroup:'game'}}),
  a.start('growth','normal',{room:{difficulty:'normal',schedule:{}}}),
  a.start('growth','normal',{story:true}),
 ]){
  assert(!a.soloRebalanced(s));
  assert(a.currentOptions(s).every(x=>x.card.id.startsWith('B_')&&x.card.cost===8));
 }
 assert(a.soloRebalanced(a.start('growth','normal')));
});

test('distinct prices and at least two choices even with no budget',()=>{
 const a=loadSoloEngine(),s=a.start('balanced','hard');
 assert.deepEqual(j(a.currentOptions(s).map(x=>x.card.cost).sort((a,b)=>a-b)),[0,4,8,12]);
 s.water=20;
 for(const budget of [0,1,3,4,5,7,8,11,12,85]){
  s.budget=budget;
  const opts=a.displayOptions(s);
  assert(opts.length>=2);
  assert(opts.every(x=>x.card.cost<=budget));
  assert.equal(new Set(opts.map(x=>x.card.id)).size,opts.length);
  if(budget<4)assert.equal(new Set(opts.map(x=>x.card.main)).size,2);
 }
});

test('forecast and final comparison share one outcome calculation, including late effects',()=>{
 const a=loadSoloEngine(),s=a.start('growth','normal');
 s.turn=2;s.power=38;s.water=50;
 const chosen=a.currentOptions(s).find(x=>x.card.cost===0);
 Object.assign(s.living,{tax:3,debt:20,secretTurn:null,
  facilities:[{id:'school',due:3,done:false,delta:{housing:3,access:2}}],
  projects:[{due:3,done:false,return:3}],
  followups:[{kind:'chain',risk:'power',target:'water',threshold:55,loss:3,due:3},{kind:'investment',target:'housing',gain:2,due:3}]});
 const before=JSON.stringify(s);
 const opts=a.currentOptions(s), winning=opts.filter(x=>x.card.cost<=s.budget).sort((a,b)=>b.value-a.value||a.card.cost-b.card.cost)[0];
 const f=a.soloForecast(s,chosen.card),alt=a.soloForecast(s,winning.card),n=a.applyDecision(s,chosen.card.id),entry=n.log[0];
 assert.equal(JSON.stringify(s),before);
 assert.deepEqual(j(f.fields),j(entry.after));
 assert.deepEqual(j(alt.fields),j(entry.alternative));
 assert.equal(f.next.budget,n.budget);
 assert.equal(entry.alternativeBudget,alt.next.budget);
 assert.deepEqual(j(entry.effects.map(e=>e.kind)),['pressure','facility','chain','investment']);
 assert.equal(entry.effects[2].delta.water,-3);
 assert.equal(entry.after.housing,53); // +3 school, +2 delayed investment, −2 pressure.
 assert.equal(n.living.debt,20);
 assert.equal(n.living.facilities[0].done,true);
 assert(n.living.projects[0].done);
});

test('forecasts exclude unseen support; the actual turn keeps it and reports it',()=>{
 const a=loadSoloEngine(),s=a.start('balanced','normal');
 for(const k of a.M.keys)s[k]=70;
 s.living.secretTurn=1;
 const c=a.currentOptions(s)[0].card,preview=a.v18BudgetPreview(s,c);
 const n=a.applyDecision(s,c.id);
 assert.equal(n.budget,preview+4);
 assert(n.log[0].effects.some(x=>x.kind==='support'&&x.amount===4));
});

test('random hazards do not flank the guaranteed solo hazard, including at game boundaries',()=>{
 const a=loadSoloEngine();
 for(const guaranteedTurn of [1,10,20]){
  a.rng(()=>0);
  let s=a.start('growth','hard');
  s.guaranteedTurn=guaranteedTurn;
  while(s.turn<20){
   a.maybeTriggerObstacle(s);
   s=a.applyDecision(s,a.currentOptions(s).find(x=>x.card.cost<=s.budget).card.id);
  }
  assert(s.eventHistory.some(h=>h.turn===guaranteedTurn));
  assert(s.eventHistory.every((h,i,l)=>i===0||l[i-1].turn-h.turn>1));
 }
 const g=a.start('growth','normal'),p0=a.soloPressure(g);
 g.turn=1; const p1=a.soloPressure(g);
 assert.deepEqual([p0.water,p0.power,p1.water,p1.power],[-1,-2,-2,-1]);
});
