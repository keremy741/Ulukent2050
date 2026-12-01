(() => {
  'use strict';

  const labels={water:'Su',power:'Enerji',farm:'Tarım',nature:'Doğa',access:'Ulaşım',housing:'Konut'};
  const keys=Object.keys(labels);
  const challenges={
    flood:['leak','flood','slope','flood','pollution'],
    transit:['traffic','slope','flood','power','recession'],
  };
  const hazards={
    leak:{name:'Su kaçağı',indexes:[0]},flood:{name:'Taşkın',indexes:[0,3]},slope:{name:'Heyelan',indexes:[5,4]},
    pollution:{name:'Su kirliliği',indexes:[3,2]},traffic:{name:'Trafik',indexes:[4,3]},power:{name:'Elektrik kesintisi',indexes:[1]},
    recession:{name:'Durgunluk',indexes:[5,4]},
  };
  const transitCost={water:2,power:3,farm:1,nature:0,access:6,housing:4};
  const clamp=n=>Math.max(0,Math.min(100,n));
  const fresh=()=>({values:[50,50,50,50,50,50],budget:100});
  const get=id=>document.getElementById('balance-'+id);
  const goal=get('goal'), options=get('choices'), chart=get('scores'), history=get('log');
  let actions=[];

  function score(town){
    const v=town.values;
    const city=Math.round(clamp(.65*v.reduce((sum,x)=>sum+x,0)/6+.35*Math.min(...v)-.15*(Math.max(...v)-Math.min(...v))));
    return goal.value==='flood'?Math.round(.45*v[0]+.35*v[3]+.2*city):
      Math.round(.55*v[4]+.25*Math.min(100,town.budget)+.2*city);
  }

  function round(town,sector,index,variant){
    const selected=keys.indexOf(sector);
    const cost=town.budget>=8?8:0;
    const values=town.values.map(v=>v-1);
    const weak=values.map((_,i)=>i).filter(i=>i!==selected).sort((a,b)=>values[a]-values[b]||a-b)[0];
    values[selected]+=cost?14:5;
    values[weak]+=cost?5:2;
    values[2]-=2;
    values[4]-=1;
    const hazard=hazards[challenges[goal.value][index]];
    for(const i of hazard.indexes)values[i]-=i===selected?3:8;
    const post=values.map(clamp);
    if(variant){
      const repeats=actions.slice(0,index).filter(item=>item===sector).length;
      post[selected]=clamp(post[selected]-Math.min(10,repeats*5));
      if(goal.value==='transit'&&sector==='access'&&['housing','nature','power'].includes(actions[index-1])){
        post[selected]=clamp(post[selected]+6);
      }
    }
    const premium=goal.value==='transit'?transitCost[sector]:0;
    return {values:post,budget:Math.max(0,town.budget-cost+5-premium)};
  }

  function compare(label,town){
    const panel=document.createElement('div');
    const heading=document.createElement('strong');
    heading.textContent=label+' · '+score(town)+'/100';
    const meter=document.createElement('meter');
    meter.setAttribute('aria-label',label);
    meter.min=0;meter.max=100;meter.value=score(town);
    const detail=document.createElement('span');
    const summary=goal.value==='flood'?['Su '+town.values[0],'Doğa '+town.values[3]]:['Ulaşım '+town.values[4],'Bütçe '+town.budget];
    detail.textContent=summary.join(' · ');
    panel.append(heading,meter,detail);
    return panel;
  }

  function render(focus=false){
    let current=fresh(), proposed=fresh();
    history.replaceChildren();
    for(const [index,sector] of actions.entries()){
      current=round(current,sector,index,false);
      proposed=round(proposed,sector,index,true);
      const item=document.createElement('li');
      item.textContent=labels[sector]+' · '+hazards[challenges[goal.value][index]].name+' · '+score(current)+' / '+score(proposed);
      history.append(item);
    }
    chart.replaceChildren(compare('V92 kuralı',current),compare('Denge denemesi',proposed));
    const phase=get('round');
    phase.textContent=actions.length<5?(actions.length+1)+'. tur · Yaklaşan olay '+hazards[challenges[goal.value][actions.length]].name:
      'Beş karar tamamlandı.';
    options.replaceChildren();
    for(const sector of keys){
      const button=document.createElement('button');
      button.type='button';
      button.disabled=actions.length>=5;
      button.textContent=labels[sector]+(goal.value==='transit'&&transitCost[sector]?' · +'+transitCost[sector]+' altın':'');
      button.onclick=()=>{
        if(actions.length>=5)return;
        actions.push(sector);
        render(true);
      };
      options.append(button);
    }
    if(focus){
      phase.tabIndex=-1;
      phase.focus({preventScroll:true});
    }
  }

  goal.onchange=()=>{actions=[];render();};
  get('reset').onclick=()=>{actions=[];render(true);};
  render();
})();
