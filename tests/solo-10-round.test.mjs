import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import loadSoloEngine from './helpers/solo-engine.cjs';

test('homepage describes new solo sessions without relabeling online classic',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/<div class="hero-metrics"><div><strong>10<\/strong><small>Tek oyunculu tur<\/small><\/div><div><strong>6<\/strong><small>Kent göstergesi<\/small><\/div><div><strong>1<\/strong><small>Başlangıç senaryosu<\/small>/);
 assert.match(html,/\['classic','Klasik · 20 tur','Classic · 20 rounds'\]/);
 assert.match(html,/"Tek oyunculu tur": "Solo rounds"/);
 assert.match(html,/"10 rounds completed":\[/);
});

test('new 10-round solo games finish with guaranteed events, helper and mystery',()=>{
 const a=loadSoloEngine();
 for(const difficulty of ['easy','normal','hard'])for(let seed=1;seed<=30;seed++){
  let x=seed*987654321>>>0;
  a.rng(()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/2**32});
  let s=a.start('balanced',difficulty);
  assert.equal(a.M.rounds(s),10);
  for(let t=0;t<10;t++){
   a.prepareTurn(s);
   if(s.mysteryActive){a.choose(s,0);a.prepareTurn(s);}
   if(s.helperActive){s.helperActive=false;a.prepareTurn(s);}
   const opts=a.displayOptions(s).filter(x=>x.card.cost<=s.budget);
   assert(opts.length>0);
   const card=opts[seed%opts.length].card;
   const forecast=a.soloForecast(s,card), next=a.applyDecision(s,card.id);
   for(const key of a.M.keys)assert.equal(forecast.fields[key],next[key]);
   s=next;
  }
  assert.equal(s.turn,10);
  assert(s.eventHistory.some(e=>e.turn===s.guaranteedTurn));
  assert(s.helperCount>0);
  assert(s.mysteryDone);
  assert(s.eventHistory.every((h,i,l)=>!i||Math.abs(h.turn-l[i-1].turn)>1));
  assert.equal(a.displayOptions(s).length,0);
 }
});

test('10-round research mode stays separate; room and legacy limits are preserved',()=>{
 const a=loadSoloEngine();
 const soloResearch=a.start('balanced','normal',{research:{studyGroup:'game'}});
 assert.equal(a.M.rounds(soloResearch),10);
 assert.equal(a.soloRebalanced(soloResearch),false);
 const room=a.start('balanced','normal',{room:{difficulty:'normal',schedule:{}}});
 assert.equal(a.M.rounds(room),20);
 assert.equal(a.soloRebalanced(room),false);
 const legacy=a.start('balanced','normal');delete legacy.roundLimit;
 assert.equal(a.M.rounds(legacy),20);
});
