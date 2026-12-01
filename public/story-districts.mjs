export const DISTRICTS = {
  school:{name:['Okul mahallesi','School district'], anchor:'school', bike:'house2'},
  riverside:{name:['Nehir mahallesi','Riverside district'],anchor:'water',bike:'house'},
  market:{name:['Pazar sabahı','Market morning'],anchor:'market'},
};
export const OPTIONS={bus:28,walk:14,shade:18,local:12,storage:24};
export const PREPARE={wetland:25,drainage:24,neighbors:15};
export const FLOOD_TILES={garden:[10,8],crossing:[9,8],bank:[11,7]};
const next=s=>structuredClone(s);
const defaults=()=>({projects:{},farmer:null,festival:null,bridge:false});
const model=s=>s.districts??defaults();
const state=s=>(s.districts??=defaults());
const coin=(s,n)=>Math.min(1e9,s.coins+n);
function log(s,key,id){
  s.log.unshift({day:s.day,key,id});
  s.log=s.log.slice(0,60);
}

export function districtNeeds(s,id){
  const d=DISTRICTS[id];
  if(!d||!s.levels[d.anchor])return null;
  const project=model(s).projects[id]??null;
  return {...d,project,issue:id==='school'?'traffic':id==='market'?'supply':'heat'};
}
export function canDistrictProject(s,id,choice){
  const district=districtNeeds(s,id);
  if(!district||!Object.hasOwn(OPTIONS,choice)||district.project===choice||s.coins<OPTIONS[choice])return false;
  if(district.issue==='supply')return !district.project&&(choice==='local'?s.goods.wheat>=6:choice==='storage'&&s.levels.warehouse>=2);
  if(district.issue==='heat')return choice==='shade';
  if(choice==='bus')return s.levels.road>=2;
  if(choice!=='walk'||!s.levels[district.bike])return false;
  const [x,y]=s.positions[district.anchor], [a,b]=s.positions[district.bike];
  return Math.abs(x-a)+Math.abs(y-b)<=5;
}
export function buildDistrictProject(s,id,choice){
  if(!canDistrictProject(s,id,choice))return null;
  const n=next(s);
  state(n).projects[id]=choice;
  (n.districts.projectDays??={})[id]=s.day;
  n.coins-=OPTIONS[choice];
  if(choice==='local')n.goods.wheat-=6;
  log(n,'district-project',id);
  return n;
}
export function districtEffects(s){
  const {projects:rawProjects,festival,bridge}=model(s),projects=rawProjects??{};
  return {access:({bus:8,walk:5})[projects.school]??0,nature:projects.riverside==='shade'?4:0,
    upkeep:projects.school==='bus'?2:0, floodLoss:festival?.affected?.length&&!festival.recovered?4:0,
    bridge:bridge?3:0, marketStock:projects.market==='storage'?10:0, marketWheat:projects.market==='local'?4:0};
}

export function rememberFarmer(s,index){
  state(s).farmer=index;
}
export function farmerMemory(s){
  const remembered=model(s).farmer;
  return remembered??(s.fun?.choice?.type==='farmers'?s.fun.choice.index:null);
}
export function farmerDroughtHelp(s){
  if(farmerMemory(s)!==0||model(s).droughtHelp)return false;
  state(s).droughtHelp=true;
  return true;
}
export function farmerHelpedInDrought(s){return model(s).droughtHelp===true;}
export function startFloodWeek(s){
  if(s.progress?.regions!==2||model(s).festival)return null;
  const n=next(s);
  state(n).festival={started:n.day,impact:null,prep:{},affected:[],recovered:false};
  log(n,'flood-preparation','delta');
  return n;
}
export function floodWeek(s){return model(s).festival;}
export function prepareFlood(s,id){
  const event=floodWeek(s);
  if(!event||event.impact!==null||!Object.hasOwn(PREPARE,id)||event.prep[id]||s.coins<PREPARE[id])return null;
  const n=next(s);
  n.districts.festival.prep[id]=true;
  n.coins-=PREPARE[id];
  return n;
}
export function tickDistricts(s){
  const event=floodWeek(s);
  if(!event||event.impact!==null||s.day<event.started+3)return;
  const prep=event.prep, plan=s.progress?.deltaPlan;
  event.impact=s.day;
  if(!prep.wetland&&plan!=='wetland')event.affected.push('garden');
  if(!prep.drainage&&plan!=='drainage')event.affected.push('crossing');
  if(!prep.neighbors&&farmerMemory(s)!==0)event.affected.push('bank');
  log(s,'delta-rain','delta');
}
export function recoveryOptions(s){
  const event=floodWeek(s);
  if(!event?.impact||event.recovered||s.day<event.impact+1)return [];
  if(!event.affected.length)return event.repaired?.includes('inspect')?[]:[{id:'inspect',good:null,amount:0}];
  const options=[];
  if(event.affected.includes('garden')||event.affected.includes('bank')) options.push({id:'supplies',good:'wheat',amount:5});
  if(event.affected.includes('crossing'))options.push({id:'crossing',good:'stone',amount:3});
  return options.filter(item=>!event.repaired?.includes(item.id));
}
export function recoverDistrict(s,id){
  const item=recoveryOptions(s).find(option=>option.id===id);
  if(!item||(item.good&&s.goods[item.good]<item.amount))return null;
  const n=next(s), event=n.districts.festival;
  if(item.good)n.goods[item.good]-=item.amount;
  (event.repaired??=[]).push(id);
  if(!recoveryOptions(n).length){
    event.recovered=true;
    n.coins=coin(n,30);
    n.progress.xp=Math.min(1e9,n.progress.xp+35);
    log(n,'delta-rebuilt','delta');
  }
  return n;
}
export function openAllianceBridge(s){
  if(model(s).bridge)return null;
  const n=next(s);
  state(n).bridge=true;
  log(n,'bridge-opened','bridge');
  return n;
}
export function bridgeBuilt(s){return model(s).bridge;}
export function districtFeedback(s,id){
  const p=model(s);
  if(!p.projects[id]||s.day<(p.projectDays?.[id]??s.day)+2)return null;
  return p.projects[id];
}
export function validDistricts(m,s){
  if(!m||typeof m.projects!=='object'||!m.projects||Array.isArray(m.projects)||
      typeof m.bridge!=='boolean'||![null,0,1,2].includes(m.farmer)||
      Object.entries(m.projects).some(([id,choice])=>!({school:['bus','walk'],riverside:['shade'],market:['local','storage']}[id]?.includes(choice))))return false;
  if(m.projectDays!==undefined&&(!m.projectDays||typeof m.projectDays!=='object'||Array.isArray(m.projectDays)||
      Object.entries(m.projectDays).some(([id,day])=>!Object.hasOwn(m.projects,id)||!Number.isInteger(day)||day<1||day>s.day)))return false;
  if(m.droughtHelp!==undefined&&m.droughtHelp!==true)return false;
  const e=m.festival;
  if(e===null)return true;
  return !!e&&s.progress?.regions===2&&Number.isInteger(e.started)&&e.started>=1&&e.started<=s.day&&
    (e.impact===null||Number.isInteger(e.impact)&&e.impact>=e.started+3&&e.impact<=s.day)&&
    !!e.prep&&typeof e.prep==='object'&&!Array.isArray(e.prep)&&Object.entries(e.prep).every(([key,on])=>Object.hasOwn(PREPARE,key)&&on===true)&&
    Array.isArray(e.affected)&&new Set(e.affected).size===e.affected.length&&e.affected.every(id=>Object.hasOwn(FLOOD_TILES,id))&&
    (e.repaired===undefined||Array.isArray(e.repaired)&&e.repaired.length<=2&&e.repaired.every(id=>['inspect','supplies','crossing'].includes(id)))&&
    typeof e.recovered==='boolean'&&(e.impact!==null||!e.recovered&&!e.affected.length);
}
