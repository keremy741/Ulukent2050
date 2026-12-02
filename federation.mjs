// V139-V153 isolated fictional federation, no research or reward integration.
export const RES=['grain','materials','energy'];
export const SECTORS=['water','power','farm','nature','access','housing'];
export const BRANCHES=['farm','industry','technology','tourism','ecology'];
export const TILES=['empty','road','park','house','farm','factory','solar','water'];
const cap=(n,a=0,b=100)=>Math.max(a,Math.min(b,n));
export const worldEvent=now=>({day:Math.floor(now/86400000),type:['drought','energy','migration','opportunity'][Math.floor(now/86400000)%4]});
export const initial=()=>({day:0,coins:100,stock:[10,10,10],values:[50,50,50,50,50,50],map:Array.from({length:36},(_,i)=>i===14?'house':i===20?'road':i===21?'farm':'empty'),branch:null,level:0,damage:[],log:[],lastDay:-1,lastTurnAt:0,public:false});
const news=(s,type,data)=>{s.log.push({day:s.day,type,data,values:s.values.slice(),map:s.map.slice(),coins:s.coins});s.log=s.log.slice(-60);};
export function price(stock,i){return cap(Math.round([5,7,6][i]*100/(50+stock)),2,20);}
export function evolve(input,action,b,now){
 const s=JSON.parse(JSON.stringify(input)),event=worldEvent(now),fail=e=>({error:e});
 if(action==='visibility'){if(typeof b.enabled!=='boolean')return fail('invalid');s.public=b.enabled;}
 else if(action==='build'){
  const i=b.tile,k=b.kind;if(!Number.isInteger(i)||i<0||i>=36||!TILES.includes(k)||s.damage.includes(i)||s.map[i]===k)return fail('invalid');
  const cost=k==='empty'?0:6,materials=k==='empty'?0:1;if(s.coins<cost||s.stock[1]<materials)return fail('budget');s.coins-=cost;s.stock[1]-=materials;s.map[i]=k;news(s,'build',{tile:i,kind:k});
 }else if(action==='develop'){
  if(!BRANCHES.includes(b.branch)||s.branch&&s.branch!==b.branch||s.level>=5||s.coins<15+5*s.level)return fail('branch_or_budget');
  s.coins-=15+5*s.level;s.branch=b.branch;s.level++;news(s,'develop',{branch:s.branch,level:s.level});
 }else if(action==='day'){
  if(s.lastTurnAt&&now-s.lastTurnAt<60000)return fail('turn_cooldown');const newEvent=s.lastDay!==event.day;s.lastDay=event.day;s.lastTurnAt=now;s.day++;
  const count=k=>s.map.filter((t,i)=>t===k&&!s.damage.includes(i)).length;
  s.coins=Math.min(100000,s.coins+8+count('house')*2+(newEvent&&event.type==='opportunity'?8:0));
  s.stock=s.stock.map((v,i)=>cap(v+[count('farm')*2-count('house'),count('factory')*2,count('solar')*2-count('factory')][i]+(s.branch===['farm','industry','technology'][i]?s.level:0),0,200));
  const d=[count('water')*2-count('house'),count('solar')*2-count('factory'),count('farm')*2-count('factory'),count('park')*2-count('factory'),count('road')*2-count('house'),count('house')*2];
  const specialty={farm:2,industry:1,technology:1,tourism:4,ecology:3}[s.branch];if(specialty!==undefined)d[specialty]+=s.level;
  if(newEvent){if(event.type==='drought')d[0]-=7;if(event.type==='energy')d[1]-=7;if(event.type==='migration')d[5]-=7;}
  s.values=s.values.map((v,i)=>cap(v+d[i]-2));
  if(newEvent&&event.type!=='opportunity'){const targets=s.map.map((k,i)=>i).filter(i=>s.map[i]!=='empty'&&!s.damage.includes(i));if(targets.length)s.damage.push(targets[event.day%targets.length]);}
  news(s,'day',{event:newEvent?event.type:'normal'});
 }else if(action==='repair'){
  if(!Number.isInteger(b.tile)||!s.damage.includes(b.tile)||s.coins<5)return fail('invalid_or_budget');s.coins-=5;s.damage=s.damage.filter(i=>i!==b.tile);const sector={water:0,solar:1,farm:2,park:3,road:4,house:5,factory:1}[s.map[b.tile]];if(sector!==undefined)s.values[sector]=cap(s.values[sector]+2);news(s,'repair',{tile:b.tile});
 }else return fail('invalid_action');
 return {save:s};
}
export function marketTrade(input,pool,b){
 const s=JSON.parse(JSON.stringify(input)),m=pool.slice(),i=RES.indexOf(b.resource),q=b.quantity;
 if(i<0||!Number.isInteger(q)||q<1||q>10||!['buy','sell'].includes(b.side))return {error:'invalid_trade'};
 let total=0;for(let j=0;j<q;j++){if(b.side==='buy'){if(m[i]<=0)return {error:'stock'};total+=price(m[i],i);m[i]--;}else{if(m[i]>=1000)return {error:'stock'};m[i]++;total+=Math.max(1,price(m[i],i)-1);}}
 if(b.side==='buy'){if(s.coins<total||s.stock[i]+q>200)return {error:'budget_or_capacity'};s.coins-=total;s.stock[i]+=q;}else{if(s.stock[i]<q)return {error:'stock'};s.stock[i]-=q;s.coins=Math.min(100000,s.coins+total);}
 news(s,'trade',{resource:b.resource,side:b.side,quantity:q,total});return {save:s,pool:m};
}
export async function makeFederation(db,auth,allow,json){
 await db.exec(`CREATE TABLE IF NOT EXISTS federation_cities(profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),save JSONB NOT NULL,revision INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS federation_market(id INTEGER PRIMARY KEY CHECK(id=1),stock JSONB NOT NULL);
 CREATE TABLE IF NOT EXISTS federation_votes(voter TEXT REFERENCES player_profiles(id),city TEXT REFERENCES player_profiles(id),PRIMARY KEY(voter,city),CHECK(voter<>city));
 CREATE TABLE IF NOT EXISTS federation_treaties(a TEXT REFERENCES player_profiles(id),b TEXT REFERENCES player_profiles(id),proposer TEXT NOT NULL REFERENCES player_profiles(id),accepted BOOLEAN NOT NULL DEFAULT false,contrib_a INTEGER NOT NULL DEFAULT 0,contrib_b INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(a,b),CHECK(a<b));
 INSERT INTO federation_market(id,stock) VALUES(1,'[100,100,100]') ON CONFLICT DO NOTHING;`);
 return async(res,b)=>{
 let p;try{p=await auth(b);}catch(e){if(e.message==='profile_required')return json(res,401,{error:'profile_required'});throw e;}
 if(!allow('federation:'+p.id,60,60000))return json(res,429,{error:'rate_limit'});
 const id=p.id,now=Date.now();
 const result=await db.transaction(async q=>{
  await q('INSERT INTO federation_cities(profile_id,save) VALUES(?,?) ON CONFLICT DO NOTHING').run(id,JSON.stringify(initial()));
  const row=await q('SELECT save,revision FROM federation_cities WHERE profile_id=? FOR UPDATE').get(id);
  let s=row.save,rev=row.revision;
  const market=await q('SELECT stock FROM federation_market WHERE id=1 FOR UPDATE').get();
  let pool=market.stock;
  const action=b.action||'get';
  if(action!=='get'&&b.revision!==rev)return {error:'revision_conflict',status:409};
  if(action==='trade'){const r=marketTrade(s,pool,b);if(r.error)return r;s=r.save;pool=r.pool;await q('UPDATE federation_market SET stock=? WHERE id=1').run(JSON.stringify(pool));}
  else if(['vote','propose','accept','contribute','leave'].includes(action)){
   const other=b.other;if(typeof other!=='string'||!/^[a-f0-9]{32}$/.test(other)||other===id)return {error:'invalid_target'};
   const target=await q("SELECT c.profile_id FROM federation_cities c JOIN player_profiles p ON p.id=c.profile_id WHERE c.profile_id=? AND p.disabled=false AND c.save->>'public'='true' AND NOT EXISTS (SELECT 1 FROM social_links l WHERE l.state='blocked' AND ((l.sender=? AND l.recipient=c.profile_id) OR (l.recipient=? AND l.sender=c.profile_id)))").get(other,id,id);
   if(action!=='leave'&&(!s.public||!target))return {error:'not_public'};
   if(action==='vote'){await q('INSERT INTO federation_votes(voter,city) VALUES(?,?) ON CONFLICT DO NOTHING').run(id,other);}
   else{
    const [a,c]=[id,other].sort();
    if(action==='propose')await q('INSERT INTO federation_treaties(a,b,proposer) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(a,c,id);
    if(action==='accept')await q('UPDATE federation_treaties SET accepted=true WHERE a=? AND b=? AND proposer<>?').run(a,c,id);
    if(action==='leave')await q('DELETE FROM federation_treaties WHERE a=? AND b=?').run(a,c);
    if(action==='contribute'){
     const t=await q('SELECT accepted,contrib_a,contrib_b FROM federation_treaties WHERE a=? AND b=? FOR UPDATE').get(a,c);
     const field=id===a?'contrib_a':'contrib_b';if(!t?.accepted||t[field]>=3||s.coins<10||s.stock[1]<2)return {error:'project_unavailable'};
     await q('UPDATE federation_treaties SET '+field+'='+field+'+1 WHERE a=? AND b=?').run(a,c);
     s.coins-=10;s.stock[1]-=2;s.values[4]=cap(s.values[4]+2);news(s,'project',{contribution:1});
    }
   }
  }else if(action!=='get'){const r=evolve(s,action,b,now);if(r.error)return r;s=r.save;}
  if(action!=='get'){rev++;await q('UPDATE federation_cities SET save=?,revision=? WHERE profile_id=?').run(JSON.stringify(s),rev,id);}
  const cities=await q("SELECT c.profile_id AS id,p.name,c.save->'map' AS map,c.save->'values' AS values,c.save->>'branch' AS branch,(SELECT COUNT(*)::int FROM federation_votes v WHERE v.city=c.profile_id) AS votes FROM federation_cities c JOIN player_profiles p ON p.id=c.profile_id WHERE p.disabled=false AND c.save->>'public'='true' AND c.profile_id<>? AND NOT EXISTS (SELECT 1 FROM social_links l WHERE l.state='blocked' AND ((l.sender=? AND l.recipient=c.profile_id) OR (l.recipient=? AND l.sender=c.profile_id))) ORDER BY votes DESC,c.profile_id LIMIT 30").all(id,id,id);
  const treaties=await q('SELECT a,b,proposer,accepted,contrib_a,contrib_b FROM federation_treaties WHERE a=? OR b=? LIMIT 50').all(id,id);
  return {save:s,revision:rev,market:pool.map((stock,i)=>({resource:RES[i],stock,price:price(stock,i)})),event:worldEvent(now),cities,treaties:treaties.map(t=>({other:t.a===id?t.b:t.a,ownInvite:t.proposer===id,accepted:t.accepted,own:t.a===id?t.contrib_a:t.contrib_b,partner:t.a===id?t.contrib_b:t.contrib_a}))};
 });
 return json(res,result.error?(result.status||400):200,result);
 };
}
