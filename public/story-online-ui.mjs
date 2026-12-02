export function setupStoryOnline({ T, current, restore, buildingName,bridgeReady,openBridge }) {
  const ui = id => document.getElementById(id);
  const controls = ['cloudWrite', 'cloudRead', 'cloudCompare', 'cloudAuto', 'cloudPublish', 'cloudHide', 'cloudFriends', 'allianceList'].map(ui);
  let revision = 0;
  let ownerToken;
  let pending = false;
  let lastSaved;
  let cloudSnapshot;
  let linkGeneration=0;
  const auto=ui('cloudAuto');
  auto.checked=false;
  const fingerprint=save=>{
    const { checkpoint, ...progress }=save.progress??{};
    return JSON.stringify({...save,progress});
  };
  function renderSummary(){
    const host=ui('cloudComparison');
    host.replaceChildren();
    if(!cloudSnapshot)return;
    const local=current();
    const line=(label,save)=>label+' · '+T('Gün ','Day ')+save.day+' · '+T('Belediye ','Town hall ')+save.levels.hall+
      ' · '+save.coins+' 🪙 · '+(save.progress?.xp??0)+' XP';
    for(const info of [
      line(T('Bu cihaz','This device'),local),
      cloudSnapshot.save?line(T('Bulut','Cloud'),cloudSnapshot.save):T('Bulut yedeği yok.','No cloud backup.'),
      cloudSnapshot.updated_at?T('Son bulut yedeği ','Last cloud backup ')+new Date(cloudSnapshot.updated_at).toLocaleString(T('tr-TR','en-GB')):null,
    ].filter(Boolean)){
      const p=document.createElement('p');p.textContent=info;host.append(p);
    }
  }
  function unlink(){
    linkGeneration++;
    revision=0;
    lastSaved=undefined;
    cloudSnapshot=undefined;
    auto.checked=false;
    renderSummary();
  }
  function token() {
    try { return JSON.parse(localStorage.getItem('ulukent-v20-profile'))?.token; }
    catch { return null; }
  }
  async function send(profileToken, action, fields) {
    const response = await fetch('/api/story-cloud', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileToken, action, ...fields }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'unavailable');
    if (token() !== profileToken) throw Error('profile_required');
    return data;
  }
  function status(tr, en) { ui('cloudStatus').textContent = T(tr, en); }
  async function run(fn, messageId='cloudStatus') {
    const status=(tr,en)=>{ui(messageId).textContent=T(tr,en);};
    if (pending) return;
    const profileToken = token();
    if (!profileToken) {
      status('Ana oyundan profil oluştur veya mevcut profilini kurtar.', 'Create or recover your profile in the main game.');
      return;
    }
    if (ownerToken !== profileToken) {
      ownerToken = profileToken;
      unlink();
      ui('cloudCities').replaceChildren();
      ui('allianceRows').replaceChildren();ui('aidRows').replaceChildren();
    }
    pending = true;
    for (const button of controls) button.disabled = true;
    try { await fn((action, fields) => send(profileToken, action, fields)); }
    catch (err) {
      if (err.message === 'revision_conflict') {
        auto.checked=false;
        status('Başka bir yedek var veya sürümü değişti. Yerel şehrini JSON olarak dışa aktarabilir ve ardından bulut kaydını yükleyebilirsin.',
          'A cloud backup already exists or its revision changed. You can export your local city as JSON before loading the cloud backup.');
      } else if (err.message === 'profile_required') {
        status('Ana oyundan profilini yeniden aç.', 'Reopen your profile in the main game.');
      } else if (err.message === 'backup_required') {
        status('Önce buluta bir yedek kaydet.', 'Save a cloud backup first.');
      } else if (err.message.startsWith('aid_')||err.message==='alliance_unavailable') {status('Yardım kullanılamıyor: günlük sınır, geçerli müttefik veya aktif iş gerekiyor.','Aid unavailable: daily limit, active ally or active job required.');
      } else if (err.message.startsWith('weekly_')) {
        status('Yarışma ilerlemesi değişti. Yarışmayı yeniden aç.', 'Competition progress changed. Reopen the competition.');
      } else if (err.message.startsWith('market_')) {
        const errors={
          market_funds:['Pazar kredisi yetersiz.','Not enough market credits.'],
          market_not_ready:['Üretim henüz hazır değil.','Production is not ready.'],
          market_unavailable:['İlan artık kullanılamıyor. Pazarı yenile.','This listing is unavailable. Refresh the market.'],
          market_stock:['Satış için stok yetersiz.','Not enough stock for this listing.'],
          market_busy:['Önce devam eden üretimi topla.','Collect your current production first.'],
          market_limit:['En fazla beş aktif ilan açabilirsin.','You can have up to five active listings.'],
          market_capacity:['Çevrimiçi stok veya kredi sınırına ulaşıldı.','The online stock or credit limit has been reached.'],
        };
        status(...(errors[err.message]??['Pazar işlemi tamamlanamadı.','The market request could not be completed.']));
      } else if (err.message.startsWith('bridge_')) {
        const errors={bridge_stone:['Çevrimiçi pazar stokunda 4 taş gerekli.','Four stone from your online market stock is required.'],
          bridge_road:['Ulaşım merkezini 2. seviyeye yükselt ve buluta yedekle.','Upgrade the transport hub to level 2 and back up to the cloud.'],
          bridge_role:['Taş ve yol görevlerini iki farklı müttefik yapmalı.','Two different allies must supply stone and complete the road.']};
        status(...errors[err.message]);
      } else status('Bulut işlemi tamamlanamadı.', 'The cloud request could not be completed.');
    } finally {
      pending = false;
      for (const button of controls) button.disabled = false;
    }
  }
  async function write(api){
    const save=current(), signature=fingerprint(save);
    const generation=linkGeneration;
    const result = await api('write', { revision, save });
    if(generation!==linkGeneration)return;
    revision = result.revision;
    lastSaved=signature;
    cloudSnapshot={...result,save};
    renderSummary();
    status('Bulut yedeği kaydedildi.', 'Cloud backup saved.');
  }
  ui('cloudWrite').onclick = () => run(write);
  ui('cloudCompare').onclick = () => run(async api=>{
    cloudSnapshot=await api('read');
    renderSummary();
  });
  ui('cloudRead').onclick = () => run(async api => {
    const snapshot = await api('read');
    cloudSnapshot=snapshot;
    renderSummary();
    if (!snapshot.save) {
      status('Bulut yedeği bulunamadı.', 'No cloud backup found.');
      return;
    }
    if (!confirm(T('Bu cihazdaki şehri bulut yedeğiyle değiştir?', 'Replace the city on this device with the cloud backup?'))) return;
    restore(snapshot.save);
    revision = snapshot.revision;
    lastSaved=fingerprint(current());
    renderSummary();
    status('Bulut yedeği yüklendi.', 'Cloud backup restored.');
  });
  auto.onchange=()=>{
    if(auto.checked&&(!lastSaved||token()!==ownerToken)){
      auto.checked=false;
      status('Otomatik yedek için önce bu oturumda kaydet veya buluttan geri yükle.','To enable auto-backup, save or restore once in this session.');
    }
  };
  setInterval(()=>{
    if(!document.hidden&&auto.checked&&lastSaved&&token()===ownerToken&&fingerprint(current())!==lastSaved)void run(write);
  },120_000);
  async function syncReward(api,action,fields){
    if(!revision||!lastSaved||fingerprint(current())!==lastSaved)throw Error('backup_required');
    const original=fingerprint(current()),generation=linkGeneration;
    const result=await api(action,{...fields,revision});
    if(generation!==linkGeneration)return false;
    cloudSnapshot=result;
    if(fingerprint(current())!==original){auto.checked=false;renderSummary();throw Error('revision_conflict');}
    restore(result.save);revision=result.revision;lastSaved=fingerprint(current());renderSummary();return true;
  }
  async function listAid(api){
    const {offers}=await api('aid-list'),host=ui('aidRows');host.replaceChildren();
    if(!offers.length){host.textContent=T('Bekleyen müttefik yardımı yok.','No pending ally aid.');return;}
    for(const offer of offers){
      const row=document.createElement('div');row.className='item';
      const label=document.createElement('p');label.textContent=offer.name+' · '+(offer.kind==='construction'?T('İnşaat yardımı','Construction aid'):T('Üretim yardımı','Production aid'));row.append(label);
      const s=current(),jobs=offer.kind==='construction'?s.jobs.map(j=>[j.id,j]):Object.entries(s.crops);
      for(const [id,j] of jobs.filter(([,j])=>j.readyAt>Date.now())){
        const b=document.createElement('button');b.type='button';b.textContent=T('Yardımı kullan: ','Use aid: ')+buildingName(id);
        b.onclick=()=>run(async request=>{if(await syncReward(request,'aid-claim',{other:offer.sender,kind:offer.kind,job:id})){await listAid(request);status('Yardım kullanıldı.','Aid applied.');}});
        row.append(b);
      }
      host.append(row);
    }
  }
  ui('aidList').onclick=()=>run(listAid);
  function setVisits(enabled) {
    return run(async api => {
      await api('visibility', { enabled });
      if (enabled) status('Şehir düzeni, sosyal özellikleri açık olan onaylı arkadaşlarınla paylaşılıyor.',
        'City layout is shared with accepted friends who have social features enabled.');
      else status('Şehir paylaşımı kapatıldı.', 'City sharing turned off.');
    });
  }
  ui('cloudPublish').onclick = () => setVisits(true);
  ui('cloudHide').onclick = () => setVisits(false);
  ui('cloudFriends').onclick = () => run(async api => {
    const { cities } = await api('friends');
    const host = ui('cloudCities');
    host.replaceChildren();
    for (const city of cities) {
      const card = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = city.name;
      card.append(title);
      const map = document.createElement('div');
      map.className = 'visit-map';
      for (const building of city.buildings) {
        const tile = document.createElement('span');
        tile.style.gridColumn = building.at[0];
        tile.style.gridRow = building.at[1] + 1;
        tile.textContent = building.level;
        tile.title = buildingName(building.id) + ' · ' + building.level;
        tile.setAttribute('aria-label', tile.title);
        map.append(tile);
      }
      card.append(map);
      host.append(card);
    }
    if (cities.length) status('Ziyaret edilebilen arkadaş şehirleri.', 'Friend cities available to visit.');
    else status('Paylaşılan arkadaş şehri bulunamadı.', 'No friends have shared a city.');
  });
  async function showAlliances(api) {
    const { friends } = await api('alliances');
    const host = ui('allianceRows');
    host.replaceChildren();
    if (!friends.length) status('İttifak için ana oyundan arkadaş ekle.', 'Add a friend in the main game to form an alliance.');
    else status('Belediye ittifakları', 'Municipal alliances');
    for (const friend of friends) {
      const row = document.createElement('div');
      row.className = 'item';
      const label = document.createElement('p');
      const names = { none: '', outgoing: T('Davet gönderildi','Invitation sent'),
        incoming: T('İttifak daveti geldi','Alliance invitation'), accepted: T('Müttefik','Ally') };
      label.textContent = [friend.name, names[friend.state]].filter(Boolean).join(' · ');
      row.append(label);
      function control(action, tr, en) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = T(tr, en);
        b.onclick = () => run(async request => {
          await request(action, { other: friend.id });
          await showAlliances(request);
        });
        row.append(b);
      }
      if (friend.state === 'none') control('invite', 'İttifaka davet et', 'Invite to alliance');
      else {
        if (friend.state === 'incoming') control('accept', 'Kabul et', 'Accept');
        if (friend.state === 'accepted') control('leave', 'İttifaktan ayrıl', 'Leave alliance');
        else control('leave', 'Daveti kapat', 'Dismiss invitation');
      }
      if (friend.state === 'accepted'){
        const shared=document.createElement('a');shared.className='shared-city-link';shared.href='/story?shared='+encodeURIComponent(friend.id)+'&lang='+T('tr','en');shared.textContent=T('🤝 Birlikte hikâye oyna','🤝 Play shared story');row.append(shared);
        const hint=document.createElement('p');hint.className='caption';hint.textContent=T('Aynı şehirde üretim, inşaat, siparişler, afetler ve görevler. İki oyuncunun ayrı ortak kaydı.','Produce, build, deliver orders and solve hazards together in a separate two-player save.');row.append(hint);
        for(const kind of ['production','construction']){const b=document.createElement('button');b.type='button';b.textContent=kind==='production'?T('Üretim yardımı gönder','Send production aid'):T('İnşaat yardımı gönder','Send construction aid');b.onclick=()=>run(async request=>{await request('aid-offer',{other:friend.id,kind});status('Yardım gönderildi.','Aid sent.');});row.append(b);}
        const project=document.createElement('div');
        const open=document.createElement('button');
        open.type='button';
        open.textContent=T('Haftalık ortak proje','Weekly joint project');
        async function showProject(request, action){
          const data=await request(action,{other:friend.id});
          const title=document.createElement('p');
          title.textContent=(data.kind==='flood'?T('Taşkın hazırlık toplantısı','Flood readiness meeting'):
            T('Ortak park planlaması','Joint park planning'))+' · '+(Number(data.own)+Number(data.partner))+'/2';
          const btn=document.createElement('button');
          btn.type='button';
          btn.textContent=data.own?T('Katılımın kaydedildi','Participation recorded'):T('Katılımımı onayla','Confirm my participation');
          btn.disabled=data.own;
          btn.onclick=()=>run(api=>showProject(api,'contribute'));
          project.replaceChildren(title,btn);
        }
        open.onclick=()=>run(api=>showProject(api,'project'));
        row.append(open,project);
        const bridge=document.createElement('div'), bridgeButton=document.createElement('button');
        bridgeButton.type='button';
        bridgeButton.textContent=T('Ortak köprü projesi','Joint bridge project');
        async function showBridge(request,action){
          const data=await request(action,{other:friend.id});
          bridge.replaceChildren();
          const details=document.createElement('p');
          details.textContent=T('Köprü · 4 pazar taşı ve seviye 2 bağlantı yolu','Bridge · four market stone and a level 2 road connection')+
            ' · '+(Number(data.stone)+Number(data.road))+'/2';
          bridge.append(details);
          function add(label,fn,disabled){
            const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.onclick=fn;bridge.append(b);
          }
          if(data.complete){
            add(bridgeReady()?T('Köprü şehirde açık','Bridge open in your city'):T('Köprüyü aç','Open the bridge'),()=>{
              openBridge();void run(api=>showBridge(api,'bridge'));
            },bridgeReady());
          }else{
            add(T('Pazardan 4 taş bağışla','Donate four market stone'),()=>{
              if(confirm(T('Çevrimiçi stoktan 4 taş köprüye aktarılsın mı?','Contribute four stone from your online stock?')))
                void run(api=>showBridge(api,'bridge-stone'));
            },data.stone||data.ownRoad);
            add(T('Bağlantı yolunu tamamla','Complete the road connection'),
              ()=>run(api=>showBridge(api,'bridge-road')),data.road||data.ownStone||!data.canRoad);
            if(!data.canRoad){
              const hint=document.createElement('p');
              hint.textContent=T('Yol görevi için ulaşım merkezini 2. seviyeye yükselt ve buluta yedekle.',
                'To complete the road, reach transport hub level 2 and back up to the cloud.');
              bridge.append(hint);
            }
          }
        }
        bridgeButton.onclick=()=>run(api=>showBridge(api,'bridge'));
        row.append(bridgeButton,bridge);
      }
      host.append(row);
    }
  }
  ui('allianceList').onclick = () => run(showAlliances);
  let weekly,weeklyLanguage;
  const sectorLabels={water:['Su','Water'],power:['Enerji','Power'],farm:['Tarım','Farming'],
    nature:['Doğa','Nature'],access:['Ulaşım','Transport'],housing:['Konut','Housing']};
  const hazards={heat:['sıcak hava','heat'],drought:['kuraklık','drought'],power:['elektrik kesintisi','power outage'],
    leak:['su kaçağı','water leak'],pollution:['kirlilik','pollution'],traffic:['trafik','traffic'],
    slope:['heyelan','landslide'],flood:['taşkın','flood'],recession:['ekonomik daralma','recession']};
  async function weeklyRequest(action, fields){
    await run(async api=>{
      weekly=await api(action,fields);
      ui('weeklyStatus').textContent='';
      renderWeekly();
    },'weeklyStatus');
  }
  function renderWeekly(){
    if(!weekly)return;
    const local=T(0,1), host=ui('weeklyBody');
    weeklyLanguage=local;
    const {week,turn,turns,city,score,scenario,nextHazard,leaders,listed,goal,costs}=weekly;
    function append(tag,text){
      const node=document.createElement(tag);node.textContent=text;host.append(node);return node;
    }
    function addButton(text,callback){
      const button=append('button',text);button.type='button';button.onclick=callback;
    }
    host.replaceChildren();
    append('p',goal==='flood'?T('Hedef: Su altyapısı ve doğayla taşkınlara dayanıklı bir şehir kur.',
      'Goal: Build flood resilience through water infrastructure and nature.'):goal==='transit'?
      T('Hedef: Bütçeyi koruyarak ulaşımı iyileştir.','Goal: Improve transport while conserving the budget.'):
      T('Hedef: Dengeli şehir gelişimi.','Goal: Balanced city development.'));
    append('p',(scenario==='dry'?T('Kurak şehir','Dry city'):T('Hızla büyüyen şehir','Growing city'))+
      ' · '+T('Tur ','Round ')+turn+'/'+turns+' · '+T('Bütçe ','Budget ')+city.budget);
    append('p',Object.values(sectorLabels).map((label,index)=>label[local]+' '+city.values[index]).join(' · '));
    if(turn<turns){
      append('p',T('Yaklaşan olay ','Next hazard ')+hazards[nextHazard][local]);
      append('p',T('Bu turda geliştirmek istediğin alanı seç.','Choose the sector to develop this round.'));
      for(const [sector,label] of Object.entries(sectorLabels)){
        addButton(label[local]+(costs?.[sector]?' · +'+costs[sector]+' 🪙':''),()=>weeklyRequest('weekly-play',{week,turn,sector}));
      }
    }else{
      append('p',T('Son puanın ','Final score ')+score+'/100');
      addButton(listed?T('Puanımı listeden kaldır','Remove my score from the leaderboard'):
        T('Profil adımla puanımı yayınla','Publish my score with my profile name'),
        ()=>weeklyRequest('weekly-visibility',{week,listed:!listed}));
    }
    append('h3',T('Haftalık sıralama','Weekly leaderboard'));
    if(!leaders.length)append('p',T('Bu hafta henüz puan yayınlanmadı.','No scores have been published this week.'));
    for(const row of leaders){
      const card=append('details',''), summary=document.createElement('summary');
      summary.textContent=row.place+'. '+row.name+' · '+row.score+'/100';
      card.append(summary);
      if(!row.history.length){
        const p=document.createElement('p');p.textContent=T('Tur geçmişi bulunmuyor.','No round history available.');card.append(p);
      }
      const list=document.createElement('ol');
      for(const step of row.history){
        const item=document.createElement('li');
        item.textContent=T('Tur ','Round ')+step.turn+' · '+sectorLabels[step.sector][local]+' · '+hazards[step.hazard][local]+
          ' · '+T('Bütçe ','Budget ')+step.budget+' · '+step.score+'/100';
        list.append(item);
      }
      if(list.children.length)card.append(list);
    }
  }
  ui('weeklyOpen').onclick=()=>weeklyRequest('weekly');
  let marketData, marketLanguage;
  const marketGoods={wheat:['Buğday','Wheat'],wood:['Kereste','Timber'],stone:['Taş','Stone']};
  function marketRequest(action,fields){
    return run(async api=>{
      marketData=await api(action,fields);
      ui('marketStatus').textContent='';
      drawMarket();
    },'marketStatus');
  }
  function drawMarket(){
    if(!marketData)return;
    const locale=T(0,1),host=ui('marketBody');
    marketLanguage=locale;
    const {account,offers,own,recipes}=marketData;
    host.replaceChildren();
    const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;host.append(node);return node;};
    function control(label,fn){
      const button=text('button',label);button.type='button';button.onclick=fn;return button;
    }
    text('p',T('Pazar kredisi ','Market credits ')+account.credits+' · '+Object.entries(marketGoods)
      .map(([id,label])=>label[locale]+' '+account[id]).join(' · '));
    text('h3',T('Şehre malzeme gönder','Send supplies to city'));
    text('p',T('Önce mevcut şehrini buluta kaydet. Pazardan şehre tek yönlü malzeme aktarılır; yerel ürünler pazara satılamaz.','Back up your current city first. Supplies move one way from market to city; local goods cannot be sold online.'));
    for(const [good,label] of Object.entries(marketGoods)){if(account[good]<=0)continue;const qty=Math.min(5,account[good]);control(T('Şehre gönder: ','Send to city: ')+qty+' '+label[locale],()=>{if(!confirm(T('Pazar stokundan şehrine aktar?','Transfer from market stock to your city?')))return;void run(async request=>{if(await syncReward(request,'supply-deliver',{good,amount:qty})){marketData=await request('market');drawMarket();ui('marketStatus').textContent=T('Malzeme şehrine ulaştı.','Supplies delivered to your city.');}},'marketStatus');});}
    if(account.job){
      text('p',T('Üretim ','Producing ')+marketGoods[account.job][locale]+' · '+
        new Date(account.ready_at).toLocaleTimeString(T('tr-TR','en-GB')));
      control(T('Üretimi topla','Collect production'),()=>marketRequest('market-collect'));
    }else{
      for(const [id,recipe] of Object.entries(recipes)){
        control(T('Üret','Produce')+' · '+marketGoods[id][locale]+' · '+recipe.seconds+T(' sn','s'),
          ()=>marketRequest('market-produce',{good:id}));
      }
    }
    text('h3',T('Satış ilanı','Sell goods'));
    const select=document.createElement('select');
    select.setAttribute('aria-label',T('Satılacak ürün','Good to sell'));
    for(const [id,name] of Object.entries(marketGoods)){
      const option=document.createElement('option');option.value=id;option.textContent=name[locale];select.append(option);
    }
    host.append(select);
    function number(label,max){
      const input=document.createElement('input');input.type='number';input.min='1';input.max=String(max);input.value='1';
      const field=text('label',label+' ');field.append(input);return input;
    }
    const amount=number(T('Adet','Quantity'),25), price=number(T('Birim fiyat','Unit price'),100);
    control(T('Profil adımla ilana ver','List with my profile name'),()=>{
      if(!amount.reportValidity()||!price.reportValidity())return;
      marketRequest('market-sell',{good:select.value,amount:amount.valueAsNumber,price:price.valueAsNumber});
    });
    const offerLabel=offer=>offer.amount+' '+marketGoods[offer.good][locale]+' · '+(offer.amount*offer.price)+' '+T('kredi','credits');
    if(own.length)text('h3',T('İlanlarım','My listings'));
    for(const offer of own)control(T('İptal et','Cancel')+' · '+offerLabel(offer),()=>marketRequest('market-cancel',{offer:offer.id}));
    text('h3',T('Oyuncu ilanları','Player listings'));
    if(!offers.length)text('p',T('Satın alınabilecek ilan yok.','No listings available to buy.'));
    for(const offer of offers){
      control(T('Satın al','Buy')+' · '+offerLabel(offer)+' · '+offer.name,()=>{
        if(confirm(T('Bu ilanı satın al?','Buy this listing?')+' '+offerLabel(offer)))
          marketRequest('market-buy',{offer:offer.id});
      });
    }
  }
  ui('marketOpen').onclick=()=>marketRequest('market');
  window.addEventListener('storage', event => {
    if (event.key !== 'ulukent-v20-profile') return;
    unlink();
    ui('cloudCities').replaceChildren();
    ui('allianceRows').replaceChildren();ui('aidRows').replaceChildren();
    ui('cloudStatus').textContent = '';
    weekly=undefined;
    ui('weeklyBody').replaceChildren();
    ui('weeklyStatus').textContent='';
    marketData=undefined;
    ui('marketBody').replaceChildren();
    ui('marketStatus').textContent='';
  });
  function localize(){
    for (const [id, tr, en] of [
      ['cloudTitle', 'Bulut yedeği ve ziyaretler', 'Cloud backup and visits'],
      ['cloudWrite', 'Buluta kaydet', 'Back up to cloud'],
      ['cloudRead', 'Buluttan geri yükle', 'Restore from cloud'],
      ['cloudCompare','Kayıtları karşılaştır','Compare saves'],
      ['cloudAutoLabel','Bu oturumda otomatik bulut yedeği','Auto-back up during this session'],
      ['cloudPublish', 'Şehir düzenini arkadaşlarla paylaş', 'Share city layout with friends'],
      ['cloudHide', 'Şehir paylaşımını kapat', 'Turn off city sharing'],
      ['cloudFriends', 'Arkadaş şehirlerini göster', 'Show friend cities'],
      ['allianceTitle', 'Belediye ittifakları', 'Municipal alliances'],
      ['allianceList', 'Arkadaşlarla hikâye / ittifaklar', 'Shared story / alliances'],['aidList','Gelen müttefik yardımları','Incoming ally aid'],
      ['weeklyTitle','Haftalık şehir geliştirme yarışması','Weekly city development competition'],
      ['weeklyNote','Herkes aynı senaryoda beş karar verir. Sonraki yarışma ',
        'Everyone makes five decisions in the same scenario. Next competition '],
      ['weeklyOpen','Yarışmayı aç','Open competition'],
      ['weeklyPractice','Yarışma antrenmanı','Practice the competition'],
      ['marketTitle','Oyuncu pazarı','Player market'],
      ['marketNote','Pazar stokundan buluta kaydedilmiş şehrine malzeme gönderebilirsin. Yerel stok online ekonomiye geri aktarılamaz.',
        'Send market supplies to your backed-up city. Local inventory cannot move back into the online economy.'],
      ['marketOpen','Pazarı aç veya yenile','Open or refresh market'],
    ]) ui(id).textContent = T(tr, en);
    renderSummary();
    const now=Date.now();
    const week=Math.floor((Math.floor(now/86_400_000)+3)/7);
    const resetAt=new Date(((week+1)*7-3)*86_400_000);
    ui('weeklyNote').textContent+=resetAt.toLocaleString(T('tr-TR','en-GB'),{weekday:'long',hour:'2-digit',minute:'2-digit'});
    if(weeklyLanguage!==T(0,1))renderWeekly();
    if(marketLanguage!==T(0,1))drawMarket();
  }
  return {localize,unlink};
}
