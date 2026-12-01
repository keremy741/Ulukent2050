import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../public/story-engine.mjs';
import * as W from '../public/story-work.mjs';
import * as P from '../public/story-progress.mjs';

test('an existing V77 save retains balances, positions, and real deadlines', () => {
  const at = 100_000;
  let source = E.build(E.newGame(),'water',at);
  source = E.startProduction(source,'field',at);
  delete source.progress;
  const upgraded = E.migrateSave(source, at + 1);
  for (const key of ['coins','goods','positions','jobs','crops']) assert.deepEqual(upgraded[key],source[key]);
  assert.equal(W.resumeStory(upgraded, at + 1).coins, 0);
  assert.equal(E.tickReal(upgraded, at + 119_999), upgraded);
  assert.equal(E.tickReal(upgraded, at + 120_000).levels.water, 2);
});

test('daily and weekly quest windows and one-time claims use UTC', () => {
  const sun = Date.parse('2026-11-29T23:59:00Z');
  const mon = sun + 60_000;
  const city = E.newGame();
  for (let i = 0; i < 3; i++) P.recordProgress(city, 'harvest', sun);
  const claimed = P.claimRecurring(city, 'daily-harvest', sun);
  assert.equal(claimed.coins, city.coins + 10);
  assert.equal(claimed.progress.xp, 24);
  assert.equal(P.claimRecurring(claimed, 'daily-harvest', sun), null);
  assert.equal(P.recurringQuests(claimed,mon).find(q => q.id === 'weekly-harvest').count,0);
  P.recordProgress(claimed,'harvest',mon);
  P.recordProgress(claimed,'harvest',sun);
  assert.equal(P.recurringQuests(claimed,mon).find(q => q.id === 'daily-harvest').count,1);
});

test('offline earnings are capped and cannot be repeated from the advanced checkpoint', () => {
  const at = 1_000_000;
  let city = E.newGame();
  city.levels.hall = 4;
  city = E.startProduction(city,'field',at);
  city = E.startProduction(city,'field',at);
  city.progress.checkpoint = at;
  const late = at + 40 * 3_600_000;
  const first = W.resumeStory(city,late);
  assert.ok(first.coins > 0 && first.coins <= 48);
  assert.equal(first.goods,16);
  assert.equal(first.state.crops.field, undefined);
  const second = W.resumeStory(first.state,late);
  assert.equal(second.coins,0);
  assert.equal(second.goods,0);
  assert.ok(E.validSave(second.state));
});

test('queued construction reserves payment and uses the freed crew’s real deadline', () => {
  const at = 100_000;
  const active = E.build(E.newGame(),'water',at);
  const queued = W.queueBuild(active,'wood',at + 1);
  assert.equal(queued.coins,active.coins - E.cost(active,'wood').coins);
  assert.equal(queued.progress.builds.length,1);
  assert.equal(W.queueBuild(queued,'wood',at + 2),null);
  assert.equal(W.cancelQueuedBuild(queued,'wood').coins,active.coins);
  const started = E.tickReal(queued,at + 120_000);
  assert.equal(started.jobs[0].readyAt,at + 140_000);
  assert.equal(started.coins,queued.coins);
  const complete = E.tickReal(queued,at + 140_000);
  assert.equal(complete.levels.wood,1);
  assert.ok(E.validSave(complete));
});

test('decorations protect occupied tiles and regions respect story prerequisites', () => {
  let city = E.newGame();
  assert.equal(W.decorate(city,...city.positions.hall,'tree'),null);
  city = W.decorate(city,1,1,'tree');
  assert.equal(E.moveBuilding(city,'hall',1,1),null);
  assert.equal(W.decorate(city,1,1,'tree'),null);
  city = W.decorate(city,1,1,null);
  assert.ok(E.moveBuilding(city,'hall',1,1));
  assert.equal(P.exploreRegion(city),null);
  city.levels.hall = 3;
  city.land = 1;
  city.progress.xp = 100;
  city = P.exploreRegion(city);
  assert.equal(city.progress.regions,1);
  assert.equal(P.exploreRegion(city),null);
  assert.ok(E.validSave(city));
});

test('V90 quest counts and claim flags survive the expanded quest catalog', () => {
  const city=E.newGame();
  const now=Date.now();
  for(let i=0;i<3;i++) P.recordProgress(city,'harvest',now);
  const prior=P.claimRecurring(city,'daily-harvest',now);
  for(const key of ['daily','weekly']) prior.progress[key].counts.length=3;
  const migrated=E.migrateSave(prior,now);
  assert.equal(P.claimRecurring(migrated,'daily-harvest',now),null);
  P.recordProgress(migrated,'repair',now);
  assert.equal(P.recurringQuests(migrated,now).find(q=>q.id==='daily-repair').count,1);
  assert.ok(E.validSave(migrated));
});

test('delta protection choices permanently change city or regional production', () => {
  const city=E.newGame();
  city.levels.hall=8;
  city.levels.water=2;
  city.levels.stone=1;
  city.land=2;
  city.progress.regions=2;
  city.progress.xp=300;
  const choice=P.chooseDeltaPlan(city,'drainage');
  assert.equal(E.city(choice).water,E.city(city).water+6);
  assert.equal(E.production(choice,'stone').yield,E.production(city,'stone').yield+2);
  assert.equal(P.chooseDeltaPlan(choice,'wetland'),null);
  assert.equal(P.claimLevelReward(choice,6),null);
  const rewarded=P.claimLevelReward(choice,2);
  assert.equal(P.claimLevelReward(rewarded,2),null);
  assert.ok(E.validSave(rewarded));
});
