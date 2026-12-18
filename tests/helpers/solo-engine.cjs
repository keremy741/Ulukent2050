const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
module.exports=function loadSoloEngine(file=path.join(__dirname,"../../public/index.html")){
const html=fs.readFileSync(file,'utf8'), scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const core=scripts.find(x=>x.includes('root.UlukentModel=api')), app=scripts.find(x=>x.includes('function v21BeginGame'));
if(!core||!app) throw Error('Game scripts missing');
const lines=app.split('\n');
const block=(first,last)=>{const a=lines.findIndex(x=>x.startsWith(first)),b=lines.findIndex((x,i)=>i>a&&x.startsWith(last));if(a<0||b<0)throw Error(first);return lines.slice(a,b).join('\n');};
const single=(kind,n)=>{const x=lines.find(l=>l.startsWith(kind+' '+n+(kind==='function'?'(':'=')));if(!x)throw Error(n);return x;};
const f=n=>single('function',n), c=n=>single('const',n);
const declarations=[
block('const emptyDelta','function ensureStateFields').split('\n').filter(l=>!l.startsWith('Object.assign(actionVisual')&&!l.startsWith('const actionVisual')).join('\n'),
...['ensureStateFields','obstacleRisk'].map(f),block('let obstacleRotation','function triggerObstacle'),
...['triggerObstacle','maybeTriggerObstacle','eventOptions','stepEvent'].map(f),
block('const realSolutions','// Every ordinary card'),block('const packages','function priorityAreas'),
block('function soloRebalanced','function addHelperFields'),...['priorityAreas','balancedOptions','currentOptions','normalStep','addHelperFields','prepareTurn','displayOptions','applyDecision','prepareMystery','chooseQ','v18Start','v18BudgetPreview'].map(f),
c('v18Clamp'),c('v18Levels'),c('V38_CHAINS'),block('function v38ApplyExtended','function v38FollowupPanel'),f('v43Review'),f('v18AfterDecision'),block('const V42_EXTRA_EVENTS','function v18Ending'),f('v18Ending')
];
const env={structuredClone, console};vm.createContext(env);
vm.runInContext(core,env);vm.runInContext(`const M=UlukentModel;let state, v18Room=null,v18Research=null,v46Pending=false,mode='normal';const v18Difficulty=()=>mode;const localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};const actionVisual={},zones=M.keys.map(k=>({k,symbol:''}));const render=()=>{};\n`+declarations.join('\n')+`
globalThis.api={M, obstacleCatalog,start(sc,d,context={}){mode=d;obstacleRotation=null;v18Room=context.room??null;v18Research=context.research??null;v46Pending=!!context.story;const result=v18Start(ensureStateFields(M.initial(sc)));v18Room=null;return result;},prepareTurn,displayOptions,currentOptions,applyDecision,v18BudgetPreview,soloForecast,soloRebalanced,soloPressure,maybeTriggerObstacle,v18Event,v18ChooseEvent,v18Ending,choose(s,i){state=s;chooseQ(i);s.mysteryDone=true;s.mysteryActive=false;delete s.displayIds;delete s.displayTurn;},rng(func){Math.random=func;}};
`,env);
return env.api;
};
