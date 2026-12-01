const DAY = 86_400_000;
export const MAX_COINS = 1_000_000_000;
const XP = { harvest: 3, complete: 12, order: 10, tech: 15, discovery: 8, rescue: 8 };
const TASKS = [
  ['harvest', ['Üretim partisi topla', 'Collect production batches'], 3, 12],
  ['order', ['Belediye siparişi teslim et', 'Deliver municipal orders'], 2, 8],
  ['complete', ['İnşaat tamamla', 'Complete construction jobs'], 1, 5],
];
const bounded = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const period = (now, weekly) => Math.floor((Math.floor(now / DAY) + (weekly ? 3 : 0)) / (weekly ? 7 : 1));
const windowState = id => ({ id, counts: [0, 0, 0], claims: 0 });

export function freshProgress() {
  return { xp: 0, daily: windowState(0), weekly: windowState(0), checkpoint: 0, builds: [], decor: {}, regions: 0, chapter: 0, reservedCrews: 0 };
}

export const playerLevel = xp => 1 + Math.floor(xp / 100);
export function recordProgress(save, event, now = Date.now()) {
  if (!Object.hasOwn(XP, event)) return;
  const p = save.progress ??= freshProgress();
  p.xp = Math.min(MAX_COINS, p.xp + XP[event]);
  const index = TASKS.findIndex(task => task[0] === event);
  if (index === -1) return;
  for (const weekly of [false, true]) {
    const key = weekly ? 'weekly' : 'daily';
    const id = period(now, weekly);
    if (p[key].id < id) p[key] = windowState(id);
    if (p[key].id === id) {
      p[key].counts[index] = Math.min(TASKS[index][weekly ? 3 : 2], p[key].counts[index] + 1);
    }
  }
}

export function recurringQuests(save, now = Date.now()) {
  const p = save.progress ?? freshProgress();
  return [false, true].flatMap(weekly => {
    const cadence = weekly ? 'weekly' : 'daily';
    const current = p[cadence].id === period(now, weekly) ? p[cadence] : windowState(-1);
    return TASKS.map(([event, label, daily, week], i) => ({
      id: cadence + '-' + event, cadence, index: i, label,
      target: weekly ? week : daily, count: current.counts[i],
      claimed: !!(current.claims & (1 << i)), coins: weekly ? 35 : 10, xp: weekly ? 40 : 15,
    }));
  });
}

export function claimRecurring(save, id, now = Date.now()) {
  const q = recurringQuests(save, now).find(task => task.id === id);
  if (!q || q.claimed || q.count < q.target) return null;
  const next = structuredClone(save);
  next.progress[q.cadence].claims |= 1 << q.index;
  next.progress.xp = Math.min(MAX_COINS, next.progress.xp + q.xp);
  next.coins = Math.min(MAX_COINS, next.coins + q.coins);
  return next;
}

export const DECOR = { tree: ['Ağaç', 'Tree', '🌳'], fountain: ['Çeşme', 'Fountain', '⛲'], flowers: ['Çiçeklik', 'Flower bed', '🌷'] };
export const REGIONS = [
  { name: ['Kuzey sırtı', 'North Ridge'], story: ['Deniz: Sırttaki gözlem noktası, yağmur suyunun vadiye nasıl aktığını gösteriyor.', 'Deniz: From the ridge we can see how stormwater drains into the valley.'], at: [9, 3], hall: 3, level: 2, land: 1, cost: 35 },
  { name: ['Nehir deltası', 'River Delta'], story: ['Selin: Eski taşkın çizgisini bulduk. Yeni binaları kıyının gerisine planlayalım.', 'Selin: We found the old flood line. Let’s plan new buildings away from the riverbank.'], at: [11, 8], hall: 8, level: 4, land: 2, cost: 70 },
];

export const CHAPTERS = [
  { title: ['Pazara giden yol', 'The road to market'], need: ['İlk siparişini teslim et.', 'Deliver your first order.'],
    lines: [['Hasan: Hasat kasaları hazır. Ama ürün pazara ulaşmazsa tarlada kalmış sayılır.', 'Hasan: The crates are packed. The harvest only helps if we get it to market.'], ['Deniz: İlk teslimatı izleyelim. Yol ve depo yatırımını bundan sonra değerlendirebiliriz.', 'Deniz: Let’s follow the first delivery. Then we can decide what the roads and warehouse need.']], ready: s => s.ordersDone >= 1 },
  { title: ['Yağmurdan önce', 'Before the rain'], need: ['Su merkezini 2. seviyeye çıkar.', 'Upgrade the water center to level 2.'],
    lines: [['Deniz: Bir fırtına daha gelmeden drenajı iyileştirmeliyiz. Hangi sokakların su topladığını işaretledim.', 'Deniz: We need better drainage before another storm. I marked the streets where water pools.'], ['Selin: Altyapıyı güçlendirelim, sonra suyun doğal yollarını da inceleyelim.', 'Selin: Let’s upgrade the infrastructure, then see where the water naturally flows.']], ready: s => s.levels.water >= 2 },
  { title: ['Sırtın ötesi', 'Beyond the ridge'], need: ['Kuzey sırtını keşfet.', 'Explore North Ridge.'],
    lines: [['Hasan: Kuzey sırtından şehre bakınca tarla, nehir ve mahalle aynı hikâyenin parçası gibi görünüyor.', 'Hasan: From North Ridge you can see how the fields, river and neighborhoods fit together.'], ['Selin: Gözlemleri kent planına ekleyelim. Bir sonraki keşif bizi deltaya götürecek.', 'Selin: Let’s add our observations to the city plan. Our next expedition will take us to the delta.']], ready: s => (s.progress?.regions ?? 0) >= 1 },
];

export function finishChapter(save) {
  const chapter = save.progress?.chapter ?? 0;
  if (!CHAPTERS[chapter]?.ready(save)) return null;
  const next = structuredClone(save);
  const p = next.progress ??= freshProgress();
  p.chapter++;
  p.xp = Math.min(MAX_COINS, p.xp + 35);
  return next;
}

export function exploreRegion(save) {
  const count = save.progress?.regions ?? 0;
  const region = REGIONS[count];
  if (!region || save.land < region.land || save.levels.hall < region.hall ||
      playerLevel(save.progress?.xp ?? 0) < region.level || save.coins < region.cost) return null;
  const next = structuredClone(save);
  next.coins -= region.cost;
  const p = next.progress ??= freshProgress();
  p.regions++;
  p.xp = Math.min(MAX_COINS, p.xp + 25);
  return next;
}

export function validProgress(p, save, knownPlot, crews) {
  if (!p || !bounded(p.xp, MAX_COINS) || !bounded(p.checkpoint, Number.MAX_SAFE_INTEGER) ||
      !bounded(p.regions, REGIONS.length) || !bounded(p.chapter, CHAPTERS.length) ||
      !bounded(p.reservedCrews, crews - 1) || !Array.isArray(p.builds) || p.builds.length > 3 ||
      new Set(p.builds.map(j => j?.id)).size !== p.builds.length ||
      p.builds.some(j => !knownPlot(j?.id) || save.jobs.some(active => active.id === j.id) ||
        save.crops[j.id] || !j.cost || !bounded(j.cost.coins, 10000) ||
        !bounded(j.cost.wood, 10) || !bounded(j.cost.stone, 10))) return false;
  if (!p.decor || Array.isArray(p.decor) || typeof p.decor !== 'object' || Object.keys(p.decor).length > 20) return false;
  const occupied = new Set(Object.values(save.positions).map(at => at.join(',')));
  if (Object.entries(p.decor).some(([key, type]) => !/^(?:[1-9]|10|11),(?:[0-9]|10)$/.test(key) ||
      !Object.hasOwn(DECOR, type) || occupied.has(key))) return false;
  return [p.daily, p.weekly].every((w, i) => w && bounded(w.id, 100_000_000) &&
    bounded(w.claims, 7) && Array.isArray(w.counts) && w.counts.length === TASKS.length &&
    w.counts.every((count, index) => bounded(count, TASKS[index][i ? 3 : 2])));
}
