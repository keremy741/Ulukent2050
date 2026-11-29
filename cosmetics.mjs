export const CATALOG=[
{"id":"avatar_metro","featured":true,"type":"avatar","icon":"🚇","tr":"Metro Mimarı","en":"Metro architect","price":300},
{"id":"avatar_hospital","featured":true,"type":"avatar","icon":"🏥","tr":"Sağlık Elçisi","en":"Health ambassador","price":300},
{"id":"avatar_school","featured":true,"type":"avatar","icon":"🏫","tr":"Eğitim Öncüsü","en":"Education pioneer","price":300},
{"id":"title_future","featured":true,"type":"title","tr":"Geleceğin Mimarı","en":"Future architect","price":850},
{"id":"title_resilience","featured":true,"type":"title","tr":"Dayanıklılık Ustası","en":"Resilience master","price":900},
{"id":"frame_emerald","featured":true,"type":"frame","tr":"Zümrüt","en":"Emerald","color":"#00c894","price":700},
{"id":"frame_ruby","featured":true,"type":"frame","tr":"Yakut","en":"Ruby","color":"#f06b82","price":700},
 {id:'avatar_planner',type:'avatar',icon:'🏙️',tr:'Kent Plancısı',en:'Urban planner',price:0},
 {id:'avatar_forest',type:'avatar',icon:'🌳',tr:'Orman Koruyucusu',en:'Forest guardian',price:200},
 {id:'avatar_water',type:'avatar',icon:'💧',tr:'Su Uzmanı',en:'Water specialist',price:200},
 {id:'avatar_farm',type:'avatar',icon:'🌾',tr:'Tarım Savunucusu',en:'Farmland defender',price:250},
 {id:'avatar_mountain',type:'avatar',icon:'⛰️',tr:'Jeomorfolog',en:'Geomorphologist',price:300},
 {id:'avatar_solar',type:'avatar',icon:'☀️',tr:'Enerji Mimarı',en:'Energy architect',price:350},
 {id:'avatar_globe',type:'avatar',icon:'🌍',tr:'Coğrafya Elçisi',en:'Geography ambassador',price:500},
 {id:'title_citizen',type:'title',tr:'Kent Sakini',en:'City resident',price:0},
 {id:'title_green',type:'title',tr:'Yeşil Kent Öncüsü',en:'Green city pioneer',price:200},
 {id:'title_crisis',type:'title',tr:'Kriz Yöneticisi',en:'Crisis manager',price:350},
 {id:'title_balance',type:'title',tr:'Denge Ustası',en:'Master of balance',price:500},
 {id:'title_geo',type:'title',tr:'Coğrafya Elçisi',en:'Geography ambassador',price:750},
 {id:'title_legend',type:'title',tr:'Ulukent Efsanesi',en:'Ulukent legend',price:1500},
 {id:'frame_basic',type:'frame',tr:'Klasik',en:'Classic',color:'#789890',price:0},
 {id:'frame_forest',type:'frame',tr:'Orman',en:'Forest',color:'#72d89a',price:150},
 {id:'frame_ocean',type:'frame',tr:'Okyanus',en:'Ocean',color:'#66c6ff',price:250},
 {id:'frame_sunset',type:'frame',tr:'Gün Batımı',en:'Sunset',color:'#ffad73',price:350},
 {id:'frame_gold',type:'frame',tr:'Altın',en:'Gold',color:'#ffd477',price:600},
 {id:'frame_aurora',type:'frame',tr:'Kutup Işıkları',en:'Aurora',color:'#c69cff',price:1000}
];
const byId=Object.fromEntries(CATALOG.map(x=>[x.id,x]));
const defaults={avatar:'avatar_planner',title:'title_citizen',frame:'frame_basic'};
export function publicStyle(row){return Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,byId[row?.[k]]?.type===k?row[k]:v]));}
export async function makeCosmetics(db,competition,allow,body,json){
 await db.exec("CREATE TABLE IF NOT EXISTS player_wallets(profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),owned JSONB NOT NULL DEFAULT '[]'::jsonb,avatar TEXT NOT NULL DEFAULT 'avatar_planner',title TEXT NOT NULL DEFAULT 'title_citizen',frame TEXT NOT NULL DEFAULT 'frame_basic'); CREATE TABLE IF NOT EXISTS cosmetic_rewards(round_id TEXT NOT NULL,profile_id TEXT NOT NULL REFERENCES player_profiles(id),amount INTEGER NOT NULL,created_at BIGINT NOT NULL,PRIMARY KEY(round_id,profile_id));");
 await db.exec('CREATE TABLE IF NOT EXISTS daily_mission_rewards(profile_id TEXT NOT NULL REFERENCES player_profiles(id),day INTEGER NOT NULL,PRIMARY KEY(profile_id,day))');
 async function ensure(id){await db.prepare('INSERT INTO player_wallets(profile_id) VALUES(?) ON CONFLICT DO NOTHING').run(id);}
 async function wallet(id){await ensure(id);const row=await db.prepare('SELECT balance,owned,avatar,title,frame FROM player_wallets WHERE profile_id=?').get(id);const rank=await db.prepare('SELECT rp FROM player_ranks WHERE profile_id=?').get(id);return {rp:rank?.rp||0,balance:row.balance,owned:[...new Set([...Object.values(defaults),...row.owned])],...publicStyle(row)};}
 async function reward(id,roundId,amount=100){if(!Number.isInteger(amount)||amount<1||amount>1000)throw Error('invalid_reward');await ensure(id);
 // A unique ledger entry and wallet credit happen within one SQL statement.
 const r=await db.prepare('WITH awarded AS (INSERT INTO cosmetic_rewards(round_id,profile_id,amount,created_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING RETURNING profile_id,amount) UPDATE player_wallets w SET balance=w.balance+a.amount FROM awarded a WHERE w.profile_id=a.profile_id').run(roundId,id,amount,Date.now());return r.changes>0;
 }
 async function daily(id,day){await ensure(id);await db.prepare('WITH granted AS (INSERT INTO daily_mission_rewards(profile_id,day) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING profile_id) UPDATE player_wallets w SET balance=w.balance+50 FROM granted g WHERE w.profile_id=g.profile_id').run(id,day);}
 async function handler(req,res,path,ip){
 if(path!=='/api/cosmetics')return false;
 if(req.method!=='POST'){json(res,405,{error:'method'});return true;}
 if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host){json(res,403,{error:'origin'});return true;}}catch{json(res,403,{error:'origin'});return true;}}
 if(!allow('cosmetics:'+ip,90,60000)){json(res,429,{error:'rate_limit'});return true;}
 const b=await body(req),p=await competition.profile(b);if(!p){json(res,401,{error:'profile_required'});return true;}
 await ensure(p.id);
 if(b.action==='get'){json(res,200,{...await wallet(p.id),catalog:CATALOG});return true;}
 const item=typeof b.item==='string'&&Object.hasOwn(byId,b.item)?byId[b.item]:null;if(!item){json(res,400,{error:'invalid_item'});return true;}
 if(b.action==='buy'){
  if(item.price>0){const r=await db.prepare('UPDATE player_wallets SET balance=balance-?,owned=owned||to_jsonb(ARRAY[?::text]) WHERE profile_id=? AND balance>=? AND NOT jsonb_exists(owned,?)').run(item.price,item.id,p.id,item.price,item.id);
   if(!r.changes){const w=await wallet(p.id);if(!w.owned.includes(item.id)){json(res,409,{error:'not_enough_kdy'});return true;}}
  }
 }else if(b.action==='equip'){
  // Slot name is derived only from the server catalog, never the request.
  const r=await db.prepare('UPDATE player_wallets SET '+item.type+'=? WHERE profile_id=? AND (?=0 OR jsonb_exists(owned,?))').run(item.id,p.id,item.price,item.id);
  if(!r.changes){json(res,403,{error:'not_owned'});return true;}
 }else{json(res,400,{error:'invalid_action'});return true;}
 json(res,200,{...await wallet(p.id),catalog:CATALOG});return true;
 }
 return {handler,wallet,reward,daily};
}
