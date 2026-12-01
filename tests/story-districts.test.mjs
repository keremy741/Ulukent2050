import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,capacity,city,dailyIncome,newGame,orders,resolveEvent,validSave} from '../public/story-engine.mjs';
import {buildDistrictProject,districtFeedback,farmerMemory,floodWeek,openAllianceBridge,prepareFlood,recoverDistrict,recoveryOptions,startFloodWeek} from '../public/story-districts.mjs';
import {adjustWeeklyInvestment,scoreWeeklyCity,weeklyObjective} from '../story-weekly.mjs';

test('school district projects trade access for cost and residents react after two days',()=>{
  const initial=newGame();
  initial.levels.school=1;
  initial.levels.road=2;
  initial.levels.house2=1;
  const bus=buildDistrictProject(initial,'school','bus');
  const walk=buildDistrictProject(initial,'school','walk');
  assert.equal(city(bus).access,city(walk).access+3);
  assert.equal(dailyIncome(bus).maintenance,dailyIncome(walk).maintenance+2);
  assert.equal(districtFeedback(bus,'school'),null);
  assert.equal(districtFeedback(advance(advance(bus)),'school'),'bus');
  assert.ok(validSave(walk));
});

function delta(){
  const city=newGame();
  city.land=2;
  city.progress.regions=2;
  city.progress.deltaPlan='wetland';
  return city;
}
test('flood waits three days and recovery matches the tiles hit',()=>{
  let town=startFloodWeek(delta());
  town=prepareFlood(town,'neighbors');
  assert.equal(prepareFlood(town,'neighbors'),null);
  town=advance(advance(town));
  assert.equal(floodWeek(town).impact,null);
  town=advance(town);
  assert.deepEqual(floodWeek(town).affected,['crossing']);
  assert.deepEqual(recoveryOptions(town),[]);
  town=advance(town);
  assert.deepEqual(recoveryOptions(town).map(x=>x.id),['crossing']);
  const fixed=recoverDistrict(town,'crossing');
  assert.equal(fixed.goods.stone,town.goods.stone-3);
  assert.equal(fixed.coins,town.coins+30);
  assert.equal(recoverDistrict(fixed,'crossing'),null);
  assert.ok(validSave(fixed));
});
test('Hasan remembers irrigation after another event and keeps the bank safe',()=>{
  let town=delta();
  town.fun.event={type:'farmers',day:1};
  town=resolveEvent(town,0);
  town.fun.event={type:'heat',day:1};
  town=resolveEvent(town,1);
  assert.equal(farmerMemory(town),0);
  town=prepareFlood(startFloodWeek(town),'drainage');
  for(let i=0;i<4;i++)town=advance(town);
  assert.deepEqual(floodWeek(town).affected,[]);
  assert.ok(floodWeek(recoverDistrict(town,'inspect')).recovered);
});
test('a prior irrigation grant saves the field from one drought',()=>{
  const before=newGame();
  before.day=21;
  Object.assign(before.levels,{hall:3,water:0,park:4,power:5,road:4});
  before.fun.event={type:'farmers',day:21};
  const supportive=resolveEvent(before,0);
  const results=advance(supportive);
  assert.equal(advance(before).damage.field,'drought');
  assert.equal(results.damage.field,undefined);
  assert.ok(results.districts.droughtHelp);
  assert.ok(validSave(results));
});
test('opening the alliance bridge adds a stone trade order and city access',()=>{
  const before=newGame(), after=openAllianceBridge(before);
  assert.ok(orders(after).some(order=>order.id==='bridge-supplies'&&order.good==='stone'));
  assert.equal(city(after).access,city(before).access+3);
  assert.equal(openAllianceBridge(after),null);
  assert.ok(validSave(after));
});
test('weekly objectives keep the active V91 week stable and reward different decisions afterwards',()=>{
  const first=Math.floor((Math.floor(Date.UTC(2026,11,7)/86_400_000)+3)/7);
  assert.deepEqual([first-1,first,first+1,first+2].map(weeklyObjective),['balance','flood','transit','flood']);
  const sample={values:[90,50,50,90,50,50],budget:45};
  assert.ok(scoreWeeklyCity(sample,'flood')>scoreWeeklyCity(sample,'transit'));
  assert.ok(scoreWeeklyCity({...sample,budget:90},'transit')>scoreWeeklyCity(sample,'transit'));
});
test('market district branches change the city economy and can only be chosen once',()=>{
  const fresh=newGame();
  fresh.levels.hall=2;
  fresh.levels.market=1;
  assert.equal(buildDistrictProject(fresh,'market','storage'),null);
  const local=buildDistrictProject(fresh,'market','local');
  assert.equal(local.goods.wheat,fresh.goods.wheat-6);
  const wheat=s=>orders(s).find(o=>o.id==='bread').reward;
  assert.equal(wheat(local),wheat(fresh)+4);
  fresh.levels.warehouse=2;
  const storage=buildDistrictProject(fresh,'market','storage');
  assert.equal(capacity(storage),capacity(fresh)+10);
  assert.equal(buildDistrictProject(storage,'market','local'),null);
  assert.ok(validSave(storage)&&validSave(local));
});
test('the new weekly investment rules reduce repeats and reward linked transit investments',()=>{
  const initial={values:[50,50,50,50,50,50],budget:80};
  const history=[{sector:'access'},{sector:'access'},{sector:'nature'}];
  assert.equal(adjustWeeklyInvestment(initial,'balance','access',history),initial);
  assert.equal(adjustWeeklyInvestment(initial,'flood','access',history).values[4],40);
  assert.equal(adjustWeeklyInvestment(initial,'transit','access',history).values[4],46);
  assert.equal(initial.values[4],50);
});
