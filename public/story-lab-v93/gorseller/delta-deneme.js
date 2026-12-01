(() => {
  'use strict';

  const territories = {
    garden: {name:'Bostan', need:3, recovery:'Mahalleye ürün ulaştır', outcome:'Bahçe ekibi mahsulü ayırdı ve güvenli depoya taşıdı.'},
    crossing: {name:'Geçit', need:3, recovery:'Geçidi onar', outcome:'Yol ekibi taş geçidi yeniden açtı.'},
    bank: {name:'Kıyı', need:3, recovery:'Kıyıyı temizle', outcome:'Komşular kıyıdaki su birikintilerini ve atıkları temizledi.'},
  };
  const projects = {
    wetlands: {label:'Sulak alanı koru', price:23, intro:'Bostan +3, kıyı +1', protect:{garden:3,bank:1}},
    drainage: {label:'Drenaj hattı aç', price:22, intro:'Geçit +3, kıyı +1', protect:{crossing:3,bank:1}},
    neighbors: {label:'Mahalle ekibini hazırla', price:14, intro:'Kıyı +3, bostan +1', protect:{bank:3,garden:1}},
  };
  const backgrounds = {
    new: {protection:{}, dialogue:'Selin: Üç noktaya dikkat et. Yağmur suyunun bir kısmı bostandan akacak, en alçak geçit de zorlanabilir.'},
    hasan: {protection:{bank:2}, dialogue:'Hasan: Sulama desteğini unutmadık. Komşular kıyıya kum torbası koydu. Böylece kıyı +2 hazırlıkla başlıyor.'},
    drain: {protection:{crossing:3}, dialogue:'Deniz: Geçidin drenajı önceki projede tamamlandı. Geçit +3 hazırlıkla başlıyor, bütçeyi diğer noktalara ayırabilirsin.'},
  };
  const byId = id => document.getElementById(id);
  const ui = Object.fromEntries([
    'day-label','budget','history','dialogue','actions','sim-announcement','reset','sim-map','map-caption','map-legend',
  ].map(id=>[id,byId(id)]));
  function createState(background = 'new') {
    return {
      background, decisions:[], money:45, protection:{garden:0,crossing:0,bank:0,...backgrounds[background].protection},
      stage:'preparation', affected:[], repaired:[], message:'',
    };
  }
  let state = createState();

  function getStatus(id) {
    if (state.affected.includes(id)) {
      return state.repaired.includes(id) ? ['repaired','Onarıldı'] : ['flooded','Taşkından etkilendi'];
    }
    if (state.protection[id]>=territories[id].need) return ['safe','Koruma yeterli'];
    return ['risk','Hazırlık '+state.protection[id]+'/'+territories[id].need];
  }

  function actionButton(label, amount, detail, click, disabled = false, top = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sim-action' + (top ? ' emphasis' : '');
    button.disabled = disabled;
    const title = document.createElement('span');
    title.textContent = label;
    const price = document.createElement('span');
    price.className = 'amount';
    price.textContent = amount;
    const description = document.createElement('small');
    description.textContent = detail;
    button.append(title,price,description);
    button.addEventListener('click',click);
    return button;
  }

  function decide(id) {
    if (state.stage!=='preparation') return;
    const project=projects[id];
    if (project && (state.decisions.includes(id) || project.price>state.money)) return;
    if (project) {
      state.money-=project.price;
      for (const [place,change] of Object.entries(project.protect)) state.protection[place]+=change;
    }
    state.decisions.push(id);
    state.message=project ? project.label+' uygulandı.' : 'Hazırlık bütçesi korundu.';
    if (state.decisions.length===3) {
      state.affected=Object.keys(territories).filter(place=>state.protection[place]<territories[place].need);
      state.stage='storm';
      state.message='Yağmur geldi. Mahalle durumları haritada güncellendi.';
    }
    render(true);
  }

  function startRecovery() {
    if (state.stage!=='storm') return;
    state.stage=state.affected.length?'recovery':'complete';
    state.message = state.affected.length ? 'Toparlanma çalışmaları başladı.' : 'Selin kıyı denetimini tamamladı.';
    render(true);
  }

  function repair(id) {
    if (state.stage!=='recovery'||!state.affected.includes(id)||state.repaired.includes(id)) return;
    state.repaired.push(id);
    state.message=territories[id].outcome;
    if (state.repaired.length===state.affected.length) state.stage='complete';
    render(true);
  }

  function render(moveFocus = false) {
    const preparing=state.stage==='preparation';
    const stageLabels={storm:'Yağmur geldi',recovery:'Toparlanma',complete:'Mahalle yeniden açık'};
    ui['day-label'].textContent=preparing?(state.decisions.length+1)+'. gün':stageLabels[state.stage];
    ui.budget.textContent=state.money+' altın';
    ui.history.disabled=!preparing||state.decisions.length>0;
    ui['sim-map'].dataset.phase=state.stage;
    ui['map-caption'].textContent=preparing?'Yağmur öncesi · üç risk noktası':state.stage==='complete'?'Mahalle yeniden açık':'Yağmur sonrası · mahalle durumu';
    ui['map-legend'].replaceChildren();
    for(const [id,place] of Object.entries(territories)){
      const [status,label]=getStatus(id);
      byId('pin-'+id).dataset.state=status;
      const item=document.createElement('li');
      const name=document.createElement('strong');
      name.textContent=place.name;
      const description=document.createElement('span');
      description.textContent=label;
      item.append(name,description);
      ui['map-legend'].append(item);
    }

    ui.actions.replaceChildren();
    if(preparing){
      ui.dialogue.textContent=state.decisions.length===0?backgrounds[state.background].dialogue:
        'Deniz: Hazırlık 3’e vardığında bölge güvende. Kalan '+(3-state.decisions.length)+' günde önceliğini seç.';
      for(const [id,p] of Object.entries(projects)){
        const enabled=state.money>=p.price&&!state.decisions.includes(id);
        const cost=state.decisions.includes(id)?'Uygulandı':p.price+' altın';
        ui.actions.append(actionButton(p.label,cost,p.intro,()=>decide(id),!enabled));
      }
      ui.actions.append(actionButton('Günü bitir','','Yeni yatırım yapmadan sonraki güne geç.',()=>decide('wait'),false,true));
    } else if(state.stage==='storm'){
      const names=state.affected.map(id=>territories[id].name.toLocaleLowerCase('tr'));
      ui.dialogue.textContent=names.length?'Selin: Su şu noktalara ulaştı: '+names.join(', ')+'. Haritada hangi hazırlığın eksik kaldığını inceleyip toparlanmaya geç.':
        'Selin: Üç nokta da korundu. Ekip yarın kıyıyı denetleyecek.';
      ui.actions.append(actionButton('Ertesi güne geç','',state.affected.length?'Etkilenen bölgeler için görevleri aç.':'Kıyı denetimini tamamla.',startRecovery,false,true));
    } else if(state.stage==='recovery'){
      ui.dialogue.textContent='Hasan: Etkilenen her noktada farklı bir iş var. Hangi ekibin önce harekete geçeceğini seç.';
      for (const id of state.affected) {
        const place=territories[id], done=state.repaired.includes(id);
        ui.actions.append(actionButton(place.recovery,done?'Tamamlandı':'',place.name,()=>repair(id),done));
      }
    } else {
      const protectedCount=Object.keys(territories).length-state.affected.length;
      ui.dialogue.textContent='Selin: Yağmurda '+protectedCount+'/3 nokta korundu. '+(state.affected.length?
        'Etkilenen '+state.affected.length+' noktada işler tamamlandı.':'Mahallede onarım gerekmedi.');
    }
    ui['sim-announcement'].textContent=state.message;
    if(moveFocus) {
      ui['day-label'].tabIndex=-1;
      ui['day-label'].focus({preventScroll:true});
    }
  }

  ui.history.addEventListener('change',()=>{
    if(state.decisions.length===0&&Object.hasOwn(backgrounds,ui.history.value)){
      state=createState(ui.history.value);
      render();
    }
  });
  ui.reset.addEventListener('click',()=>{
    state=createState(Object.hasOwn(backgrounds,ui.history.value)?ui.history.value:'new');
    render(true);
  });
  render();
})();
