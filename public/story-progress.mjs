const DAY = 86_400_000;
export const MAX_COINS = 1_000_000_000;
const XP = { harvest: 3, complete: 12, order: 10, tech: 15, discovery: 8, rescue: 8, infrastructure: 4, repair: 4 };
const TASKS = [
  ['harvest', ['Üretim partisi topla', 'Collect production batches'], 3, 12],
  ['order', ['Belediye siparişi teslim et', 'Deliver municipal orders'], 2, 8],
  ['complete', ['İnşaat tamamla', 'Complete construction jobs'], 1, 5],
  ['infrastructure', ['Su, enerji veya ulaşım altyapısını geliştir', 'Upgrade water, power or transport infrastructure'], 1, 3],
  ['repair', ['Onarım yap veya bir afeti çöz', 'Repair a building or resolve a hazard'], 1, 3],
  ['tech', ['Bir teknoloji araştır', 'Research a technology'], 1, 2],
];
const bounded = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const period = (now, weekly) => Math.floor((Math.floor(now / DAY) + (weekly ? 3 : 0)) / (weekly ? 7 : 1));
const windowState = id => ({ id, counts: TASKS.map(() => 0), claims: 0 });

export function freshProgress() {
  return { xp: 0, daily: windowState(0), weekly: windowState(0), checkpoint: 0, builds: [], decor: {}, regions: 0, chapter: 0, reservedCrews: 0 };
}

export const playerLevel = xp => 1 + Math.floor(xp / 100);
export function upgradeProgress(p) {
  if (!p) return freshProgress();
  for (const key of ['daily','weekly']) {
    if (p[key].counts.length === 3) p[key].counts.push(0,0,0);
  }
  return p;
}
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
      p[key].counts[index] = Math.min(TASKS[index][weekly ? 3 : 2], (p[key].counts[index] ?? 0) + 1);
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
      target: weekly ? week : daily, count: current.counts[i] ?? 0,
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
export const DELTA_PLANS = {
  wetland: { name:['Sulak alanı koru','Protect the wetland'], effect:['Doğa +6, meyve hasadı +2','Nature +6, fruit yield +2'], cost:35, plot:'wetland' },
  drainage: { name:['Drenaj hattını güçlendir','Strengthen the drainage network'], effect:['Su +6, taş üretimi +2','Water +6, stone yield +2'], cost:35, plot:'water' },
};
export function chooseDeltaPlan(save, id) {
  if (!Object.hasOwn(DELTA_PLANS,id)) return null;
  const plan=DELTA_PLANS[id];
  if (save.progress?.regions !== 2 || save.progress.deltaPlan || save.levels[plan.plot]<2 || save.coins<plan.cost) return null;
  const next=structuredClone(save);
  next.progress.deltaPlan=id;
  next.coins-=plan.cost;
  next.progress.xp=Math.min(MAX_COINS,next.progress.xp+30);
  return next;
}

export const CHAPTERS = [
  { title: ['Pazara giden yol', 'The road to market'], need: ['İlk siparişini teslim et.', 'Deliver your first order.'],
    lines: [['Hasan: Hasat kasaları hazır. Ama ürün pazara ulaşmazsa tarlada kalmış sayılır.', 'Hasan: The crates are packed. The harvest only helps if we get it to market.'], ['Deniz: İlk teslimatı izleyelim. Yol ve depo yatırımını bundan sonra değerlendirebiliriz.', 'Deniz: Let’s follow the first delivery. Then we can decide what the roads and warehouse need.']], ready: s => s.ordersDone >= 1 },
  { title: ['Yağmurdan önce', 'Before the rain'], need: ['Su merkezini 2. seviyeye çıkar.', 'Upgrade the water center to level 2.'],
    lines: [['Deniz: Bir fırtına daha gelmeden drenajı iyileştirmeliyiz. Hangi sokakların su topladığını işaretledim.', 'Deniz: We need better drainage before another storm. I marked the streets where water pools.'], ['Selin: Altyapıyı güçlendirelim, sonra suyun doğal yollarını da inceleyelim.', 'Selin: Let’s upgrade the infrastructure, then see where the water naturally flows.']], ready: s => s.levels.water >= 2 },
  { title: ['Sırtın ötesi', 'Beyond the ridge'], need: ['Kuzey sırtını keşfet.', 'Explore North Ridge.'],
    lines: [['Hasan: Kuzey sırtından şehre bakınca tarla, nehir ve mahalle aynı hikâyenin parçası gibi görünüyor.', 'Hasan: From North Ridge you can see how the fields, river and neighborhoods fit together.'], ['Selin: Gözlemleri kent planına ekleyelim. Bir sonraki keşif bizi deltaya götürecek.', 'Selin: Let’s add our observations to the city plan. Our next expedition will take us to the delta.']], ready: s => (s.progress?.regions ?? 0) >= 1 },
  { title:['Deltada yükselen su','Rising waters in the delta'], need:['Deltayı keşfet ve bir koruma planı uygula.','Explore the delta and put a protection plan in place.'],
    lines:[['Deniz: Kuzeydeki yağmur deltaya ulaşıyor. Bugünkü kararımız sel mevsiminde hangi alanların korunacağını belirleyecek.','Deniz: Rain from the north is reaching the delta. Today’s choice will determine which areas are protected during flood season.'],
      ['Selin: Sulak alan suyu tutar ve bahçelere destek olur. Drenaj hattı ise su altyapısını ve taş atölyesini güçlendirir.','Selin: A wetland holds water and supports orchards. Drainage strengthens the water network and the stone yard.']],
    ready:s=>!!s.progress?.deltaPlan },
  { title:['Deltanın yeni dengesi','A new balance in the delta'], need:['Belediye binasını 9. seviyeye yükselt.','Reach town hall level 9.'],
    lines:[['Hasan: Yeni planın etkisini görüyoruz. Şimdi deltadan öğrendiklerimizi şehrin geri kalanına taşıyalım.','Hasan: We can see the results of the new plan. Now let’s take those lessons to the rest of the city.']],
    ready:s=>s.levels.hall>=9 },
  {title:['Mahalle meclisi','Neighborhood council'],need:['Okul ve sağlık merkezini 2. seviyeye yükselt.','Upgrade school and clinic to level 2.'],lines:[['Selin: Mahalle toplantısında aileler okula ve sağlık hizmetine erişimi gündeme getirdi.','Selin: Families raised access to schools and health services at the neighborhood meeting.'],['Deniz: Binaları tamamlamak yetmez; ulaşımın da onları birbirine bağlaması gerekiyor.','Deniz: Buildings alone are not enough; transit must connect them.']],ready:s=>s.levels.school>=2&&s.levels.clinic>=2},
  {title:['Temiz enerji dönüşümü','Clean energy transition'],need:['Rüzgâr santralini kur ve geri dönüşümü 2. seviyeye çıkar.','Build wind power and upgrade recycling to level 2.'],lines:[['Deniz: Artan tüketim, şebekeyi zorluyor. Yeni üretim ve kaynakların yeniden kullanımı birlikte düşünülmeli.','Deniz: Rising consumption strains the grid. New production and resource reuse must be considered together.'],['Hasan: Tarım toprağını ve doğayı koruyarak bu dönüşümü yapabilir miyiz?','Hasan: Can we make this transition while protecting farmland and nature?']],ready:s=>s.levels.wind>=1&&s.levels.recycle>=2},
  {title:['2050 ortak gelecek','2050 shared future'],need:['Belediyeyi 15. seviyeye çıkar.','Reach town hall level 15.'],lines:[['Selin: Yolculuğumuzun sonuna geldik. Kentin dengesi, seçtiğin yatırımların ve ödünleşimlerin sonucudur.','Selin: Our journey is ending. Your investments and tradeoffs shaped the city.'],['Hasan: Gelecek kuşaklar için tarımı, çevreyi ve altyapıyı birlikte düşünmeye devam et.','Hasan: Keep considering farming, the environment and infrastructure together for future generations.']],ready:s=>s.levels.hall>=15},
];
export const LEVEL_REWARDS = [{level:2,coins:25},{level:4,coins:40},{level:6,coins:60}];
export function claimLevelReward(save, level) {
  const reward=LEVEL_REWARDS.find(item=>item.level===level);
  if (!reward || playerLevel(save.progress?.xp??0)<level || save.progress?.levelRewards?.includes(level)) return null;
  const next=structuredClone(save);
  (next.progress.levelRewards??=[]).push(level);
  next.coins=Math.min(MAX_COINS,next.coins+reward.coins);
  return next;
}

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
  if (p.deltaPlan !== undefined && (!Object.hasOwn(DELTA_PLANS,p.deltaPlan) || p.regions!==2)) return false;
  if (p.levelRewards !== undefined && (!Array.isArray(p.levelRewards) || p.levelRewards.length>LEVEL_REWARDS.length ||
      new Set(p.levelRewards).size!==p.levelRewards.length || p.levelRewards.some(level=>!LEVEL_REWARDS.some(r=>r.level===level)))) return false;
  return [p.daily, p.weekly].every((w, i) => w && bounded(w.id, 100_000_000) &&
    Array.isArray(w.counts) && [3,TASKS.length].includes(w.counts.length) && bounded(w.claims,(1<<w.counts.length)-1) &&
    w.counts.every((count, index) => bounded(count, TASKS[index][i ? 3 : 2])));
}
