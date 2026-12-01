import { buildStatus, buildSeconds, capacity, cost, crews, dailyIncome, harvest, PLOTS, plotZone, tickReal } from './story-engine.mjs';
import { DECOR, freshProgress, MAX_COINS } from './story-progress.mjs';

export const constructionCrews = s => crews(s) - (s.progress?.reservedCrews ?? 0);

export function canDispatchBuild(s) {
  const first = s.progress?.builds[0];
  if (!first || s.jobs.length >= constructionCrews(s)) return false;
  const status = buildStatus(s, first.id, true, true);
  return status === 'ok' || status === 'funds';
}

export function dispatchBuilds(s, now) {
  while (canDispatchBuild(s)) {
    const { id } = s.progress.builds.shift();
    s.jobs.push({ id, target: s.levels[id] + 1, due: s.day + 1,
      readyAt: now + buildSeconds(s, id) * 1000 });
  }
}

export function queueBuild(s, id, now = Date.now()) {
  if ((s.progress?.builds.length ?? 0) >= 3 || buildStatus(s, id, true) !== 'ok') return null;
  const next = structuredClone(s);
  const price = cost(next, id);
  next.coins -= price.coins;
  next.goods.wood -= price.wood;
  next.goods.stone -= price.stone;
  (next.progress ??= freshProgress()).builds.push({ id, cost: price });
  dispatchBuilds(next, now);
  return next;
}

export function cancelQueuedBuild(s, id, now = Date.now()) {
  const entry = s.progress?.builds.find(j => j.id === id);
  if (!entry || s.coins + entry.cost.coins > MAX_COINS ||
      ['wood','stone'].some(good => s.goods[good] + entry.cost[good] > capacity(s))) return null;
  const next = structuredClone(s);
  next.progress.builds = next.progress.builds.filter(j => j.id !== id);
  next.coins += entry.cost.coins;
  next.goods.wood += entry.cost.wood;
  next.goods.stone += entry.cost.stone;
  dispatchBuilds(next, now);
  return next;
}

export function assignConstructionCrews(s, count, now = Date.now()) {
  if (!Number.isInteger(count) || count < 1 || count > crews(s) || s.jobs.length > count ||
      count === constructionCrews(s)) return null;
  const next = structuredClone(s);
  (next.progress ??= freshProgress()).reservedCrews = crews(s) - count;
  dispatchBuilds(next, now);
  return next;
}

export function canDecorate(s, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 1 && x <= 11 && y >= 0 && y <= 10 &&
    x !== 6 && y !== 5 && y !== 9 && !(x === 3 && y >= 3 && y <= 8) && plotZone(x,y) <= s.land &&
    !PLOTS.some(p => s.positions[p.id][0] === x && s.positions[p.id][1] === y);
}

export function decorate(s, x, y, type) {
  if (!canDecorate(s, x, y)) return null;
  const tile = x + ',' + y;
  const exists = s.progress?.decor[tile];
  if (type === null ? !exists : exists || !Object.hasOwn(DECOR, type) || s.coins < 5 ||
      Object.keys(s.progress?.decor ?? {}).length >= 20) return null;
  const next = structuredClone(s);
  const p = next.progress ??= freshProgress();
  if (type === null) delete p.decor[tile];
  else { p.decor[tile] = type; next.coins -= 5; }
  return next;
}

export const OFFLINE_HOURS = 8;
export function resumeStory(s, now = Date.now()) {
  let state = structuredClone(s);
  const p = state.progress ??= freshProgress();
  const previous = p.checkpoint;
  p.checkpoint = Math.max(previous, now);
  let coins = 0;
  let goods = 0;
  if (previous > 0 && now - previous >= 300_000) {
    const hours = Math.min(OFFLINE_HOURS, Math.floor((now - previous) / 3_600_000));
    const cutoff = Math.min(now, previous + OFFLINE_HOURS * 3_600_000);
    coins = Math.min(MAX_COINS - state.coins, hours * Math.min(6, dailyIncome(state).net));
    state.coins += coins;
    for (const { id } of PLOTS) {
      for (let batch = 0; batch < 2; batch++) {
        const work = state.crops[id];
        if (work?.readyAt == null || work.readyAt > cutoff) break;
        const collected = harvest(state, id, Math.max(previous, work.readyAt));
        if (!collected) break;
        goods += collected.goods[work.good] - state.goods[work.good];
        state = collected;
      }
    }
  }
  return { state: tickReal(state, now), coins, goods };
}
