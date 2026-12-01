export function setupStoryOnline({ T, current, restore, buildingName }) {
  const ui = id => document.getElementById(id);
  const controls = ['cloudWrite', 'cloudRead', 'cloudPublish', 'cloudHide', 'cloudFriends', 'allianceList'].map(ui);
  let revision = 0;
  let ownerToken;
  let pending = false;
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
  async function run(fn) {
    if (pending) return;
    const profileToken = token();
    if (!profileToken) {
      status('Ana oyundan profil oluştur veya mevcut profilini kurtar.', 'Create or recover your profile in the main game.');
      return;
    }
    if (ownerToken !== profileToken) {
      ownerToken = profileToken;
      revision = 0;
      ui('cloudCities').replaceChildren();
      ui('allianceRows').replaceChildren();
    }
    pending = true;
    for (const button of controls) button.disabled = true;
    try { await fn((action, fields) => send(profileToken, action, fields)); }
    catch (err) {
      if (err.message === 'revision_conflict') {
        status('Başka bir yedek var veya sürümü değişti. Yerel şehrini JSON olarak dışa aktarabilir ve ardından bulut kaydını yükleyebilirsin.',
          'A cloud backup already exists or its revision changed. You can export your local city as JSON before loading the cloud backup.');
      } else if (err.message === 'profile_required') {
        status('Ana oyundan profilini yeniden aç.', 'Reopen your profile in the main game.');
      } else if (err.message === 'backup_required') {
        status('Önce buluta bir yedek kaydet.', 'Save a cloud backup first.');
      } else status('Bulut işlemi tamamlanamadı.', 'The cloud request could not be completed.');
    } finally {
      pending = false;
      for (const button of controls) button.disabled = false;
    }
  }
  ui('cloudWrite').onclick = () => run(async api => {
    const result = await api('write', { revision, save: current() });
    revision = result.revision;
    status('Bulut yedeği kaydedildi.', 'Cloud backup saved.');
  });
  ui('cloudRead').onclick = () => run(async api => {
    const snapshot = await api('read');
    if (!snapshot.save) {
      status('Bulut yedeği bulunamadı.', 'No cloud backup found.');
      return;
    }
    if (!confirm(T('Bu cihazdaki şehri bulut yedeğiyle değiştir?', 'Replace the city on this device with the cloud backup?'))) return;
    restore(snapshot.save);
    revision = snapshot.revision;
    status('Bulut yedeği yüklendi.', 'Cloud backup restored.');
  });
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
      host.append(row);
    }
  }
  ui('allianceList').onclick = () => run(showAlliances);
  window.addEventListener('storage', event => {
    if (event.key !== 'ulukent-v20-profile') return;
    ui('cloudCities').replaceChildren();
    ui('allianceRows').replaceChildren();
    ui('cloudStatus').textContent = '';
  });
  return () => {
    for (const [id, tr, en] of [
      ['cloudTitle', 'Bulut yedeği ve ziyaretler', 'Cloud backup and visits'],
      ['cloudWrite', 'Buluta kaydet', 'Back up to cloud'],
      ['cloudRead', 'Buluttan geri yükle', 'Restore from cloud'],
      ['cloudPublish', 'Şehir düzenini arkadaşlarla paylaş', 'Share city layout with friends'],
      ['cloudHide', 'Şehir paylaşımını kapat', 'Turn off city sharing'],
      ['cloudFriends', 'Arkadaş şehirlerini göster', 'Show friend cities'],
      ['allianceTitle', 'Belediye ittifakları', 'Municipal alliances'],
      ['allianceList', 'İttifakları yönet', 'Manage alliances'],
    ]) ui(id).textContent = T(tr, en);
  };
}
