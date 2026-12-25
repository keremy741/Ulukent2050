import {DISTRICTS,FLOOD_TILES,OPTIONS,PREPARE,bridgeBuilt,buildDistrictProject,canDistrictProject,districtFeedback,districtNeeds,farmerHelpedInDrought,farmerMemory,floodWeek,openAllianceBridge,prepareFlood,recoverDistrict,recoveryOptions,startFloodWeek} from './story-districts.mjs';
import {CHAPTERS, DECOR, DELTA_PLANS, LEVEL_REWARDS, REGIONS, chooseDeltaPlan, claimLevelReward, claimRecurring, exploreRegion, finishChapter, playerLevel, recurringQuests} from './story-progress.mjs';
import {assignConstructionCrews, cancelQueuedBuild, canDecorate, constructionCrews, decorate, queueBuild, resumeStory} from './story-work.mjs';
import {setupStoryOnline} from './story-online-ui.mjs';
import {PLOTS,GOODS,HALL_GOALS,newGame,validSave,capacity,city,dailyIncome,cost,hallReady,buildStatus,build,production,startProduction,harvest,orders,deliver,advance,migrateSave,TECHS,canMove,moveBuilding,expandLand,plotZone,canProduce,crews,setTax,season,risks,repair,research,quests,claimQuest,collectAll,EVENTS,MINI_NAMES,rescueBoard,rescueResult,secretTile,discover,resolveEvent,news,workReady,tickReal,buildSeconds,researchSeconds,taskBoard,orderAvailability,municipalWait,advanceMunicipal,mapQuickAction} from './story-engine.mjs';
const $=id=>document.getElementById(id),key='ulukent-story-city-v1';
const artRoot='/story-lab/gorseller/';
const guideKey=key+'-first-guide';
const sharedOther=new URLSearchParams(location.search).get('shared');
const sharedMode=sharedOther!==null;
let sharedRev=0,sharedBusy=false,sharedReady=false,sharedOwn=0,sharedFriend=0;
function sharedStatus(tr,en){$('sharedStatus').textContent=T(tr,en);}
async function sharedRequest(action,fields={}){
 let profileToken;try{profileToken=JSON.parse(localStorage.getItem('ulukent-v20-profile'))?.token;}catch{}
 if(!profileToken)throw Error('profile_required');
 if(!/^[a-f0-9]{32}$/.test(sharedOther))throw Error('invalid_target');
 const response=await fetch('/api/story-cloud',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profileToken,action,other:sharedOther,...fields}),signal:AbortSignal.timeout(10000)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'unavailable');
 let currentToken;try{currentToken=JSON.parse(localStorage.getItem('ulukent-v20-profile'))?.token;}catch{}
 if(currentToken!==profileToken)throw Error('profile_required');
 return data;
}
function sharedGoals(){
 const node=$('sharedGoals');if(!node)return;
 const goals=[[T('İki oyuncu da en az 5 işlem yapsın','Both players complete at least 5 actions'),Math.min(sharedOwn,5)+Math.min(sharedFriend,5),10],[T('5 ortak siparişi tamamlayın','Complete 5 shared orders'),Math.min(s.ordersDone,5),5],[T('Belediye binasını 2. seviyeye çıkarın','Upgrade town hall to level 2'),Math.min(s.levels.hall,2),2],[T('3 belediye gününe ulaşın','Reach municipal day 3'),Math.min(s.day,3),3]];
 node.replaceChildren(...goals.map(([label,value,target])=>{const line=document.createElement('p');line.textContent=(value>=target?'✓ ':'○ ')+label+' · '+value+'/'+target;return line;}));
}
function sharedApply(data){
 const n=migrateSave(data.save,Date.now());if(!n)throw Error('invalid_save');
 const changed=sharedRev!==data.revision||!sharedReady;
 sharedRev=data.revision;sharedOwn=data.ownActions;sharedFriend=data.friendActions;sharedReady=true;
 $('sharedCounts').textContent=T('Senin işlemlerin: ','Your actions: ')+sharedOwn+T(' · Arkadaşının işlemleri: ',' · Friend actions: ')+sharedFriend;
 if(changed){s=tickReal(n);render();} sharedGoals();$('sharedPlay').inert=false;
}
function sharedError(error){
 if(['profile_required','alliance_unavailable','invalid_target'].includes(error.message)){sharedReady=false;$('sharedPlay').inert=true;sharedStatus('Erişim yok. Ana oyundan profil aç ve karşılıklı ittifak kur.','Access denied. Open a profile and accept a mutual alliance.');}
 else if(error.message==='revision_conflict')sharedStatus('Arkadaşın önce işlem yaptı. Şehir yenileniyor; kararını tekrar seç.','Your friend acted first. Refreshing; choose your action again.');
 else sharedStatus('Bağlantı kurulamadı. Kayıt değiştirilmedi; yeniden dene.','Connection failed. Save not changed; retry.');
}
async function sharedRefresh(){
 if(sharedBusy||document.hidden)return;
 sharedBusy=true;
 try{sharedApply(await sharedRequest('shared-read'));sharedStatus('Ortak şehir bağlı · iki oyuncu · ayrı kayıt','Shared city connected · two players · separate save');}
 catch(error){sharedError(error);}
 finally{sharedBusy=false;}
}
async function sharedAction(n,message){
 if(!sharedReady||sharedBusy){sharedStatus('Bağlantı veya önceki işlem tamamlanmadı.','Connection or previous action is pending.');return;}
 sharedBusy=true;$('sharedPlay').inert=true;
 try{sharedApply(await sharedRequest('shared-write',{revision:sharedRev,save:tickReal(n)}));beep();$('toast').textContent=message;sharedStatus('Ortak karar kaydedildi.','Shared action saved.');}
 catch(error){sharedError(error);if(error.message==='revision_conflict'){try{sharedApply(await sharedRequest('shared-read'));}catch(e){sharedError(e);}}}
 finally{sharedBusy=false;$('sharedPlay').inert=!sharedReady;}
}

let lang=new URLSearchParams(location.search).get('lang')==='tr'||!new URLSearchParams(location.search).has('lang')?'tr':'en';
const T=(a,b)=>lang==='tr'?a:b, name=p=>p.name[lang==='tr'?0:1], find=id=>PLOTS.find(p=>p.id===id);
const goodsName=k=>({wheat:T('Buğday','Wheat'),fruit:T('Meyve','Fruit'),wood:T('Kereste','Timber'),stone:T('Taş','Stone'),flour:T('Un','Flour'),bread:T('Ekmek','Bread'),milk:T('Süt','Milk'),cheese:T('Peynir','Cheese'),juice:T('Meyve suyu','Juice'),furniture:T('Mobilya','Furniture')})[k];
const goodsIcon={wheat:'🌾',fruit:'🍎',wood:'🪵',stone:'🪨',flour:'🥣',bread:'🍞',milk:'🥛',cheese:'🧀',juice:'🧃',furniture:'🪑'};
const sectorName=k=>({water:T('Su','Water'),power:T('Elektrik','Power'),farm:T('Tarım','Farming'),nature:T('Çevre','Nature'),access:T('Ulaşım','Transport'),housing:T('Konut','Housing')})[k];
let s=newGame(),selected='hall',storageError=false,placing=false,night=false,sound=false,lite=false,mini=null, decorTool='', offlineReport=null;
try{const raw=sharedMode?null:localStorage.getItem(key);if(raw){const saved=JSON.parse(raw);const migrated=migrateSave(saved,Date.now());if(migrated){offlineReport=resumeStory(migrated);s=offlineReport.state;}else storageError=true;}}catch{storageError=true;}
let firstGuide=false;
try{
  firstGuide=!sharedMode&&(localStorage.getItem(guideKey)==='open'||!localStorage.getItem(key));
  if(firstGuide)localStorage.setItem(guideKey,'open');
}catch{firstGuide=!storageError;}
if(firstGuide&&!s.ordersDone)selected='field';
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
function button(txt,fn,disabled=false,primary=false){const b=el('button',txt,primary?'primary':undefined);b.type='button';b.disabled=disabled;b.onclick=fn;return b;}
const fmtSeconds=n=>{const v=Math.max(0,Math.ceil(n));if(v>=3600)return Math.floor(v/3600)+T(' sa ','h ')+String(Math.floor(v%3600/60)).padStart(2,'0')+T(' dk ','m ')+String(v%60).padStart(2,'0')+T(' sn','s');return v>=60?Math.floor(v/60)+T(' dk ','m ')+(v%60)+T(' sn','s'):v+T(' sn','s');};
function timerNode(tag,prefix,j,cls){const node=el(tag,prefix+fmtSeconds((j.readyAt-Date.now())/1000),cls);node.dataset.timerAt=String(j.readyAt);node.dataset.timerPrefix=prefix;return node;}
function save(){if(sharedMode)return;try{if(s.progress)s.progress.checkpoint=Math.max(s.progress.checkpoint,Date.now());localStorage.setItem(key,JSON.stringify(s));}catch{storageError=true;}}
function beep(){if(!sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;const c=new AC(),o=c.createOscillator(),g=c.createGain();o.frequency.value=520;g.gain.value=.035;o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.09);o.onended=()=>c.close();}catch{}}function action(n,message){if(!n){$('toast').textContent=T('Bu işlem şu anda yapılamıyor.','This action is unavailable right now.');return;}if(sharedMode){void sharedAction(n,message);return;}s=tickReal(n);save();beep();render();$('toast').textContent=message+(storageError?' · '+T('Kayıt yapılamadı.','Save unavailable.'):'');}
const xy=(x,y)=>[640+(x-y)*54,54+(x+y)*29];
const diamond=(x,y,a=52,b=27)=>'<polygon points="'+x+','+(y-b)+' '+(x+a)+','+y+' '+x+','+(y+b)+' '+(x-a)+','+y+'"';
const tree=(x,y,scale=1)=>'<g transform="translate('+x+' '+y+') scale('+scale+')" pointer-events="none"><ellipse cx="5" cy="4" rx="14" ry="6" fill="#2f603e" opacity=".35"/><path d="M-2 4V-12H3V4" fill="#835c38"/><circle cx="-6" cy="-14" r="12" fill="#387b49"/><circle cx="6" cy="-15" r="12" fill="#4e9752"/><circle cy="-24" r="10" fill="#72ad58"/><path d="M-8 -22Q-3 -28 2 -26" fill="none" stroke="#a2c76d" stroke-width="3"/></g>';
const house=(x,y,w,h,wall,roof)=>'<g transform="translate('+x+' '+y+')"><ellipse cy="4" cx="8" rx="'+(w+9)+'" ry="11" fill="#294e3e" opacity=".25"/><path d="M-'+w+' 0V-'+h+'L0 -'+(h-12)+'V12Z" fill="'+wall+'"/><path d="M0 12V-'+(h-12)+'L'+w+' -'+h+'V0Z" fill="#ac9c80"/><path d="M-'+(w+5)+' -'+h+'L0 -'+(h+20)+'L'+(w+5)+' -'+h+'L0 -'+(h-7)+'Z" fill="'+roof+'" stroke="#6c5243" stroke-width="1.3"/><path d="M-12 -'+(h+5)+'L0 -'+(h+14)+'L'+(w-5)+' -'+(h-1)+'" stroke="#f1d5ad" opacity=".5" fill="none"/><path d="M-13 -12v-12l8 4v12z M8 -20l8 -4v11l-8 4z" fill="#77b7ce" stroke="#e4d7bb" stroke-width="1.5"/><path d="M-4 10v-16l-8 -4V6z" fill="#6b5744"/></g>';
const tank=(x,y)=>'<g transform="translate('+x+' '+y+')"><ellipse cy="1" rx="19" ry="8" fill="#446e82"/><path d="M-19 0V-24H19V0" fill="#77aab8"/><ellipse cy="-24" rx="19" ry="8" fill="#b6e0e1" stroke="#527c8f" stroke-width="2"/><ellipse cy="-24" rx="12" ry="4" fill="#53abc9"/><path d="M-12 -16v12M10 -16v12" stroke="#d0e6e1" stroke-width="2"/></g>';
function mapSprite(name,frame,x,y,size){
  return '<svg x="'+x+'" y="'+y+'" width="'+size+'" height="'+size+'" viewBox="'+(frame%2)*200+' '+Math.floor(frame/2)*200+
    ' 200 200" pointer-events="none" aria-hidden="true"><image href="'+artRoot+name+'" width="400" height="400"/></svg>';
}
const wheatFields=['field','field2'];
function fieldFrame(id,now){
  const crop=s.crops[id];
  if(crop)return workReady(s,crop,now)?2:1;
  return s.log.some(item=>item.day===s.day&&item.id===id&&item.key==='harvest')?3:0;
}
function readyMark(){
  return '<g transform="translate(25 -21)" pointer-events="none"><circle r="12" fill="#87bf70" stroke="#ecf4c5" stroke-width="2"/><text y="4">✓</text></g>';
}
function fieldArt(id,frame){
  const crop=lite?art(find(id),s.levels[id],s.crops[id]):
    diamond(0,0,42,23)+' fill="'+(['#977342','#879751','#d7ae55','#b6915a'][frame])+'"/>'+
    mapSprite('tarla-harita.webp',frame,-48,-49,96);
  return crop+(frame===2?readyMark():'');
}
let mapVersion;
function art(p,l,crop){let a='';const k=p.kind;if(k==='field'){a+='<path d="M-45 0L0 -23 45 0 0 23Z" fill="'+(crop?'#a07e48':'#ae8c4f')+'"/>';for(let i=0;i<5;i++){const x=-34+i*13,y=-6+i*7;a+='<path d="M'+x+' '+y+'l27 -14" stroke="#694e35" stroke-width="4" stroke-linecap="round"/>';if(crop||l>1)for(let j=0;j<4;j++){const px=x+j*8,py=y-j*4;a+='<path d="M'+px+' '+py+'v-9m0 4l-4 -4m4 4l4 -4" stroke="'+(workReady(s,crop)?'#f5d96b':'#8cba57')+'" stroke-width="2.5" stroke-linecap="round"/>';}}}
else if(k==='orchard'||k==='park'){a+='<path d="M-39 0L0 -19 39 0 0 19Z" fill="#68a261"/>';for(const [x,y] of [[-20,-5],[9,-9],[22,5],[-4,12]])a+=tree(x,y,.68);if(k==='park')a+='<path d="M-34 7L30 -8" stroke="#dec69c" stroke-width="5"/><ellipse cy="-1" rx="10" ry="5" fill="#7cc5d6" stroke="#c8dfc9" stroke-width="2"/>';else if(crop?.due<=s.day)a+='<g fill="#f18b60"><circle cx="-23" cy="-18" r="3"/><circle cx="12" cy="-23" r="3"/><circle cx="24" cy="-10" r="3"/></g>';}
else if(k==='water'){a+=tank(-16,3)+tank(17,-5)+'<path d="M-32 7L18 15 38 3" fill="none" stroke="#acc8d4" stroke-width="5"/>';if(l>1)a+=tank(0,-14);}
else if(k==='power'){for(let y=0;y<2;y++)for(let x=0;x<2+(l>1?1:0);x++){const px=-36+x*18+y*9,py=-5+y*11-x*4;a+='<path d="M'+px+' '+py+'l14 -7 10 6 -14 7z" fill="#365b92" stroke="#b4d6df" stroke-width="1.4"/><path d="M'+(px+7)+' '+(py-3)+'l10 6" stroke="#82a3cf"/>';}a+='<path d="M26 8v-30m-6 0h12" stroke="#b4a9a1" stroke-width="3"/>';}
else if(k==='road'){a+='<path d="M-43 0L0 -22 43 0 0 22Z" fill="#74858a"/><path d="M-37 0L0 -18 37 0" fill="none" stroke="#d6d5b9" stroke-dasharray="7 5" stroke-width="2"/><path d="M-20 3l13 -7 19 9 -13 7Z" fill="#ecc775"/><circle cx="-10" cy="8" r="3" fill="#283838"/><circle cx="7" cy="3" r="3" fill="#283838"/>';if(l>1)a+=house(19,-5,13,20,'#d7dfd4','#597e7a');}
else if(k==='hall'){a+=house(0,-1,32,36+l*5,'#e4d7b4','#b16c50');a+='<path d="M0 -'+(60+l*5)+'v-20m0 0l19 5 -19 6" fill="#d5a24f" stroke="#f1cf86" stroke-width="2"/><path d="M-21 3L0 14 22 3M-18 8L0 18 18 8" fill="none" stroke="#d7c9a4" stroke-width="3"/>';if(l>=3)a+=house(-29,4,13,24,'#d9d7b7','#9c654b')+house(29,4,13,24,'#d9d7b7','#9c654b');}
else if(k==='house'){a+=house(-17,4,19,29,'#e7c8a6','#a96b50')+house(19,-3,18,27,'#e4d9b6','#816c61');if(l>1)a+=house(4,-13,17,30,'#d7c4a7','#bd794f');if(l>2)a+=house(20,13,14,22,'#efd9b4','#916c55');}
else if(k==='wood'||k==='stone'){a+=house(-14,-2,23,24,'#b79d77','#8a7761');for(let i=0;i<4;i++)a+=k==='wood'?'<g transform="translate('+(5+i*8)+' '+(2+i*3)+')"><path d="M-14 -5L6 -15 11 -9 -9 1z" fill="#a87845"/><ellipse cx="-11" cy="-2" rx="4" ry="4" fill="#e1b579"/></g>':'<path d="M'+(4+i*7)+' '+(4+i*2)+'l5 -10 10 3 2 7 -9 5z" fill="#9ca8a1" stroke="#667c73"/>';}
else if(k==='market'){a+=house(-15,-2,24,29,'#e3c7a0','#aa6f47')+'<path d="M-5 -12l30 -15 18 9 -30 15z" fill="#dfbf78"/><path d="M1 -15l6 -3 18 9 -6 3z M13 -21l6 -3 18 9 -6 3z" fill="#d58362"/><path d="M13 -3v15M43 -18v15" stroke="#cab18b" stroke-width="3"/>';}
else{const roof=k==='clinic'?'#78a6a9':k==='school'?'#c39855':k==='recycle'?'#64a37d':'#8e795a';a+=house(0,0,29,31+l*3,p.color,roof);if(k==='clinic')a+='<path d="M-5 -46h10v6h6v9H5v6H-5v-6h-6v-9h6z" fill="#f3edda"/>';if(k==='school')a+='<circle cy="-37" r="7" fill="#f1e3bb" stroke="#8a775b" stroke-width="2"/><path d="M0 -41v4l3 2" stroke="#695e4e" fill="none"/>';if(k==='recycle')a+='<text x="0" y="-27" style="font-size:20px">♻</text>';}
return a;}
function renderMap(){
const secret=secretTile(s), map=$('map'), now=Date.now();
const version=JSON.stringify([lang,lite,night,placing,decorTool,placing?selected:null,placing?s.coins:null,s.day,s.land,
  s.levels,s.positions,s.damage,s.jobs.map(j=>j.id),s.progress?.builds,s.coins,s.goods,constructionCrews(s),selected,secret,s.progress?.decor,
  s.progress?.regions,s.progress?.deltaPlan,s.districts,s.log.filter(x=>x.day===s.day&&x.key==='complete'),
  Object.entries(s.crops).map(([id,j])=>[id,workReady(s,j,now)])]);
if(mapVersion===version&&map.firstChild){
  for(const tile of map.querySelectorAll('[data-field-art]')){
    const frame=fieldFrame(tile.dataset.fieldArt,now);
    if(tile.dataset.frame!==String(frame)){
      tile.dataset.frame=String(frame);
      tile.innerHTML=fieldArt(tile.dataset.fieldArt,frame);
    }
  }
  return;
}
mapVersion=version;
const focused=map.contains(document.activeElement)?document.activeElement.dataset.id:null;
const pl=new Map(PLOTS.map(p=>[s.positions[p.id].join(','),p]));let a='<defs><linearGradient id="land" x2="0" y2="1"><stop stop-color="#a4bd77"/><stop offset="1" stop-color="#6f9a61"/></linearGradient><linearGradient id="river" x2="1" y2="1"><stop stop-color="#83c5c7"/><stop offset="1" stop-color="#559bb3"/></linearGradient></defs><rect width="1280" height="740" fill="#82a16b"/>';
// Layered terrain, river, paths and parks. Every building has a visible, keyboard-selectable plot.
for(let z=0;z<=22;z++)for(let x=0;x<=11;x++){const y=z-x;if(y<0||y>11)continue;const [px,py]=xy(x,y);const river=x===0||y===11,road=!river&&(x===6||y===5||y===9||x===3&&y>=3&&y<=8);const winter=season(s)==='winter',autumn=season(s)==='autumn';const fill=river?'url(#river)':road?'#a6a394':plotZone(x,y)>s.land?'#6c806a':winter?'#c0d5ce':autumn?'#b5a06b':((x+y)%3===0?'#8fb26e':(x*3+y)%4===0?'#a2bc77':'#97b771');a+=diamond(px,py,54,29)+' fill="'+fill+'" stroke="'+(river?'#76b4bb':road?'#8d9481':'#83a263')+'" stroke-width="1"/>';if(!placing&&secret&&secret[0]===x&&secret[1]===y)a+='<g class="secretTile" tabindex="0" role="button" aria-label="'+T('Gizli ödül','Hidden reward')+'" transform="translate('+px+' '+py+')"><circle r="15" fill="#edbd4e" stroke="#fff5c0" stroke-width="3"/><text y="6" text-anchor="middle" font-size="17">★</text></g>';if(placing&&canMove(s,selected,x,y))a+='<g class="placement" tabindex="0" role="button" data-x="'+x+'" data-y="'+y+'" aria-label="'+T('Buraya taşı','Move here')+' '+x+','+y+'">'+diamond(px,py,48,25)+' fill="#d4ed95" fill-opacity=".6" stroke="#f9e4a7" stroke-width="2"/><text x="'+px+'" y="'+(py+5)+'" fill="#234c38" text-anchor="middle" font-weight="bold">＋</text></g>';if(road&&!pl.has(x+','+y)){a+='<path d="M'+(px-27)+' '+(py+14)+'L'+(px+27)+' '+(py-14)+'" stroke="#e5d8b0" stroke-width="1.7" stroke-dasharray="7 6"/>';}if(river&&z%2===0)a+='<path d="M'+(px-24)+' '+py+'q12 -5 24 0t24 0" fill="none" stroke="#bee5da" stroke-width="2" opacity=".6"/>';}
for(let z=0;z<=22;z++)for(let x=0;x<=11;x++){const y=z-x;if(y<0||y>11)continue;const p=pl.get(x+','+y),[px,py]=xy(x,y);if(!p){const decoration=s.progress?.decor[x+','+y], target=decorTool&&canDecorate(s,x,y)&&(decorTool==='erase'?decoration:!decoration);
if(decoration||target){const icon=decoration?DECOR[decoration][2]:'＋';
a+='<g '+(target?'class="decor-tile" tabindex="0" role="button" data-x="'+x+'" data-y="'+y+'" aria-label="'+T('Dekorasyon karesi','Decoration tile')+' '+x+','+y+'"':'pointer-events="none"')+' transform="translate('+px+' '+py+')">'+diamond(0,0,38,19)+' fill="'+(decoration?'#a3c48a':'#d9e5a5')+'" stroke="#527c55"/><text y="6" text-anchor="middle" font-size="18">'+icon+'</text></g>';continue;}
if(!placing&&!(secret&&secret[0]===x&&secret[1]===y)&&x>0&&y<11&&x!==6&&y!==5&&y!==9&&!(x===3&&y>=3&&y<=8)&&((x*13+y*7)%5===0||x===11||y===0))a+=tree(px-12,py,.72)+tree(px+14,py+8,.55);continue;}const l=s.levels[p.id],locked=p.unlock>s.levels.hall||p.unlock>=5&&plotZone(...s.positions[p.id])>s.land,j=s.jobs.find(j=>j.id===p.id),crop=s.crops[p.id];const label=name(p);a+='<g class="plot'+(selected===p.id?' selected':'')+(locked?' locked':'')+'" data-id="'+p.id+'" transform="translate('+px+' '+py+')" tabindex="0" role="button" aria-label="'+label+' '+T('Seviye','Level')+' '+l+'"><title>'+label+'</title>'+diamond(0,0,49,25)+' class="base" fill="'+(locked?'#85967d':l?'#bfc591':'#a4ac82')+'" stroke="'+(selected===p.id?'#fff0ac':'#607956')+'" stroke-width="2"/>';
if(l&&p.kind==='field'){
 const frame=fieldFrame(p.id,now);
 a+='<g data-field-art="'+p.id+'" data-frame="'+frame+'">'+fieldArt(p.id,frame)+'</g>';
}else if(l)a+=art(p,l,crop);else a+='<path d="M-32 0L0 -16 32 0 0 16Z" fill="#6c8d63" stroke="#c5d5a0" stroke-width="1.6" stroke-dasharray="5 4"/><text y="4" class="lock">'+(locked?'🔒 L'+p.unlock:'＋')+'</text>';
if(!lite&&s.log.some(z=>z.day===s.day&&z.id===p.id&&z.key==='complete'))a+='<g class="popFX" pointer-events="none"><circle r="30" fill="none" stroke="#fff1a3" stroke-width="4"/><text y="-48">✓ LV '+l+'</text></g>';if(s.damage[p.id])a+='<g transform="translate(-25 -22)"><circle r="12" fill="#b64f43" stroke="#ffe0a9" stroke-width="2"/><text y="4">!</text></g>';if(j)a+='<g class="building-work" transform="translate(25 -21)"><circle r="12" fill="#e5b34e" stroke="#fff3c3" stroke-width="2"/><text y="4">⚒</text></g>';
if(p.kind!=='field'&&crop&&workReady(s,crop,now))a+=readyMark();
// Short labels on the map; full names in detail and accessibility label.
const short={hall:T('BELEDİYE','HALL'),field:T('TARLA','FIELD'),field2:T('TARLA 2','FIELD 2'),orchard:T('BAHÇE','ORCHARD'),house:T('KONUT','HOUSES'),house2:T('MAHALLE','DISTRICT'),water:T('SU','WATER'),power:T('ENERJİ','POWER'),wood:T('KERESTE','TIMBER'),stone:T('TAŞ','STONE'),market:T('PAZAR','MARKET'),road:T('ULAŞIM','TRANSIT'),park:T('PARK','PARK'),school:T('OKUL','SCHOOL'),clinic:T('SAĞLIK','CLINIC'),warehouse:T('DEPO','DEPOT'),recycle:T('GERİ DÖNÜŞÜM','RECYCLE'),wetland:T('SULAK ALAN','WETLAND')}[p.id]||name(p).split(' ').slice(0,2).join(' ').toUpperCase();
a+='<text y="29">'+short+'</text><text class="level" y="41">'+(l?'LV '+l:locked?'LV '+p.unlock+' 🔒':T('İNŞA ET','BUILD'))+'</text></g>';}
const plan=s.progress?.deltaPlan;
if(plan==='wetland'){
  const [x,y]=xy(10,8);
  if(!lite)a+=mapSprite('mahalle-harita.webp',3,x-36,y-44,72);
  a+='<g pointer-events="none">'+tree(x,y,.85)+tree(x+18,y-5,.65)+'<text x="'+x+'" y="'+(y-26)+'">🦆</text></g>';
}else if(plan==='drainage'){
  const [x,y]=xy(9,8);
  a+='<path d="M'+(x-31)+' '+(y+10)+'l30 -14 30 14" fill="none" stroke="#70c8e2" stroke-width="8" pointer-events="none"/>';
}
let districtLine='';
const school=districtNeeds(s,'school');
if(school?.project){
  const [x,y]=xy(...s.positions.school),[a,b]=xy(...s.positions[school.project==='walk'?'house2':'road']);
  const stroke=school.project==='walk'?'#ffe890':'#b6eff4';
  districtLine='<path d="M'+x+' '+y+'L'+a+' '+b+'" stroke="'+stroke+'" stroke-width="5" stroke-dasharray="7 5" fill="none" pointer-events="none"/>';
}
a+=districtLine;
if(school?.project&&!lite){const [x,y]=xy(...s.positions.school);a+=mapSprite('mahalle-harita.webp',school.project==='bus'?1:2,x+16,y-37,66);}
const event=floodWeek(s);
if(event?.impact&&!event.recovered)for(const id of event.affected){
  const [x,y]=xy(...FLOOD_TILES[id]);
  a+=diamond(x,y,45,21)+' fill="#38aee3" fill-opacity=".47" stroke="#d0ebff" stroke-width="2" pointer-events="none"/>';
}
if(bridgeBuilt(s)){
  const [x,y]=xy(3,10);
  a+='<g transform="translate('+x+' '+y+')" pointer-events="none"><path d="M-46 15L44 -17" stroke="#694935" stroke-width="14"/><path d="M-46 12L44 -20" stroke="#e8b375" stroke-width="8"/><text y="-19">🌉</text></g>';
}
for(const region of REGIONS.slice(0,s.progress?.regions??0)){const [x,y]=xy(...region.at);a+='<g pointer-events="none" transform="translate('+x+' '+(y-20)+')"><title>'+region.name[lang==='tr'?0:1]+'</title><text text-anchor="middle" font-size="24">⚑</text></g>';}
a+='<g transform="translate(75 65)" pointer-events="none"><path d="M0 35V0l-7 12 7 -3 7 3z" fill="#f4edd1" stroke="#587455"/><text x="0" y="-7" text-anchor="middle" fill="#f4edd1" font-size="14" font-weight="700">N</text></g>';if(!lite&&!matchMedia('(prefers-reduced-motion: reduce)').matches){a+='<g class="traffic" pointer-events="none">'+mapSprite('mahalle-harita.webp',0,-22,-24,38)+'<animateMotion path="M530 345 L850 510" dur="11s" repeatCount="indefinite"/></g><g class="traffic" pointer-events="none"><rect x="-9" y="-5" width="18" height="10" rx="3" fill="#a6d6d5" stroke="#46534b"/><animateMotion path="M850 510 L530 345" dur="15s" repeatCount="indefinite"/></g>';}if(night)a+='<rect width="1280" height="740" fill="#132d5b" opacity=".32" pointer-events="none"/>';if(!lite&&!matchMedia('(prefers-reduced-motion: reduce)').matches){a+='<g class="citizen" pointer-events="none"><circle r="4" fill="#ffd2a1"/><path d="M0 4v7" stroke="#ffe4a9" stroke-width="4"/><animateMotion path="M520 390 L700 490" dur="17s" repeatCount="indefinite"/></g>';if(Object.values(s.damage).includes('flood'))a+='<rect width="1280" height="740" fill="#54a5d8" opacity=".13" pointer-events="none" class="floodFX"/>';}if(!placing&&!decorTool){for(const p of PLOTS){const q=mapQuickAction(s,p.id,now),goal=HALL_GOALS[s.levels.hall]?.levels?.[p.id];if(!q||q.kind==='build'&&s.levels[p.id]&&p.id!==selected&&p.id!=='hall'&&!(goal>s.levels[p.id]))continue;const [x,y]=xy(...s.positions[p.id]),lbl=q.kind==='harvest'?T('Topla ','Collect ')+q.amount:T('İnşaat ','Build ')+q.cost.coins+' 🪙';const desc=q.kind==='build'?name(p)+' · '+q.cost.coins+' 🪙 · '+q.cost.wood+' 🪵 · '+q.cost.stone+' 🪨 · '+fmtSeconds(q.seconds):name(p)+' · '+lbl;a+='<g class="map-action" data-id="'+p.id+'" data-kind="'+q.kind+'" transform="translate('+(x+22)+' '+(y-26)+')" tabindex="0" role="button" aria-label="'+desc+'"><title>'+desc+'</title><rect x="-32" y="-14" width="64" height="27" rx="10" fill="'+(q.kind==='harvest'?'#e1ed91':'#f7d986')+'" stroke="#233d2d" stroke-width="2"/><text y="4" text-anchor="middle" font-size="10" fill="#17332b">'+lbl+'</text></g>';}}map.innerHTML=a;for(const node of map.querySelectorAll('.map-action')){const go=()=>{const id=node.dataset.id,q=mapQuickAction(s,id);if(!q||q.kind!==node.dataset.kind)return;selected=id;action(q.kind==='harvest'?harvest(s,id):build(s,id,Date.now()),q.kind==='harvest'?T('Ürün toplandı.','Goods collected.'):T('İnşaat başladı.','Construction started.'));};node.onclick=go;node.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();go();}};}for(const node of map.querySelectorAll('.decor-tile')) {
 const apply=()=>action(decorate(s,Number(node.dataset.x),Number(node.dataset.y),decorTool==='erase'?null:decorTool),T('Harita güncellendi.','Map updated.'));
 node.onclick=apply;node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();apply();}};
}for(const n of map.querySelectorAll('.secretTile')){const go=()=>action(discover(s,...secret),T('Gizli ödülü buldun!','Hidden reward found!'));n.onclick=go;n.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();go();}};}for(const n of map.querySelectorAll('.placement')){const go=()=>{const next=moveBuilding(s,selected,Number(n.dataset.x),Number(n.dataset.y));if(next){placing=false;action(next,T('Yapı taşındı.','Building moved.'));}};n.onclick=go;n.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}};}
for(const node of map.querySelectorAll('.plot')){const select=()=>choose(node.dataset.id,true);node.onclick=select;node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};if(node.dataset.id===focused)node.focus({preventScroll:true});}}
function choose(id,scroll){if(!find(id))return;const previousPlacement=placing;placing=false;selected=id;if(previousPlacement)renderMap();for(const g of $('map').querySelectorAll('.plot'))g.classList.toggle('selected',g.dataset.id===id);renderSelected();renderMap();if(scroll&&matchMedia('(max-width:800px)').matches)$('sidebar').scrollIntoView({block:'start',behavior:'smooth'});}

/* V154 geography learning layer: read-only UI, identical in local and shared story. */
const geoLessons={
 hall:['Arazi kullanım planlaması: konut, tarım, ulaşım ve kamu hizmetlerini birlikte düşün. Nüfus arttığında yalnızca yeni konut değil, su, enerji ve sosyal altyapı da gerekir.','Land-use planning coordinates housing, agriculture, transport and services. Population growth requires utilities and social infrastructure as well as homes.'],
 field:['Verimli tarım toprağı sınırlı bir kaynaktır. Yerleşimin tarlalara yayılması üretim alanını azaltabilir. Sulama verimliliği ve tarım alanlarının korunması birlikte düşünülmelidir.','Fertile soil is finite. Urban expansion onto farmland can reduce production area. Combine efficient irrigation with protection of agricultural land.'],
 field2:['Yeni tarla üretimi çeşitlendirebilir; ancak su ihtiyacı artar. Tarımsal kapasiteyi büyütürken su bütçesi ve toprak niteliğini dikkate al.','A second field can expand production but increases water demand. Consider water availability and soil quality.'],
 orchard:['Meyve bahçeleri gıda üretimi ve bitki örtüsü sağlar. Ürün seçimi iklim, su gereksinimi ve toprak koşullarına uygun olmalıdır.','Orchards provide food and vegetation. Crop choice should suit climate, water demand and soils.'],
 house:['Nüfus artışı konut talebini yükseltir. Plansız yayılma tarım arazilerini parçalayabilir ve su, enerji, ulaşım altyapısının yükünü artırabilir.','Population growth increases housing demand. Unplanned sprawl can fragment farmland and strain water, electricity and transport.'],
 house2:['Kentsel saçaklanma yeni mahalleleri merkezden uzaklaştırabilir. Konutları toplu taşıma, okul ve mevcut şebekelerle bağlantılı planlamak hizmet maliyetlerini azaltabilir.','Urban sprawl can place neighborhoods far from the center. Connecting housing to transit, schools and existing networks can reduce service costs.'],
 water:['Geçirimsiz yüzeyler yağmur suyunun toprağa sızmasını azaltır; yüzey akışı artar. Drenaj kapasitesi, doğal su yolları ve su kaybının önlenmesi birlikte ele alınmalıdır.','Impervious surfaces reduce infiltration and increase runoff. Combine drainage capacity, natural flow paths and reduced water losses.'],
 power:['Konut ve işletmelerin artması enerji talebini yükseltir. Güneş enerjisi kaynak çeşitliliği sağlar; değişken üretim için şebeke, depolama ve uygun yer seçimi gerekir.','More homes and businesses increase energy demand. Solar diversifies supply; variable generation requires grids, storage and suitable sites.'],
 wood:['Hammadde üretiminin doğal kaynaklara etkisi vardır. Yenilenebilir kereste için yeniden ağaçlandırma, izlenebilir kaynak ve verimli kullanım önemlidir.','Material production affects natural resources. Renewable timber requires replanting, traceable supply and efficient use.'],
 stone:['Yapı malzemelerini yeniden kullanmak yeni taş çıkarma ihtiyacını ve inşaat atığını azaltabilir. Ayrıştırma, kalite kontrolü ve taşıma mesafeleri önemlidir.','Reusing building materials can reduce quarrying and waste. Sorting, quality control and transport distances matter.'],
 market:['Pazar, üretici ile tüketiciyi buluşturan ekonomik coğrafya düğümüdür. Erişilebilir konum ve yerel üretim bağlantıları lojistik maliyetini azaltabilir.','A market connects producers and consumers. Accessible locations and local supply links can reduce logistics costs.'],
 road:['Ulaşım ağı yerleşmelerin erişilebilirliğini belirler. Yalnızca yol genişletmek yerine toplu taşıma, yaya güvenliği ve arazi kullanımı birlikte planlanmalıdır.','Transport networks determine accessibility. Plan transit, walking safety and land use together rather than only expanding roads.'],
 park:['Yeşil alanlar gölge ve buharlaşma yoluyla kentsel ısıyı azaltabilir; geçirgen toprak yağmur suyunun sızmasına yardımcı olur. Bitki seçimi ve bakım önemlidir.','Green spaces can cool cities through shade and evapotranspiration; permeable soils aid infiltration. Plant choice and maintenance matter.'],
 school:['Okulların konumu nüfus dağılımına ve güvenli ulaşım bağlantılarına göre planlanmalıdır. Erişilebilir eğitim, sosyal altyapının mekânsal eşitliğini destekler.','School locations should reflect population distribution and safe routes. Accessible education supports spatial equity in social infrastructure.'],
 clinic:['Sağlık hizmetlerine erişim yalnızca bina sayısına değil, yerleşim dağılımına, ulaşım süresine ve hizmet kapasitesine bağlıdır.','Healthcare access depends on settlement patterns, travel time and service capacity, not merely building counts.'],
 warehouse:['Depolama, mevsimsel üretim ile sürekli tüketim arasındaki farkı dengeler. Uygun koşullar gıda kaybını azaltabilir; depo alanı ve enerji gerektirir.','Storage bridges seasonal production and continuous consumption. Suitable conditions reduce losses but require land and energy.'],
 recycle:['Kent nüfusu büyüdükçe atık miktarı artabilir. Kaynağında ayrıştırma ve geri kazanım, bertaraf yükünü ve birincil hammadde talebini azaltabilir.','Urban growth can increase waste. Source separation and recycling can reduce disposal pressure and demand for virgin materials.'],
 wetland:['Sulak alanlar su depolama ve biyolojik çeşitlilik işlevleri görebilir. Taşkın ovasını yapılaşmadan korumak riski azaltabilir; sulak alan tek başına bütün taşkınları önlemez.','Wetlands can store water and support biodiversity. Protecting floodplains from construction can reduce risk but cannot prevent every flood.'],
 mill:['Buğdayın una dönüşmesi bir üretim zinciridir. İşleme tesisleri tarım kaynaklarına, enerjiye ve ulaşım ağına bağlıdır.','Turning wheat into flour is a production chain. Processing depends on agricultural inputs, energy and transport.'],
 bakery:['Unun ekmeğe dönüşmesi tarım, sanayi ve hizmet sektörlerinin bağlantısını gösterir. Yerel üretim tedarik mesafelerini azaltabilir.','Turning flour into bread links agriculture, industry and services. Local production can shorten supply distances.'],
 dairy:['Hayvancılık yem, su, arazi ve atık yönetimi gerektirir. Üretim artarken doğal kaynak kapasitesini aşmamaya dikkat et.','Livestock requires feed, water, land and waste management. Balance production growth with resource capacity.'],
 cheese:['Süt ürünlerinin işlenmesi katma değer yaratır. Soğuk zincir, temiz su, enerji ve atık su yönetimi gıda güvenliği için önemlidir.','Dairy processing adds value. Cold chains, clean water, energy and wastewater management support food safety.'],
 juice:['Meyve işleme mevsimsel hasadı ekonomik değere dönüştürür. Su, enerji, ambalaj ve organik atık yönetimini hesaba kat.','Fruit processing adds value to seasonal harvests. Account for water, energy, packaging and organic waste.'],
 furniture:['Ahşap ürünlerin işlenmesi katma değer yaratır; orman kaynaklarının sürdürülebilir yönetimi ve malzeme verimliliği önemlidir.','Wood processing adds value; sustainable forest management and material efficiency are important.'],
 fire:['Afet müdahale merkezlerinin yeri risk alanları ve erişim süresine göre planlanır. Müdahale kapasitesi, risk azaltma ve hazırlığın yerini tutmaz.','Emergency service locations depend on risk zones and response time. Response capacity does not replace risk reduction and preparedness.'],
 hospital:['Bölgesel sağlık hizmetleri geniş bir nüfusa hizmet eder. Toplu taşıma ve acil erişim bağlantıları, hizmetin coğrafi erişilebilirliğini artırabilir.','Regional hospitals serve wider populations. Transit and emergency access can improve geographic accessibility.'],
 bus:['Toplu taşıma birim yolcu başına araç ihtiyacını ve trafik baskısını azaltabilir. Hatların sıklığı, aktarma ve erişilebilir duraklar belirleyicidir.','Transit can reduce vehicle demand per passenger and traffic pressure. Frequency, transfers and accessible stops matter.'],
 station:['Demiryolu yerleşmeler arasında yolcu ve yük bağlantısı kurar. İstasyon çevresinde yaya erişimi ve aktarma planlaması gerekir.','Rail links settlements for passengers and freight. Stations require walking access and transfer planning.'],
 university:['Eğitim kurumları bilgi üretimi, nitelikli istihdam ve bölgesel gelişmeye katkıda bulunabilir. Yeni öğrenci nüfusu konut ve ulaşım talebini de artırabilir.','Universities can support knowledge, skilled jobs and regional development while adding housing and transport demand.'],
 tram:['Raylı sistem yoğun koridorlarda erişilebilirliği destekler. Güzergâh, yolcu talebi, diğer ulaşım türleriyle bağlantı ve yatırım maliyeti birlikte değerlendirilir.','Rail transit supports accessibility on busy corridors. Evaluate routes, demand, interchange and cost together.'],
 smart:['Sensörler ve veri analizleri su kaybı, trafik ve enerji yönetimine yardımcı olabilir. Verinin doğruluğu, mahremiyet ve bakım kapasitesi önemlidir.','Sensors and analytics can assist water, traffic and energy management. Data quality, privacy and maintenance matter.'],
 wind:['Rüzgâr enerjisi yer seçimine ve rüzgâr rejimine bağlıdır. Şebeke bağlantısı, doğal yaşam ve çevresel etkiler değerlendirilmelidir.','Wind energy depends on location and wind regime. Consider grid connections, wildlife and environmental impacts.'],
 resilience:['Afet riski tehlike, maruziyet ve kırılganlıkla ilişkilidir. Güvenli arazi kullanımı, altyapı dayanıklılığı ve hazırlık birlikte riski azaltabilir.','Disaster risk relates to hazard, exposure and vulnerability. Safe land use, resilient infrastructure and preparedness can reduce risk.']
};
const geoTech={
 irrigation:['Damla sulama suyu kök bölgesine ileterek bazı kayıpları azaltabilir; bakım ve doğru sulama planı gerekir.','Drip irrigation can reduce some losses by delivering water near roots; maintenance and scheduling matter.'],
 logistics:['Ulaşım ağını ve rotaları iyileştirmek maliyet, yakıt kullanımı ve gecikmeleri azaltabilir.','Optimizing routes can reduce cost, fuel consumption and delays.'],
 engineering:['Modüler yapım malzeme israfını azaltabilir; yapının güvenliği zemin ve mühendislik tasarımına bağlıdır.','Modular construction can reduce waste; safety depends on ground conditions and engineering.'],
 resilience:geoLessons.resilience,
 automation:['Otomasyon verimliliği artırabilir, fakat enerji, beceri ve istihdam dönüşümü gerektirir.','Automation can improve efficiency but requires energy, skills and workforce adjustment.']
};
const geoHazards={
 flood:geoLessons.water,
 drought:['Yağış eksikliği ve yüksek buharlaşma su kaynaklarını azaltabilir. Su tasarrufu, uygun ürün seçimi ve verimli sulama birlikte önemlidir.','Low precipitation and high evaporation can reduce water availability. Conservation, suitable crops and efficient irrigation matter.'],
 power:geoLessons.power,
 traffic:geoLessons.road
};
const geoEvents={investor:geoLessons.market,farmers:geoLessons.field,transport:geoLessons.road,heat:geoLessons.park,election:geoLessons.hall};
const geoSources=[['İzmir Büyükşehir Belediyesi · Menemen 1/5000 Nazım İmar Planı (NİP-41091)','İzmir Metropolitan Municipality · Menemen master plan (NİP-41091)','https://www.izmir.bel.tr/tr/NazimImarPlaniDetay/18070/131'],['İZSU · Menemen atık su ve yağmur suyu hatları','İZSU · Menemen sewer and stormwater renewal','https://izsu.gov.tr/haberler/menemende-atik-su-ve-yagmur-suyu-hatlari-yenileniyor'],['İzmir Büyükşehir Belediyesi · Menemen altyapı yatırımları','İzmir Metropolitan Municipality · Menemen infrastructure investment','https://www.izmir.bel.tr/tr/Haberler/buyuksehir-den-menemen-e-500-milyon-liralik-yatirim/47239/156']];
function geoBox(lesson,question){
 const box=el('section',undefined,'geo154-note');box.append(el('strong',T('📍 Coğrafi dayanak','📍 Geographic reasoning')),el('p',T(...lesson)));
 if(question)box.append(el('p',T('Düşün: ','Think: ')+T(...question),'geo154-question'));
 return box;
}
function geoStoryOverview(c){
 const host=$('geo154Overview');host.replaceChildren(el('h2',T('Ulukent coğrafya rehberi','Ulukent geography guide')),el('p',T('Menemen-Ulukent, NİP-41091 kapsamındaki planlama alanının bir parçasıdır. Yerleşim, tarım, hizmetler ve altyapı birbiriyle ilişkilidir. İZSU’nun Menemen’de atık su ve yağmur suyu hatlarını yenilemesi, altyapı kapasitesinin gerçek bir yerel planlama konusu olduğunu gösterir.','Menemen-Ulukent is part of the NİP-41091 planning area. Housing, agriculture, services and infrastructure are interconnected. İZSU’s renewal of sewer and stormwater lines in Menemen shows why infrastructure capacity is a real local planning issue.')));
 const k=['water','power','farm','nature','access','housing'].sort((a,b)=>c[a]-c[b])[0],lookup={water:'water',power:'power',farm:'field',nature:'park',access:'road',housing:'house'};
 host.append(el('strong',T('Şehrindeki öncelikli alan (oyun göstergesi): ','Your city’s priority (game indicator): ')+sectorName(k)+' · '+c[k]+'/100'),geoBox(geoLessons[lookup[k]],[ 'Bu alanı iyileştirirken başka hangi kaynak veya hizmet etkilenebilir?','Which other resource or service might be affected by improving this area?']));
 const detail=el('details'),summary=el('summary',T('Kaynaklar ve bilimsel sınırlar','Sources and scientific limits'));detail.append(summary,el('p',T('Bu kaynaklar yerel bağlamı destekler; yukarıdaki açıklamalar genel coğrafi mekanizmalardır. Oyun haritası, katsayıları, nüfus ve afet risk puanları temsilidir; gerçek ölçüm veya 2050 tahmini değildir.','The sources support local context; explanations describe general geographic mechanisms. The game map, coefficients, population and risk scores are illustrative, not measurements or 2050 forecasts.')));
 for(const [tr,en,url] of geoSources){const p=el('p'),a=el('a',T(tr,en));a.href=url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);detail.append(p);}host.append(detail);
}

function renderSelected(){const p=find(selected),l=s.levels[p.id],j=s.jobs.find(x=>x.id===p.id),crop=s.crops[p.id],c=cost(s,p.id),status=buildStatus(s,p.id),pr=production(s,p.id),host=$('selected');host.replaceChildren(el('span',T('SEÇİLİ YAPI','SELECTED BUILDING'),'tag'),el('h2',name(p)),el('p',p.desc[lang==='tr'?0:1],'caption'),el('p',T('Seviye: ','Level: ')+l+' · '+T('Belediye gereksinimi: ','Town hall required: ')+p.unlock));
host.append(geoBox(geoLessons[p.id]||geoLessons.hall,[ 'Bu yapının konumu ve kaynak ihtiyacı diğer şehir göstergelerini nasıl etkiler?','How could this building’s location and resource needs affect other indicators?']));if(s.damage[p.id])host.append(geoBox(geoHazards[s.damage[p.id]]||geoLessons.resilience));
if(j)host.append(timerNode('p','⚒ '+T('İnşaat sürüyor: ','Construction: '),j,'guide'));
if(crop)host.append(workReady(s,crop)?el('p','✓ '+T('Hasat hazır!','Ready to collect!'),'guide'):timerNode('p',T('Üretim sürüyor: ','Producing: '),crop,'guide'));
const controls=el('div',undefined,'actions');
if(s.damage[p.id])controls.append(button(T('🎮 Afeti çöz · ücretsiz','Solve hazard · free'),()=>openRescue(p.id),false,true));if(s.damage[p.id])controls.append(button(T('Onar · 12 altın','Repair · 12 coins'),()=>action(repair(s,p.id),T('Yapı onarıldı.','Building repaired.')),s.coins<12,true));if(pr){if(crop){controls.append(button(T('Hasat et / topla','Harvest / collect')+' · '+crop.amount+' '+goodsName(crop.good),()=>action(harvest(s,p.id),T('Ürün depoya eklendi.','Goods collected.')),!workReady(s,crop)||s.goods[crop.good]>=capacity(s),true));if(s.levels.hall>=4)controls.append(button(s.queue[p.id]?T('Kuyruk dolu','Queue full'):T('Sonraki üretimi sıraya al','Queue next production'),()=>action(startProduction(s,p.id,Date.now()),T('Üretim sıraya alındı.','Production queued.')),!canProduce(s,p.id)));}else controls.append(button(T('Üretimi başlat','Start production')+' · '+pr.coins+' '+T('altın','coins')+' · '+fmtSeconds(pr.seconds)+' → '+pr.yield+' '+goodsName(pr.good),()=>action(startProduction(s,p.id,Date.now()),T('Üretim başladı.','Production started.')),!canProduce(s,p.id),true));if(Object.keys(pr.inputs).length)controls.append(el('p',T('Hammadde: ','Inputs: ')+Object.entries(pr.inputs).map(([k,n])=>n+' '+goodsName(k)).join(' · '),'caption'));}
const messages={land:T('Önce şehir yönetiminden araziyi genişlet.','Expand land in city management first.'),damage:T('Önce binayı onar.','Repair building first.'),max:T('En yüksek mevcut seviyede.','At maximum available level.'),locked:T('Önce belediye seviyesini yükselt.','Upgrade the town hall first.'),busy:T('Önce mevcut işi bitir.','Finish the current work first.'),crew:T('İnşaat ekibi dolu.','Construction crew busy.'),goal:T('Belediye hedeflerini tamamla.','Complete the town hall goals.'),funds:T('Altın veya malzeme yetersiz.','Not enough coins or materials.')};
if(status!=='max'){host.append(el('p','🪙 '+c.coins+' · 🪵 '+c.wood+' · 🪨 '+c.stone+' · '+fmtSeconds(buildSeconds(s,p.id)),'caption'));controls.append(button(l?T('Seviye yükselt','Upgrade')+' → '+(l+1):T('İnşa et','Build'),()=>action(build(s,p.id,Date.now()),T('İnşaat başladı.','Construction started.')),status!=='ok',!pr));}
if(status==='crew'&&buildStatus(s,p.id,true)==='ok')controls.append(button(T('İnşaat kuyruğuna ekle','Add to construction queue'),()=>action(queueBuild(s,p.id),T('İnşaat sıraya alındı.','Construction queued.')),(s.progress?.builds.length??0)>=3));
if(messages[status])controls.append(el('p',messages[status],'caption'));controls.append(button(placing?T('Taşımayı iptal et','Cancel move'):T('Haritada taşı · 4 altın','Move on map · 4 coins'),()=>{placing=!placing;decorTool='';$('decorTool').value='';renderMap();renderSelected();$('viewport').scrollIntoView({block:'center'});},!!j||s.coins<4));host.append(controls,button(T('Haritaya dön','Return to map'),()=>{$('viewport').scrollIntoView({block:'center',behavior:'smooth'});const [x,y]=xy(...s.positions[p.id]),v=$('viewport'),m=$('map');v.scrollLeft=Math.max(0,x/1280*m.clientWidth-v.clientWidth/2);v.scrollTop=Math.max(0,y/740*m.clientHeight-v.clientHeight/2); }));}
function render(){document.documentElement.lang=lang;document.title='Sürdürülebilir Şehirler/Ulukent · '+T('Şehir Hikâyesi','City Story');$('title').textContent=T('Şehir Hikâyesi','City Story');$('home').textContent=T('← Çıkış / Ana sayfa','← Exit / Home');$('lang').textContent=lang==='tr'?'EN':'TR';$('reset').textContent=T('Sıfırla','Reset');$('next').textContent=T('Yeni belediye günü','New municipal day');$('next').disabled=!!municipalWait(s);if(municipalWait(s)){$('next').dataset.timerAt=String(s.economy.lastDayAt+60000);$('next').dataset.timerPrefix=T('Yeni gün: ','New day: ');}else{delete $('next').dataset.timerAt;delete $('next').dataset.timerPrefix;}$('collectAll').textContent=T('Hazır ürünleri topla','Collect ready goods');$('collectAll').disabled=!Object.entries(s.crops).some(([,p])=>workReady(s,p)&&s.goods[p.good]<capacity(s));$('speedNote').textContent=T('Üretim 15–60 sn, yeni binalar 20 sn, ileri seviye yükseltmeler 6–12 saat. Sayaçlar oyun kapalıyken de ilerler.','Production 15–60s, new buildings 20s, advanced upgrades 6–12h. Timers continue when the game is closed.');$('mapTitle').textContent=T('Ulukent · Şehir haritası','Ulukent · City map');$('mapHint').textContent=T('Binalara dokun, haritayı kaydır veya yakınlaştır.','Tap buildings, pan or zoom the map.');$('zoomLabel').textContent=T('Yakınlık','Zoom');$('center').textContent=T('Merkez','Center');$('goalsTitle').textContent=T('Belediye hedefleri','Town hall goals');$('ordersTitle').textContent=T('Sipariş panosu','Order board');$('directoryTitle').textContent=T('Tüm binalar','All buildings');$('journalTitle').textContent=T('Şehir günlüğü','City journal');$('model').textContent=T('Harita özgün ve temsilidir. Göstergeler, altın ve süreler kurgusal eğitim modelidir; gerçek Ulukent ölçümleri değildir.','Original illustrative map. Indicators, coins and time are fictional educational model values, not measurements of Ulukent.');$('footer').textContent=T('Oyun otomatik olarak bu cihazda kaydedilir. Rank, KDY, araştırma verisi veya gerçek para ile bağlantısı yoktur.','Automatically saved on this device. Independent of rank, KDY, research data and real money.');
const c=city(s),income=dailyIncome(s),hud=$('hud');hud.replaceChildren();for(const [title,val,cls] of [[T('Gün','Day'),s.day],[T('Altın','Coins'),'🪙 '+s.coins,'gold'],...GOODS.slice(0,4).map(k=>[goodsName(k),goodsIcon[k]+' '+s.goods[k]]),[T('Belediye','Town hall'),'LV '+s.levels.hall]]){const box=el('div');box.append(el('small',title),el('strong',val,cls));hud.append(box);}
$('income').textContent=T('Vergi','Tax')+' +'+income.tax+' · '+T('Bakım','Upkeep')+' −'+income.maintenance+' · '+T('Net','Net')+' +'+income.net+(income.support?' · '+T('Destek','Support')+' +'+income.support:'')+(income.idle?' · '+T('Üretim durgunluğu: gelir azaldı','Idle economy: income reduced'):'');
const goals=HALL_GOALS[s.levels.hall],guide=$('guide');guide.replaceChildren();if(s.won){guide.append(el('strong','🏆 '+T('Sürdürülebilir Ulukent hedefine ulaştın!','You reached the sustainable Ulukent goal!')),el('p',T('Şehrini geliştirmeye devam edebilirsin.','Keep developing your city.')));}else{const chapter=T('Bölüm ','Chapter ')+s.levels.hall+'/15 · '+(s.levels.hall<=2?T('İlk yatırımlar','First investments'):s.levels.hall<=5?T('Üretim ve lojistik','Production and logistics'):s.levels.hall<=8?T('Sosyal altyapı','Social infrastructure'):s.levels.hall<=11?T('Bölgesel ulaşım ve eğitim','Regional access and education'):T('Akıllı ve sürdürülebilir kent','Smart sustainable city'));guide.append(el('strong',chapter),el('p',s.day===1?T('İlk adım: tarlayı seç, buğday ek ve sipariş panosunda mevcut ürünü sat. İnşaatlar için kereste atölyesini aç.','First: select the field, plant wheat, sell existing produce on the order board, and build a timber workshop.'):(goals?T('Üret, sipariş tamamla ve belediye hedeflerini yerine getir.','Produce goods, complete orders and meet town hall goals.'):T('Altı kent göstergesini de en az 65 yap.','Raise all six city indicators to at least 65.'))));}
const mh=$('metrics');mh.replaceChildren();for(const k of ['water','power','farm','nature','access','housing']){const item=el('div'),bar=el('progress');bar.max=100;bar.value=c[k];bar.setAttribute('aria-label',sectorName(k));item.append(el('small',sectorName(k)),el('strong',c[k]+'/100'),bar);mh.append(item);}mh.append(el('div',T('Nüfus: ','Population: ')+c.pop),el('div',T('Memnuniyet: ','Satisfaction: ')+c.satisfaction+'%'),el('div',T('İşsizlik: ','Unemployment: ')+c.unemployment+'%'));geoStoryOverview(c);renderExtras(c);renderFun();renderTasks();renderProgress();cloudControls.localize();
const gb=$('goalBody');gb.replaceChildren();if(goals){const list=el('ul',undefined,'goal-list');list.append(el('li',(s.ordersDone>=goals.orders?'✓ ':'○ ')+T('Sipariş','Orders')+' '+s.ordersDone+'/'+goals.orders));for(const [id,l] of Object.entries(goals.levels))list.append(el('li',(s.levels[id]>=l?'✓ ':'○ ')+name(find(id))+' '+s.levels[id]+'/'+l));gb.append(list,button(T('Belediyeye git','Go to town hall'),()=>choose('hall',false),false,hallReady(s)));}else gb.append(el('p',T('Son hedef: tüm altı gösterge ≥ 65.','Final goal: all six indicators ≥ 65.')));
const ob=$('orderBody');ob.replaceChildren(geoBox(geoLessons.market,['Yerel ürünün pazara ulaşması için hangi altyapı gerekir?','What infrastructure is needed for local goods to reach markets?']),el('p',T('Belediye günü başına 3 sipariş · 45 sn teslim aralığı · kalan: ','3 orders per municipal day · 45s cooldown · remaining: ')+orderAvailability(s).remaining+' · '+T('depo ','storage ')+capacity(s),'caption'));if(orderAvailability(s).wait)ob.append(timerNode('p',T('Yeni teslimat: ','Next delivery: '),{readyAt:s.economy.lastOrderAt+45000},'caption'));for(const o of orders(s)){const row=el('div',undefined,'item');row.append(el('strong',goodsIcon[o.good]+' '+o.amount+' '+goodsName(o.good)+' → 🪙 '+o.reward),button(T('Teslim et','Deliver'),()=>action(deliver(s,o.id,Date.now()),T('Sipariş teslim edildi!','Order delivered!')),!orderAvailability(s).remaining||!!orderAvailability(s).wait||s.goods[o.good]<o.amount));ob.append(row);}
const bl=$('buildList');bl.replaceChildren();for(const p of PLOTS)bl.append(button(name(p)+' · '+(s.levels[p.id]?'LV '+s.levels[p.id]:p.unlock>s.levels.hall?'🔒 LV '+p.unlock:'＋'),()=>choose(p.id,false)));
const log=$('log');log.replaceChildren();for(const x of s.log.slice(0,12)){const title=find(x.id)?name(find(x.id)):'';const message={build:T('İnşaat başladı','Construction started')+' · '+title,complete:T('İnşaat tamamlandı','Construction complete')+' · '+title+' LV '+x.target,plant:T('Üretim başladı','Production started')+' · '+title,harvest:T('Hasat','Harvest')+' · '+x.amount+' '+goodsName(x.good),order:T('Sipariş geliri','Order revenue')+' · +'+x.amount,win:T('Hedef tamamlandı','Goal completed'),move:T('Yapı taşındı','Building moved')+' · '+title,land:T('Arazi açıldı','Land unlocked'),disaster:'⚠ '+T('Afet hasarı','Hazard damage')+' · '+title,repair:T('Onarım tamamlandı','Repair complete')+' · '+title,quest:T('Görev ödülü','Quest reward')+' · +'+x.amount,tech:T('Teknoloji tamamlandı','Technology complete')+' · '+(TECHS.find(t=>t.id===x.id)?.name[lang==='tr'?0:1]||'')}[x.key]||'';log.append(el('p',T('Gün ','Day ')+x.day+' · '+message,'caption'));}
renderMap();renderSelected();}

function openRescue(id){const board=rescueBoard(s,id);if(!board)return;mini={id,board,path:[board.start]};const d=$('rescueDialog');paintRescue();if(!d.open)d.showModal();}
function renderExtras(c){const locale=lang==='tr'?0:1,ss=season(s),seasonNames={spring:T('İlkbahar','Spring'),summer:T('Yaz','Summer'),autumn:T('Sonbahar','Autumn'),winter:T('Kış','Winter')};$('season').textContent=seasonNames[ss]+' · '+T('İnşaat ekibi ','Builders ')+s.jobs.length+'/'+crews(s);$('night').textContent=night?T('Gündüz','Day view'):T('Gece','Night view');$('sound').textContent=sound?T('Ses açık','Sound on'):T('Ses kapalı','Sound off');$('lite').textContent=lite?T('Hafif mod açık','Lite on'):T('Hafif mod','Lite mode');$('extrasTitle').textContent=T('Şehir yönetimi ve kaynaklar','City management and resources');$('techTitle').textContent=T('Teknoloji araştırmaları','Technology research');$('questTitle').textContent=T('Karakter görevleri ve başarımlar','Character quests and achievements');$('backupTitle').textContent=T('Kayıt ve yedekleme','Save and backup');const inv=$('inventory');inv.replaceChildren();for(const k of GOODS.slice(4))inv.append(el('div',goodsIcon[k]+' '+goodsName(k)+': '+s.goods[k]+'/'+capacity(s)));const citybox=$('cityExtra');citybox.replaceChildren(geoBox(geoLessons.house2,['Araziyi genişletmek yerine mevcut alanı daha verimli kullanabilir misin?','Could you use existing land more efficiently instead of expanding?']),el('p',T('Eğitim ','Education ')+c.education+'% · '+T('Sağlık ','Health ')+c.health+'% · '+T('Güvenlik ','Safety ')+c.safety+'%'));const sel=el('select');sel.setAttribute('aria-label',T('Vergi düzeyi','Tax level'));for(const [i,l] of [T('Düşük vergi','Low tax'),T('Normal vergi','Normal tax'),T('Yüksek vergi','High tax')].entries()){const opt=el('option',l);opt.value=i;sel.append(opt);}sel.value=s.tax;sel.onchange=()=>action(setTax(s,Number(sel.value)),T('Vergi güncellendi.','Tax updated.'));citybox.append(sel,el('p',T('Arazi genişletme ','Land expansion ')+s.land+'/2'),button(T('Arazi aç','Expand land')+' · '+([70,125][s.land]||'—')+' 🪙',()=>action(expandLand(s),T('Arazi açıldı.','Land unlocked.')),s.land===2||s.coins<([70,125][s.land]||0)||s.levels.hall<(s.land===0?3:8)),el('p',T('Açılan parsellerde yapıları taşıyabilirsin.','Move buildings onto newly unlocked tiles.'),'caption'));const riskNames={flood:T('Taşkın','Flood'),drought:T('Kuraklık','Drought'),power:T('Elektrik','Power'),traffic:T('Trafik','Traffic')};citybox.append(el('h3',T('Afet riskleri','Hazard risk')));for(const [k,v] of Object.entries(risks(s)))citybox.append(el('p',riskNames[k]+': '+v+'/100'));for(const [id,k] of Object.entries(s.damage))citybox.append(button('⚠ '+name(find(id))+' · '+riskNames[k]+' · '+T('Onar','Repair'),()=>choose(id,true)));
const tech=$('techBody');tech.replaceChildren();for(const t of TECHS){const row=el('div',undefined,'item');row.append(el('strong',t.name[locale]+' · LV '+t.level),el('p',t.desc[locale],'caption'),geoBox(geoTech[t.id]||geoLessons.hall));const status=s.tech.includes(t.id)?T('Tamamlandı','Complete'):s.research?.id===t.id?T('Kalan: ','Remaining: ')+fmtSeconds((s.research.readyAt-Date.now())/1000):T('Araştır','Research')+' · '+t.cost+' 🪙 / '+fmtSeconds(researchSeconds(t));const tb=button(status,()=>action(research(s,t.id,Date.now()),T('Araştırma başladı.','Research started.')),s.tech.includes(t.id)||!!s.research||s.levels.hall<t.level||s.coins<t.cost);if(s.research?.id===t.id){tb.dataset.timerAt=String(s.research.readyAt);tb.dataset.timerPrefix=T('Kalan: ','Remaining: ');}row.append(tb);tech.append(row);}
const qb=$('questBody');qb.replaceChildren();for(const q of quests(s)){if(q.id==='secret'&&s.levels.hall<8)continue;const row=el('div',undefined,'item');row.append(el('strong',q.who[locale]),el('p',q.label[locale]),button(s.claimed.includes(q.id)?T('Ödül alındı','Claimed'):T('Ödül al','Claim reward')+' · '+q.reward+' 🪙',()=>action(claimQuest(s,q.id),T('Görev tamamlandı.','Quest complete.')),!q.done||s.claimed.includes(q.id)));qb.append(row);}const badges={legacy5:T('V50 ustası','V50 veteran'),hall5:T('Kasaba kurucusu','Town founder'),hall10:T('Şehir mimarı','City architect'),hall15:T('2050 yöneticisi','2050 leader'),trade:T('Tüccar','Merchant'),science:T('Bilim öncüsü','Science pioneer'),green:T('Yeşil kent','Green city')};qb.append(el('p','🏅 '+(s.badges.map(x=>badges[x]).join(' · ')||T('Henüz başarım yok','No achievements yet'))));if(s.ending){const endings={balanced:T('Dengeli şehir','Balanced city'),green:T('Yeşil dönüşüm','Green transformation'),trade:T('Ticaret merkezi','Trade hub'),growth:T('Büyüyen kent','Growing city')};qb.append(el('h3',T('Hikâye sonu: ','Ending: ')+endings[s.ending]));}}
function exportSave(){try{const blob=new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='surdurulebilir-sehirler-ulukent-kayit.json';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);}catch{$('toast').textContent=T('Yedek oluşturulamadı.','Could not export save.');}}
async function importSave(file){if(!file||file.size>200000)return;try{const n=migrateSave(JSON.parse(await file.text()),Date.now());if(!n)throw Error('invalid');if(confirm(T('Mevcut ilerleme yedekteki kayıtla değiştirilsin mi?','Replace current progress with the backup?'))){cloudControls.unlink();setFirstGuide(false);placing=false;selected='hall';action(tickReal(n),T('Yedek geri yüklendi.','Backup restored.'));}}catch{$('toast').textContent=T('Geçersiz kayıt dosyası.','Invalid save file.');}}


function paintRescue(){if(!mini)return;const {id,board,path}=mini,host=$('rescueGrid'),last=path.at(-1);$('rescueTitle').textContent='🎮 '+MINI_NAMES[board.type][lang==='tr'?0:1];$('rescueHint').textContent=T('Başlangıçtan hedefe bitişik kareleri seçerek hat oluştur. Engel yok, çapraz yok; en fazla 9 kare. Başarılı olursan yapı ücretsiz onarılır.','Connect adjacent tiles from start to target. No obstacles or diagonals; at most 9 tiles. Success repairs the building free.');$('rescueGeo').replaceChildren(geoBox(geoHazards[s.damage[id]]||geoLessons.resilience,['Onarım sonrası aynı hasarın tekrar oluşmaması için hangi önlem alınmalı?','What prevention measure could reduce repeated damage after repair?']));$('rescueCount').textContent=path.length+'/'+board.max;host.replaceChildren();for(let i=0;i<25;i++){const adjacent=Math.abs(i%5-last%5)+Math.abs(Math.floor(i/5)-Math.floor(last/5))===1;const blocked=board.block.includes(i),used=path.includes(i);const b=button(i===board.start?'⚑':i===board.end?'🏁':blocked?'🧱':used?'●':'·',()=>{if(path.length>=board.max||!adjacent||blocked||used)return;path.push(i);paintRescue();},blocked||used||!adjacent||path.length>=board.max);b.className='rescue-cell'+(used?' route':'')+(blocked?' blocked':'')+(i===board.end?' target':'');b.setAttribute('aria-label',T('Kare ','Tile ')+(i+1));host.append(b);}$('rescueReset').textContent=T('Yolu sıfırla','Reset path');$('rescueDone').textContent=T('Hattı tamamla','Complete route');$('rescueDone').disabled=last!==board.end;$('rescueClose').textContent=T('Vazgeç','Cancel');}
function renderFun(){const local=lang==='tr'?0:1,f=s.fun,ev=f?.event,box=$('eventCard');box.replaceChildren();box.hidden=!ev;if(ev){const event=EVENTS[ev.type];box.append(el('small',T('ŞEHRİN GÜNDEMİ','CITY EVENT'),'tag'),el('h2',event.title[local]),el('p',event.desc[local]),geoBox(geoEvents[ev.type]||geoLessons.hall,['Kısa vadeli kazanç ile uzun vadeli çevresel ve toplumsal etkileri karşılaştır.','Compare short-term gains with long-term environmental and social effects.']));for(const [i,c] of event.choices.entries()){const effects=[c.coins?'🪙 '+(c.coins>0?'+':'')+c.coins:'',c.trust?'♥ '+(c.trust>0?'+':'')+c.trust:'',c.green?'🌳 '+(c.green>0?'+':'')+c.green:'',c.industry?'🏭 +'+c.industry:''].filter(Boolean).join(' · ');box.append(button(c.name[local]+(effects?' | '+effects:''),()=>action(resolveEvent(s,i),T('Kararın şehre yansıdı.','Your decision shaped the city.')),s.coins+c.coins<0));}}const b=$('bulletin');b.replaceChildren(el('h3',T('📰 Ulukent gündemi','📰 Ulukent news')));const labels={'water-low':T('Su altyapısı baskı altında','Water infrastructure under pressure'),'water-ok':T('Su altyapısı dengede','Water infrastructure stable'),'traffic-low':T('Trafik şikâyetleri artıyor','Traffic complaints growing'),'traffic-ok':T('Ulaşım akışı dengede','Transport flowing'),'green-low':T('Çevre koruması zayıf','Environmental protection weak'),'green-ok':T('Yeşil alanlar şehri destekliyor','Green spaces supporting the city')};for(const n of news(s)){const line=n.key==='event'?EVENTS[n.type].title[local]+' · '+EVENTS[n.type].choices[n.index].name[local]:n.key==='elected'?T('Halktan alınan yeni yetki: ','Mandates earned: ')+n.value:labels[n.key]+' · '+n.value+'/100';b.append(el('p',line,'caption'));}const secrets=f?.discoveries||0;b.append(el('small',T('Gizli keşifler: ','Hidden discoveries: ')+secrets+' · '+T('Ücretsiz afet çözümleri: ','Free hazard rescues: ')+(f?.rescues||0)));$('secretHint').textContent=secretTile(s)?T('✨ Haritada sürpriz bir işaret belirdi!','✨ A surprise marker appeared on the map!'):'';$('quickActions').replaceChildren();const quick=$('quickActions');quick.append(button(T('🏛 Belediye','Town hall'),()=>choose('hall',true)),button(T('🌾 Tarla','Field'),()=>choose('field',true)),button(T('🪵 Kereste','Timber'),()=>choose('wood',true)),button(T('🛒 Siparişler','Orders'),()=>{$('orders').open=true;$('orders').scrollIntoView({block:'center'});}));for(const id of Object.keys(s.damage))quick.append(button('⚠ '+name(find(id)),()=>openRescue(id)));const a=$('startAll');a.textContent=T('Üretime başla','Start production');a.disabled=!PLOTS.some(p=>canProduce(s,p.id)&&!s.crops[p.id]);}

function renderTasks(){const board=taskBoard(s),host=$('taskList'),wait=$('taskWait'),blocked=$('taskBlocked'),local=lang==='tr'?0:1;
 $('taskTitle').textContent=T('📋 Yapılması gerekenler','📋 Next actions')+' · '+board.ready.length;
 $('taskHint').textContent=T('Öncelikli işleri buradan başlat. Altın, malzeme ve süreler değişmez.','Start priority tasks here. Costs and timers are unchanged.');
 $('taskWaitTitle').textContent=T('Devam eden işler','In progress')+' ('+board.active.length+')';
 $('taskBlockedTitle').textContent=T('Eksikler ve hedefler','Requirements and goals')+' ('+board.blocked.length+')';
 host.replaceChildren();wait.replaceChildren();blocked.replaceChildren();
 const building=id=>name(find(id)),techName=id=>TECHS.find(t=>t.id===id)?.name[local]||id;
 const meta=(x)=>{const a=[];if(x.cost)a.push('🪙 '+x.cost.coins+' · 🪵 '+x.cost.wood+' · 🪨 '+x.cost.stone);if(x.coins!=null)a.push('🪙 '+x.coins);if(x.inputs&&Object.keys(x.inputs).length)a.push(Object.entries(x.inputs).map(([k,v])=>goodsIcon[k]+' '+v).join(' · '));if(x.seconds!=null)a.push(fmtSeconds(x.seconds));return a.join(' · ');};
 const status={funds:T('Malzeme veya altın eksik','Need coins or materials'),crew:T('İnşaat ekibi meşgul','Builder busy'),busy:T('Üretim veya inşaat sürüyor','Work in progress'),locked:T('Belediye seviyesi yetersiz','Town hall level too low'),land:T('Arazi açılmalı','Expand land'),damage:T('Önce hasarı onar','Repair damage first'),goal:T('Hedefleri tamamla','Complete goals'),max:T('En yüksek seviye','Maximum level')};
 function row(parent,title,detail,btn,fn){const d=el('div',undefined,'task-row'),info=el('div');info.append(el('strong',title));if(detail)info.append(typeof detail==='string'?el('small',detail,'caption'):detail);d.append(info);if(btn)d.append(button(btn,fn,false,true));parent.append(d);}
 for(const x of board.ready){if(x.kind==='harvest')row(host,'✓ '+goodsIcon[x.good]+' '+building(x.id),x.amount+' '+goodsName(x.good),T('Topla','Collect'),()=>action(harvest(s,x.id),T('Ürün toplandı.','Goods collected.')));else if(x.kind==='produce')row(host,goodsIcon[x.good]+' '+building(x.id),meta(x)+' → '+x.amount+' '+goodsName(x.good),T('Başlat','Start'),()=>action(startProduction(s,x.id,Date.now()),T('Üretim başladı.','Production started.')));else if(x.kind==='build')row(host,'🏗 '+building(x.id)+' → LV '+x.target,meta(x),s.levels[x.id]?T('Yükselt','Upgrade'):T('İnşa et','Build'),()=>action(build(s,x.id,Date.now()),T('İnşaat başladı.','Construction started.')));else if(x.kind==='deliver')row(host,'📦 '+x.amount+' '+goodsName(x.good),'+'+x.reward+' 🪙',T('Teslim et','Deliver'),()=>action(deliver(s,x.id,Date.now()),T('Sipariş teslim edildi.','Order delivered.')));else if(x.kind==='claim'){const q=quests(s).find(q=>q.id===x.id);row(host,'🎁 '+q.who[local],q.label[local]+' · +'+x.reward+' 🪙',T('Ödülü al','Claim'),()=>action(claimQuest(s,x.id),T('Ödül alındı.','Reward claimed.')));}else if(x.kind==='rescue')row(host,'⚠ '+building(x.id),T('Hasarı ücretsiz çöz','Resolve damage free'),T('Çöz','Solve'),()=>openRescue(x.id));else if(x.kind==='research')row(host,'🔬 '+techName(x.id),meta(x),T('Araştır','Research'),()=>action(research(s,x.id,Date.now()),T('Araştırma başladı.','Research started.')));else if(x.kind==='land')row(host,'🗺 '+T('Arazi genişlet','Expand land'),x.price+' 🪙',T('Aç','Unlock'),()=>action(expandLand(s),T('Arazi açıldı.','Land unlocked.')));else if(x.kind==='event')row(host,'📰 '+EVENTS[x.id].title[local],T('Kararın şehri etkiler','Your decision affects the city'),T('Karar ver','Decide'),()=>$('eventCard').scrollIntoView({block:'center',behavior:'smooth'}));else if(x.kind==='day')row(host,'☀ '+T('Yeni belediye günü','New municipal day'),T('Gelir ve yeni sipariş hakkı','Income and new order allowance'),T('İlerle','Advance'),()=>action(advanceMunicipal(s,Date.now()),T('Yeni gün başladı.','A new day has started.')));}
 for(const x of board.active){const title=x.kind==='research'?'🔬 '+techName(x.id):x.kind==='build'?'🏗 '+building(x.id)+' → LV '+x.target:goodsIcon[x.good]+' '+building(x.id);const detail=Number.isFinite(x.readyAt)?timerNode('small',T('Kalan: ','Remaining: '),x,'caption'):T('Devam ediyor','In progress');row(wait,title,detail);}
 if(!board.active.length)wait.append(el('p',T('Şu anda devam eden iş yok.','No active work.'),'caption'));
 for(const x of board.blocked){if(x.kind==='orderGoal')row(blocked,T('Belediye için sipariş hedefi','Town hall order goal'),T('Kalan: ','Remaining: ')+x.remaining);else if(x.kind==='storage')row(blocked,goodsIcon[x.good]+' '+goodsName(x.good),T('Depo dolu; önce ürün sat.','Storage full; sell goods first.'));else if(x.kind==='land')row(blocked,T('Arazi genişletme','Land expansion'),T('Gerekli altın: ','Coins required: ')+x.price);else row(blocked,building(x.id)+(x.target?' → LV '+x.target:''),(status[x.status]||T('Hammadde veya altın eksik','Need materials or coins'))+(meta(x)?' · '+meta(x):''));}
 if(!board.blocked.length)blocked.append(el('p',T('Eksik hedef yok.','No blocked goals.'),'caption'));
}
function setFirstGuide(open){
  firstGuide=open;
  try{if(!sharedMode)localStorage.setItem(guideKey,open?'open':'closed');}catch{}
}
function renderFirstGuide(){
  const panel=$('firstGuide'),title=$('firstGuideTitle'),toggle=$('guideToggle'),body=$('firstGuideActions');
  panel.hidden=!firstGuide;
  toggle.hidden=firstGuide||s.levels.hall>2;
  toggle.textContent=T('İlk gün rehberi','First-day guide');
  toggle.setAttribute('aria-expanded',String(firstGuide));
  toggle.setAttribute('aria-controls',panel.id);
  toggle.onclick=()=>{setFirstGuide(true);renderFirstGuide();title.focus();};
  $('labLink').textContent=T('Şehir Denemeleri','City trials');
  if(!firstGuide)return;
  title.tabIndex=-1;
  title.textContent=s.ordersDone?T('İlk yatırımın','Your first investment'):T('İlk belediye siparişi','First municipal order');
  const text=$('firstGuideText');
  const crop=s.crops.field, order=orders(s).find(o=>o.id==='bread');
  body.replaceChildren();
  function run(next,message,complete=false){
    if(next&&complete)setFirstGuide(false);
    action(next,message);
    if(firstGuide)title.focus({preventScroll:true});
    else if(next)$('viewport').focus({preventScroll:true});
  }
  if(!s.ordersDone){
    text.textContent=T('Haritandaki tarladan buğday topla veya depodan 6 buğday teslim et.','Grow wheat in your field or deliver 6 wheat from storage.');
    if(crop&&!workReady(s,crop)&&Number.isFinite(crop.readyAt)){
      text.replaceChildren(timerNode('span',T('Hasada ','Harvest in '),crop));
    }
    body.append(crop?button(T('Buğdayı topla','Harvest wheat'),()=>run(harvest(s,'field'),T('Buğday toplandı.','Wheat harvested.')),
      !workReady(s,crop)||s.goods.wheat>=capacity(s),true):
      button(T('Buğday ek · 3 altın','Plant wheat · 3 coins'),()=>run(startProduction(s,'field',Date.now()),T('Buğday ekildi.','Wheat planted.')),!canProduce(s,'field'),true));
    if(order)body.append(button(T('6 buğday teslim et','Deliver 6 wheat')+' · +'+order.reward+' 🪙',
      ()=>run(deliver(s,order.id,Date.now()),T('İlk sipariş tamamlandı.','First order completed.')),s.goods.wheat<order.amount||!orderAvailability(s).remaining||!!orderAvailability(s).wait));
  }else{
    text.textContent=T('Deniz: Tek ekibin var. Önce suyu mu güçlendirelim, tarlayı mı büyütelim?','Deniz: You have one crew. Strengthen the water center or expand the field first?');
    for(const id of ['water','field']){
      const status=buildStatus(s,id), price=cost(s,id);
      const queue=status==='crew'&&buildStatus(s,id,true)==='ok'&&(s.progress?.builds.length??0)<3;
      if(s.levels[id]>=2)continue;
      body.append(button((id==='water'?T('Suyu güçlendir','Strengthen water'):T('Tarlayı büyüt','Expand field'))+
        ' · '+price.coins+' 🪙 · '+price.wood+' 🪵 · '+price.stone+' 🪨'+(queue?' · '+T('Sıraya al','Queue'):''),
        ()=>run(queue?queueBuild(s,id):build(s,id,Date.now()),queue?T('Yatırım sıraya alındı.','Investment queued.'):
          T('İlk yatırım başladı.','First investment started.'),true),status!=='ok'&&!queue,true));
    }
  }
  body.append(button(T('Rehberi kapat','Close guide'),()=>{setFirstGuide(false);renderFirstGuide();if(!toggle.hidden)toggle.focus();else $('viewport').focus();}));
}
function renderShortcuts(){
  const host=$('shortcutActions'), now=Date.now();
  function shortcut(next,message){
    action(next,message);
    $('shortcutResult').textContent=$('toast').textContent;
  }
  $('shortcutTitle').textContent=T('Tek tıkla şehir işlemleri','One-click city actions');
  const fields=['field','field2'];
  const plant=fields.find(id=>!s.crops[id]&&canProduce(s,id));
  const ripe=fields.filter(id=>workReady(s,s.crops[id],now)&&s.goods.wheat<capacity(s));
  const waiting=fields.map(id=>s.crops[id]).filter(j=>j?.readyAt>now).sort((a,b)=>a.readyAt-b.readyAt)[0];
  host.replaceChildren(
    button(T('Buğday ek','Plant wheat'),()=>shortcut(startProduction(s,plant,Date.now()),T('Buğday ekildi.','Wheat planted.')),!plant,true),
    button(T('Buğdayı topla','Harvest wheat'),()=>{
      const at=Date.now();
      const next=fields.reduce((state,id)=>harvest(state,id,at)||state,s);
      shortcut(next===s?null:next,T('Buğday toplandı.','Wheat harvested.'));
    },!ripe.length,true),
    button(T('Hazır tüm ürünleri topla','Collect all ready goods'),()=>shortcut(collectAll(s),T('Hazır ürünler toplandı.','Ready goods collected.')),
      !Object.values(s.crops).some(job=>workReady(s,job,now)&&s.goods[job.good]<capacity(s))),
  );
  for(const id of ['field','water','hall']){
    const label=name(find(id))+' → '+(s.levels[id]+1), state=buildStatus(s,id), price=cost(s,id);
    if(state==='max')continue;
    const queued=state==='crew'&&buildStatus(s,id,true)==='ok'&&(s.progress?.builds.length??0)<3;
    const copy=queued?T('Sıraya al','Queue'):T('Yükselt','Upgrade');
    host.append(button(copy+' · '+label+' · '+price.coins+' 🪙, '+price.wood+' 🪵, '+price.stone+' 🪨',
      ()=>shortcut(queued?queueBuild(s,id):build(s,id,Date.now()),queued?T('İnşaat sıraya alındı.','Construction queued.'):T('Yükseltme başladı.','Upgrade started.')),
      state!=='ok'&&!queued));
  }
  const status=$('shortcutHint');
  status.replaceChildren();
  if(waiting)status.append(timerNode('span',T('Buğday hasadına ','Wheat ready in '),waiting));
  else if(!plant&&!ripe.length)status.textContent=T('Ekim için boş, çalışır bir tarla ve 3 altın gerekir.','Planting requires a free, working field and 3 coins.');
}
function renderDistricts(){
  const locale=lang==='tr'?0:1, host=$('districtBody');
  $('districtTitle').textContent=T('Mahalleler ve şehir olayları','Districts and city events');
  host.replaceChildren();
  const projects={bus:T('Otobüs hattı · erişim +8, günlük gider +2','Bus route · access +8, daily upkeep +2'),
    walk:T('Yaya bağlantısı · erişim +5, okul ve yeni mahalle yakın olmalı','Walking link · access +5, school and new neighborhood must be close'),
    shade:T('Gölgelik alan · doğa +4','Shade shelters · nature +4'),
    local:T('Yerel ürün alımı · 6 buğday, buğday siparişleri +4 altın','Buy local · 6 wheat, wheat orders earn +4 coins'),
    storage:T('Depoyu genişlet · her ürüne +10 kapasite, depo seviye 2','Expand storage · +10 per product, warehouse level 2')};
  function picture(file,alt){
    const img=el('img',undefined,'story-art');
    img.src=artRoot+file;img.alt=alt;img.loading='lazy';img.decoding='async';
    img.width=1536;img.height=1024;
    return img;
  }
  function trial(link,label){
    const a=el('a',label);a.href='/story-lab/#'+link;return a;
  }
  const headlines={
    'district-project':entry=>DISTRICTS[entry.id]?.name[locale]+T(' projesi başladı.',' project began.'),
    'flood-preparation':()=>T('Delta taşkın hazırlıkları başladı.','Delta flood preparation began.'),
    'delta-rain':()=>T('Yağmur deltaya ulaştı.','Rain reached the delta.'),
    'delta-rebuilt':()=>T('Delta toparlanması tamamlandı.','Delta recovery finished.'),
    'bridge-opened':()=>T('Ortak köprü açıldı.','Alliance bridge opened.'),
  };
  const recent=s.log.filter(entry=>Object.hasOwn(headlines,entry.key)).slice(0,2);
  if(recent.length){
    const summary=el('section');
    summary.append(el('h3',T('Şehirde son gelişmeler','Recent city changes')));
    for(const item of recent)summary.append(el('p',T('Gün ','Day ')+item.day+' · '+headlines[item.key](item)));
    host.append(summary);
  }
  for(const id of Object.keys(DISTRICTS)){
    const district=districtNeeds(s,id);
    const section=el('section');
    section.append(el('h3',DISTRICTS[id].name[locale]),geoBox(id==='school'?geoLessons.school:id==='market'?geoLessons.market:geoLessons.park));
    if(!district)section.append(el('p',id==='market'?T('Önce pazar binasını inşa et.','Build the market first.'):T('Önce okulu inşa et.','Build the school first.')));
    else{
      if(id==='school')section.append(picture('okul-mahallesi.webp',T('Okul, otobüs durağı ve yaya yolu','School, bus stop and walking route')));
      section.append(el('p',district.issue==='traffic'?T('Okul çıkışında trafik birikiyor.','Traffic builds up after school.'):district.issue==='supply'?
        T('Hasan: Tezgâhları bugün yerel ürünle doldurabiliriz. Depoyu büyütmek ise sonraki hasatlara yer açar.','Hasan: We can stock the stalls with local goods today, or expand the warehouse for future harvests.'):
        T('Nehir kıyısında gölge yetersiz.','The riverbank lacks shade.')));
      for(const choice of district.issue==='traffic'?['bus','walk']:district.issue==='supply'?['local','storage']:['shade']){
        section.append(button(projects[choice]+' · '+(district.project===choice?T('Etkin','Active'):OPTIONS[choice]+' 🪙'),
          ()=>action(buildDistrictProject(s,id,choice),T('Mahalle projesi açıldı.','District project opened.')),
          !canDistrictProject(s,id,choice)));
      }
      const replies={bus:T('Deniz: Okul çıkışında kuyruk kısaldı. Hat için her gün 2 altın ayırıyoruz.','Deniz: The after-school queue is shorter. We set aside two coins a day for the bus.'),walk:T('Bir öğrenci: Artık iki mahalle arasında yürüyerek okula gidebiliyorum.','A student: I can now walk to school between the two districts.'),shade:T('Bir mahalleli: Öğlenleri artık nehir kıyısında oturabiliyoruz.','A resident: We can sit by the river at midday now.')};
      const reply=districtFeedback(s,id);
      if(reply)section.append(el('p',reply==='local'?T('Hasan: Tezgâhlardaki buğday daha hızlı alıcı buluyor.','Hasan: Wheat is selling faster at the stalls.'):
        reply==='storage'?T('Bir esnaf: Yeni depoda bir sonraki hasada da yer var.','A merchant: There is space for the next harvest in the new warehouse.'):replies[reply]));
      if(id==='school'&&s.levels.road<2)section.append(el('p',T('Otobüs için ulaşım merkezi 2. seviyeye ulaşmalı.','The bus requires transport hub level 2.'),'caption'));
    }
    host.append(section);
  }
  const section=el('section'), event=floodWeek(s);
  section.append(el('h3',T('Deltada Taşkın Haftası','Delta Flood Week')));
  if(!event){
    section.append(el('p',T('Deltayı keşfettikten sonra yağmura hazırlanmak için üç belediye günün olacak.','After discovering the delta, you get three municipal days to prepare for rain.')));
    section.append(button(T('Taşkın haftasını başlat','Start flood week'),()=>action(startFloodWeek(s),T('Hazırlık başladı.','Preparations started.')),s.progress?.regions!==2));
    const practice=el('p');
    practice.append(trial('deneme',T('Misafir olarak taşkın denemesini oyna','Play the flood trial as a guest')));
    section.append(practice);
  }else if(event.impact===null){
    section.append(el('p',T('Yağmura kalan belediye günü ','Municipal days until rain ')+(event.started+3-s.day)));
    const labels={wetland:T('Sulak alan tamponu','Wetland buffer'),drainage:T('Drenaj hazırlığı','Prepare drainage'),neighbors:T('Mahalle hazırlığı','Prepare residents')};
    for(const [id,price] of Object.entries(PREPARE)){
      section.append(button(labels[id]+' · '+(event.prep[id]?T('Hazır','Ready'):price+' 🪙'),
        ()=>action(prepareFlood(s,id),T('Hazırlık tamamlandı.','Preparation complete.')),event.prep[id]||s.coins<price));
    }
    const memory=farmerMemory(s);
    section.append(el('p',memory===0?T('Hasan: Sulama desteğini hatırlıyorum. Kıyıyı komşularla ben hazırlayacağım.','Hasan: I remember your irrigation grant. I’ll prepare the bank with the neighbors.'):
      memory===2?T('Hasan: Su talebimizi ertelemiştin. Bu kez kıyı için belediye ekibine ihtiyacımız var.','Hasan: You put our water request on hold. We’ll need a municipal crew at the bank this time.'):
        T('Hasan: Kıyıdaki komşular yağmurdan önce bir hazırlık ekibi bekliyor.','Hasan: The riverside neighbors are waiting for a preparation crew.')));
  }else{
    section.append(picture('delta-once-sonra.webp',T('Yağmurdan önce ve sonra delta','The delta before and after the rain')));
    const affected={garden:T('bahçeler','gardens'),crossing:T('geçit','crossing'),bank:T('kıyı','riverbank')};
    section.append(el('p',event.affected.length?T('Selin: Su şu bölgelere ulaştı ','Selin: Floodwater reached the ')+event.affected.map(id=>affected[id]).join(', '):
      T('Selin: Önlemler işe yaradı. Su, yerleşim alanına ulaşmadı.','Selin: The measures worked. Floodwater stayed out of the residential area.')));
    if(event.recovered)section.append(el('p',T('Toparlanma tamamlandı.','Recovery complete.')));
    else if(s.day===event.impact)section.append(el('p',T('Toparlanma görevleri sonraki belediye günü açılır.','Recovery tasks unlock the next municipal day.')));
    for(const item of recoveryOptions(s)){
      const labels={inspect:T('Kıyıyı denetle','Inspect the bank'),supplies:T('Mahalleye buğday gönder','Send wheat to residents'),crossing:T('Geçidi onar','Repair the crossing')};
      section.append(button(labels[item.id]+(item.good?' · '+item.amount+' '+goodsName(item.good):''),
        ()=>action(recoverDistrict(s,item.id),T('Toparlanma görevi tamamlandı.','Recovery task completed.')),item.good&&s.goods[item.good]<item.amount));
    }
  }
  if(farmerHelpedInDrought(s))section.append(el('p',T('Hasan: Sulama desteğinin karşılığını kuraklıkta tarlaya su taşıyarak verdik.','Hasan: We returned the irrigation grant by bringing water to the field during the drought.')));
  host.append(section);
  if(bridgeBuilt(s)){
    const bridge=el('section');
    bridge.append(el('h3',T('Ortak köprü açıldı','Alliance bridge opened')),
      picture('kopru-acilisi.webp',T('Köprü açılışındaki mahalle sakinleri','Residents at the bridge opening')),
      el('p',T('Köprü için taş siparişi artık sipariş panosunda.','The bridge stone order is available on the order board.')));
    host.append(bridge);
  }
}
function renderProgress(){
  renderFirstGuide();
  renderDistricts();
  renderShortcuts();
  const locale=lang==='tr'?0:1, p=s.progress;
  const host=$('progressBody'), title=$('progressTitle');
  const xp=p?.xp??0;
  title.textContent=T('Şehir ilerlemesi','City progression')+' · '+T('Seviye ','Level ')+playerLevel(xp)+' · '+xp+' XP';
  const grid=el('div',undefined,'progress-grid');
  host.replaceChildren(grid);
  if(offlineReport?.coins||offlineReport?.goods){
    host.prepend(el('p',T('Çevrimdışı kazanç','Offline earnings')+' · '+offlineReport.coins+' 🪙 · '+offlineReport.goods+' '+T('ürün','goods'),'guide'));
  }
  const milestones=el('section');
  milestones.append(el('h3',T('Seviye ödülleri','Level rewards')));
  for(const reward of LEVEL_REWARDS){
    const claimed=p?.levelRewards?.includes(reward.level);
    milestones.append(button(T('Seviye ','Level ')+reward.level+' · '+(claimed?T('Alındı','Claimed'):reward.coins+' 🪙'),
      ()=>action(claimLevelReward(s,reward.level),T('Seviye ödülü alındı.','Level reward claimed.')),claimed||playerLevel(xp)<reward.level));
  }
  grid.append(milestones);
  const tasks=recurringQuests(s);
  for(const cadence of ['daily','weekly']){
    const col=el('section');
    col.append(el('h3',cadence==='daily'?T('Günlük görevler','Daily quests'):T('Haftalık görevler','Weekly quests')));
    col.append(el('p',cadence==='daily'?T('Her gün 00.00 UTC','Resets daily at 00:00 UTC'):T('Pazartesi 00.00 UTC','Resets Monday at 00:00 UTC'),'caption'));
    for(const q of tasks.filter(q=>q.cadence===cadence)){
      const item=el('div',undefined,'item');
      item.append(el('p',q.label[locale]+' · '+q.count+'/'+q.target),
        button(q.claimed?T('Ödül alındı','Claimed'):T('Al','Claim')+' · '+q.coins+' 🪙 · '+q.xp+' XP',
          ()=>action(claimRecurring(s,q.id),T('Görev ödülü alındı.','Quest reward claimed.')),q.claimed||q.count<q.target));
      col.append(item);
    }
    grid.append(col);
  }
  const crewsPanel=el('section');
  crewsPanel.append(el('h3',T('İnşaat ekipleri','Construction crews')),
    el('p',s.jobs.length+'/'+constructionCrews(s)+' '+T('aktif','active')+' · '+(p?.builds.length??0)+'/3 '+T('sırada','queued')));
  if(crews(s)>1){
    const picker=el('select');
    picker.setAttribute('aria-label',T('İnşaata ayrılan ekipler','Crews assigned to construction'));
    for(let i=1;i<=crews(s);i++){
      const option=el('option',String(i)+' / '+crews(s)+' '+T('ekip','crews'));
      option.value=String(i);
      option.disabled=i<s.jobs.length;
      picker.append(option);
    }
    picker.value=String(constructionCrews(s));
    picker.onchange=()=>action(assignConstructionCrews(s,Number(picker.value)),T('Ekip sayısı güncellendi.','Crew assignment updated.'));
    crewsPanel.append(picker);
  }
  for(const j of p?.builds??[]){
    const row=el('div',undefined,'item');
    row.append(el('p',name(find(j.id))),button(T('İptal et ve iade al','Cancel and refund'),()=>action(cancelQueuedBuild(s,j.id),
      T('Kuyruktaki inşaat iptal edildi.','Queued construction cancelled.')),['wood','stone'].some(g=>s.goods[g]+j.cost[g]>capacity(s))));
    crewsPanel.append(row);
  }
  grid.append(crewsPanel);
  const story=el('section');
  story.append(el('h3',T('Hikâye bölümleri','Story chapters')));const c=city(s),talk=c.water<55?['Deniz: Su şebekesi baskı altında. Yeni konutlardan önce kapasiteyi düşünelim.','Deniz: The water network is under pressure. Consider capacity before adding homes.']:c.farm<55?['Hasan: Yeni yapıların tarım üzerindeki etkisine bakalım; üretim arazisini korumamız gerek.','Hasan: Consider the impact of new buildings on farming; protect productive land.']:c.access<55?['Deniz: Ulaşım zayıflıyor. Mahalleleri birbirine bağlamak hizmetlere erişimi iyileştirebilir.','Deniz: Access is weakening. Connecting neighborhoods can improve access to services.']:['Selin: Dengeli kentleşme tek bir yatırımla bitmez; bütün göstergeleri birlikte izleyelim.','Selin: Balanced development requires monitoring all indicators together.'];story.append(el('p',talk[locale],'guide'));
  const portrait=el('img',undefined,'story-art');portrait.src=artRoot+'belediye-ekibi.webp';portrait.alt=T('Hasan, Deniz ve Selin','Hasan, Deniz and Selin');portrait.loading='lazy';portrait.decoding='async';portrait.width=1536;portrait.height=1024;story.append(portrait);
  for(const [i,chapter] of CHAPTERS.entries()){
    if(i>(p?.chapter??0))break;
    const item=el('details');
    item.append(el('summary',chapter.title[locale]));
    for(const line of chapter.lines)item.append(el('p',line[locale]));
    if(i===(p?.chapter??0))item.append(el('p',chapter.need[locale],'caption'),
      button(T('Bölümü tamamla','Finish chapter')+' · 35 XP',()=>action(finishChapter(s),T('Bölüm tamamlandı.','Chapter complete.')),!chapter.ready(s)));
    story.append(item);
  }
  grid.append(story);
  const regions=el('section');
  regions.append(el('h3',T('Bölgeler ve keşifler','Regions and exploration')));
  for(const [i,r] of REGIONS.entries()){
    regions.append(el('strong',r.name[locale]));
    if(i<(p?.regions??0))regions.append(el('p',r.story[locale]));
    else regions.append(el('p',T('Arazi ','Land ')+r.land+' · '+T('Belediye ','Town hall ')+r.hall+' · '+T('Seviye ','Level ')+r.level,'caption'),
      button(T('Keşfet','Explore')+' · '+r.cost+' 🪙',()=>action(exploreRegion(s),T('Bölge keşfedildi.','Region explored.')),
        i!==(p?.regions??0)||s.land<r.land||s.levels.hall<r.hall||playerLevel(xp)<r.level||s.coins<r.cost));
  }
  if(p?.regions===2){
    regions.append(el('h4',T('Deltanın koruma planı','Delta protection plan')));
    for(const [id,plan] of Object.entries(DELTA_PLANS)){
      if(p.deltaPlan&&p.deltaPlan!==id)continue;
      regions.append(el('p',plan.name[locale]+' · '+plan.effect[locale]));
      if(!p.deltaPlan)regions.append(button(T('Planı uygula','Apply plan')+' · '+plan.cost+' 🪙 · '+name(find(plan.plot))+' LV 2',()=>{
        if(confirm(T('Bu koruma planı kalıcı. Uygulansın mı?','This protection plan is permanent. Apply it?')))
          action(chooseDeltaPlan(s,id),T('Delta planı uygulandı.','Delta plan applied.'));
      },s.levels[plan.plot]<2||s.coins<plan.cost));
    }
  }
  grid.append(regions);
  const tool=$('decorTool');
  tool.setAttribute('aria-label',T('Dekorasyon aracı','Decoration tool'));
  tool.replaceChildren();
  for(const [key,label] of [['',T('Dekorasyon','Decoration')],...Object.entries(DECOR).map(([key,value])=>[key,value[locale]+' · 5 🪙']),['erase',T('Dekorasyonu kaldır','Remove decoration')]]){
    const option=el('option',label);option.value=key;tool.append(option);
  }
  tool.value=decorTool;
}
function zoom(){const scale=Number($('zoom').value)/100;const m=$('map');m.setAttribute('width',String(Math.round(1100*scale)));m.setAttribute('height',String(Math.round(636*scale)));}
function center(){const v=$('viewport');v.scrollLeft=Math.max(0,(v.scrollWidth-v.clientWidth)/2);v.scrollTop=Math.max(0,(v.scrollHeight-v.clientHeight)/2);}
function centerStart(){
  if(!firstGuide){center();return;}
  const v=$('viewport'),m=$('map'),[x,y]=xy(...s.positions.field);
  v.scrollLeft=Math.max(0,x/1280*m.clientWidth-v.clientWidth/2);
  v.scrollTop=Math.max(0,y/740*m.clientHeight-v.clientHeight/2);
}
const cloudControls=sharedMode?{localize(){},unlink(){}}:setupStoryOnline({T,current:()=>s,buildingName:id=>name(find(id)),bridgeReady:()=>bridgeBuilt(s),openBridge:()=>action(openAllianceBridge(s),T('Ortak köprü açıldı.','Alliance bridge opened.')),restore:raw=>{
 const migrated=migrateSave(raw,Date.now());if(!migrated)throw Error('invalid_save');setFirstGuide(false);placing=false;decorTool='';selected='hall';
 action(migrated,T('Bulut yedeği yüklendi.','Cloud backup restored.'));
}});
$('decorTool').onchange=e=>{decorTool=e.target.value;placing=false;renderMap();renderSelected();};
document.addEventListener('visibilitychange',()=>{
 if(sharedMode){if(!document.hidden)void sharedRefresh();return;}
 if(storageError)return;
 if(document.hidden){save();return;}
 const result=resumeStory(s);s=result.state;offlineReport=result;save();render();
});
window.addEventListener('storage',event=>{
 if(sharedMode||event.key!==key||!event.newValue)return;
 try{const next=migrateSave(JSON.parse(event.newValue),Date.now());if(next){s=next;render();}}catch{}
});
$('rescueReset').onclick=()=>{if(mini){mini.path=[mini.board.start];paintRescue();}};$('rescueClose').onclick=()=>{$('rescueDialog').close();mini=null;};$('rescueDone').onclick=()=>{if(!mini)return;const n=rescueResult(s,mini.id,mini.path);if(n){$('rescueDialog').close();mini=null;action(n,T('Afet çözüldü!','Hazard resolved!'));}};$('startAll').onclick=()=>{let n=s;for(const p of PLOTS)if(!n.crops[p.id]&&canProduce(n,p.id))n=startProduction(n,p.id,Date.now())||n;if(n!==s)action(n,T('Üretim başladı.','Production started.'));};$('night').onclick=()=>{night=!night;render();};$('sound').onclick=()=>{sound=!sound;beep();render();};$('lite').onclick=()=>{lite=!lite;render();};$('export').onclick=exportSave;$('import').onchange=e=>{void importSave(e.target.files?.[0]);e.target.value='';};$('zoom').oninput=zoom;$('center').onclick=center;$('collectAll').onclick=()=>action(collectAll(s),T('Hazır ürünler toplandı.','Ready goods collected.'));$('next').onclick=()=>action(advanceMunicipal(s,Date.now()),T('Yeni gün başladı.','A new day has started.'));$('lang').onclick=()=>{lang=lang==='tr'?'en':'tr';render();if(sharedMode)sharedGoals();};$('reset').onclick=()=>{if(sharedMode)return;if(confirm(T('Bu cihazdaki hikâye ilerlemesi silinsin mi?','Delete story progress on this device?'))){cloudControls.unlink();s=newGame();setFirstGuide(true);selected='field';save();render();centerStart();}};render();zoom();centerStart();if(sharedMode){
 $('sharedBanner').hidden=false;$('sharedPlay').inert=true;
 for(const id of ['cloudPanel','weeklyPanel','marketPanel','backup','reset','guideToggle'])$(id).hidden=true;
 $('sharedRefresh').onclick=()=>void sharedRefresh();
 void sharedRefresh();setInterval(sharedRefresh,8000);
}else if(new URLSearchParams(location.search).has('friends')){
 $('cloudPanel').open=true;$('cloudPanel').scrollIntoView({block:'start'});$('allianceList').click();
}
if(!storageError)save();if(storageError)$('toast').textContent=T('Kayıt okunamadı veya kullanılamıyor.','Local save could not be loaded or is unavailable.');
let questDay=Math.floor(Date.now()/86400000),lastCheckpoint=Date.now();let readySignature='';function readyKey(){return Object.entries(s.crops).filter(([,j])=>workReady(s,j)).map(([id])=>id).sort().join(',')+'|'+Number(!!orderAvailability(s).wait)+'|'+Number(!!municipalWait(s));}readySignature=readyKey();setInterval(()=>{if(document.hidden||(sharedMode&&(!sharedReady||sharedBusy)))return;const now=Date.now(),day=Math.floor(now/86400000);if(day!==questDay){questDay=day;renderProgress();}if(now-lastCheckpoint>=60000&&!storageError){lastCheckpoint=now;save();}const n=tickReal(s,now),key=readyKey();if(n!==s){s=n;save();readySignature=readyKey();render();return;}if(key!==readySignature){readySignature=key;render();return;}for(const node of document.querySelectorAll('[data-timer-at]'))node.textContent=node.dataset.timerPrefix+fmtSeconds((Number(node.dataset.timerAt)-Date.now())/1000);},1000);
