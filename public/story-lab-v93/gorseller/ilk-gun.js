(() => {
  'use strict';

  const byId=id=>document.getElementById('first-'+id);
  const parts=Object.fromEntries(['coins','map','map-status','tile','goal','info','stock','actions','feedback','reset'].map(id=>[id,byId(id)]));
  const initial=()=>({coins:125,wheat:8,stage:'initial',crop:0,collected:false,decision:null,feedback:''});
  let state=initial();
  let clock=0;

  function control(label,handler,disabled=false){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.disabled=disabled;
    button.onclick=handler;
    return button;
  }
  function paint(focus=false){
    parts.coins.textContent=state.coins+' altın';
    parts.stock.textContent='Depoda '+state.wheat+' buğday';
    parts.feedback.textContent=state.feedback;
    const seconds=Math.max(0,Math.ceil((state.crop-Date.now())/1000));
    parts.actions.replaceChildren();
    parts.map.dataset.state=state.decision?'built':state.crop&&!seconds?'ready':'working';
    parts.tile.dataset.crop=state.crop?(seconds?'sprout':'ripe'):state.collected?'cut':'soil';
    if(state.stage==='initial'){
      parts.goal.textContent='İlk belediye siparişi';
      parts.info.textContent='6 buğday teslim et · 25 altın kazan';
      parts['map-status'].textContent=state.crop?(seconds?'Buğday büyüyor · '+seconds+' sn':'Buğday hazır'):'Buğday tarlası';
      if(!state.crop)parts.actions.append(control('Buğday ek · 3 altın',()=>{
        state.coins-=3;
        state.crop=Date.now()+15_000;
        state.feedback='Buğday ekildi.';
        paint(true);
      },state.coins<3));
      else parts.actions.append(control(seconds?'Buğday büyüyor':'Buğdayı topla · +8',()=>{
        if(Date.now()<state.crop||!state.crop)return;
        state.wheat+=8;
        state.crop=0;
        state.collected=true;
        state.feedback='Hasat depoya eklendi.';
        paint(true);
      },seconds>0));
      parts.actions.append(control('6 buğday teslim et',()=>{
        if(state.wheat<6||state.stage!=='initial')return;
        state.wheat-=6;
        state.coins+=25;
        state.stage='choice';
        state.feedback='İlk sipariş tamamlandı. 25 altın kazandın.';
        paint(true);
      },state.wheat<6));
    }else if(state.stage==='choice'){
      parts.goal.textContent='Önce nereyi güçlendirelim?';
      parts.info.textContent='Deniz: Kalan bütçeyi bir mahalle önceliğine ayır.';
      parts['map-status'].textContent='Şehrin ilk yatırımı';
      parts.actions.append(control('Suyu güçlendir · 78 altın',()=>choose('water',78),state.coins<78));
      parts.actions.append(control('Tarlayı büyüt · 49 altın',()=>choose('farm',49),state.coins<49));
    }else{
      parts.goal.textContent=state.decision==='water'?'Su merkezi 2. seviye':'Buğday tarlası 2. seviye';
      parts['map-status'].textContent=state.decision==='water'?'Su yatırımı seçildi':'Tarla yatırımı seçildi';
      parts.info.textContent='Bir sonraki oturumda kaldığın mahalleye dön.';
    }
    clearTimeout(clock);
    if(state.stage==='initial'&&seconds){
      clock=setTimeout(()=>{
        const remain=Math.max(0,Math.ceil((state.crop-Date.now())/1000));
        if(!remain)paint();
        else refreshLabel(remain);
      },1000);
    }
    if(focus){
      parts.goal.tabIndex=-1;
      parts.goal.focus({preventScroll:true});
    }
  }
  function refreshLabel(seconds){
    parts['map-status'].textContent='Buğday büyüyor · '+seconds+' sn';
    clock=setTimeout(()=>{
      const remaining=Math.max(0,Math.ceil((state.crop-Date.now())/1000));
      if(remaining)refreshLabel(remaining);
      else paint();
    },1000);
  }
  function choose(id,price){
    if(state.stage!=='choice'||state.coins<price)return;
    state.coins-=price;
    state.decision=id;
    state.stage='done';
    state.feedback=id==='water'?'Sıradaki hedef taşkın riskini azaltmak.':'Sıradaki hedef bir sonraki hasatla mahalleyi beslemek.';
    paint(true);
  }
  parts.reset.onclick=()=>{
    state=initial();
    paint(true);
  };
  paint();
})();
