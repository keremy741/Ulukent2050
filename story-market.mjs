import { randomUUID } from 'node:crypto';

const RECIPES={
  wheat:{seconds:30,amount:6},
  wood:{seconds:45,amount:5},
  stone:{seconds:60,amount:4},
};
const LIMIT=1_000_000;
const positive=(value,max)=>Number.isInteger(value)&&value>=1&&value<=max;
class MarketError extends Error {}
const refuse=code=>{throw new MarketError(code);};

export async function makeStoryMarket(db,json){
  await db.exec(`CREATE TABLE IF NOT EXISTS story_market_accounts (
    profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),
    credits INTEGER NOT NULL DEFAULT 12 CHECK(credits BETWEEN 0 AND 1000000),
    wheat INTEGER NOT NULL DEFAULT 0 CHECK(wheat BETWEEN 0 AND 1000000),
    wood INTEGER NOT NULL DEFAULT 0 CHECK(wood BETWEEN 0 AND 1000000),
    stone INTEGER NOT NULL DEFAULT 0 CHECK(stone BETWEEN 0 AND 1000000),
    job TEXT CHECK(job IN ('wheat','wood','stone')),
    ready_at BIGINT
  ); CREATE TABLE IF NOT EXISTS story_market_offers (
    id TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES story_market_accounts(profile_id),
    good TEXT NOT NULL CHECK(good IN ('wheat','wood','stone')), amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 25),
    price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 100), created_at BIGINT NOT NULL
  )`);
  await db.exec('CREATE INDEX IF NOT EXISTS story_market_offers_recent ON story_market_offers(created_at DESC)');
  const ensure=db.prepare('INSERT INTO story_market_accounts(profile_id) VALUES(?) ON CONFLICT DO NOTHING');
  const account=db.prepare('SELECT credits,wheat,wood,stone,job,ready_at FROM story_market_accounts WHERE profile_id=?');
  const offers=db.prepare(`SELECT o.id,p.name,o.good,o.amount,o.price FROM story_market_offers o
    JOIN player_profiles p ON p.id=o.seller AND p.disabled=false WHERE o.seller<>?
    ORDER BY o.created_at DESC,o.id LIMIT 40`);
  const own=db.prepare('SELECT id,good,amount,price FROM story_market_offers WHERE seller=? ORDER BY created_at DESC,id');
  return async function market(res,id,body){
    const action=body.action;
    if(!['market','market-produce','market-collect','market-sell','market-buy','market-cancel'].includes(action)) {
      return json(res,400,{error:'invalid_action'});
    }
    const good=typeof body.good==='string'&&Object.hasOwn(RECIPES,body.good)?body.good:null;
    if((action==='market-produce'&&!good)||(action==='market-sell'&&
      (!good||!positive(body.amount,25)||!positive(body.price,100)))){
      return json(res,400,{error:'invalid_offer'});
    }
    if(['market-buy','market-cancel'].includes(action)&&(typeof body.offer!=='string'||
        !/^[0-9a-f-]{36}$/.test(body.offer)))return json(res,400,{error:'invalid_offer'});
    await ensure.run(id);
    try{
      if(action!=='market')await db.transaction(async query=>{
        const getAccount='SELECT * FROM story_market_accounts WHERE profile_id=? FOR UPDATE';
        if(action==='market-buy'||action==='market-cancel'){
          const lot=await query(`SELECT o.* FROM story_market_offers o JOIN player_profiles p ON p.id=o.seller
            WHERE o.id=? AND p.disabled=false FOR UPDATE OF o`).get(body.offer);
          if(!lot||(action==='market-buy'&&lot.seller===id)||(action==='market-cancel'&&lot.seller!==id))refuse('market_unavailable');
          if(action==='market-cancel'){
            const city=await query(getAccount).get(id);
            if(city[lot.good]+lot.amount>LIMIT)refuse('market_capacity');
            await query(`UPDATE story_market_accounts SET ${lot.good}=${lot.good}+? WHERE profile_id=?`).run(lot.amount,id);
          }else{
            const locked=await query(`SELECT * FROM story_market_accounts
              WHERE profile_id IN (?,?) ORDER BY profile_id FOR UPDATE`).all(id,lot.seller);
            const buyer=locked.find(row=>row.profile_id===id);
            const seller=locked.find(row=>row.profile_id===lot.seller);
            const total=lot.amount*lot.price;
            if(buyer.credits<total)refuse('market_funds');
            if(buyer[lot.good]+lot.amount>LIMIT||seller.credits+total>LIMIT)refuse('market_capacity');
            await query(`UPDATE story_market_accounts SET ${lot.good}=${lot.good}+?,credits=credits-? WHERE profile_id=?`).run(lot.amount,total,id);
            await query('UPDATE story_market_accounts SET credits=credits+? WHERE profile_id=?').run(total,lot.seller);
          }
          await query('DELETE FROM story_market_offers WHERE id=?').run(lot.id);
          return;
        }
        const city=await query(getAccount).get(id);
        if(action==='market-produce'){
          if(city.job)refuse('market_busy');
          await query('UPDATE story_market_accounts SET job=?,ready_at=? WHERE profile_id=?')
            .run(good,Date.now()+RECIPES[good].seconds*1000,id);
        }else if(action==='market-collect'){
          if(!city.job||city.ready_at>Date.now())refuse('market_not_ready');
          const {amount}=RECIPES[city.job];
          if(city[city.job]+amount>LIMIT)refuse('market_capacity');
          await query(`UPDATE story_market_accounts SET job=NULL,ready_at=NULL,${city.job}=${city.job}+?,
            credits=LEAST(credits+3,1000000) WHERE profile_id=?`).run(amount,id);
        }else{
          if(city[good]<body.amount)refuse('market_stock');
          const count=await query('SELECT count(*) AS n FROM story_market_offers WHERE seller=?').get(id);
          if(count.n>=5)refuse('market_limit');
          await query(`UPDATE story_market_accounts SET ${good}=${good}-? WHERE profile_id=?`).run(body.amount,id);
          await query('INSERT INTO story_market_offers(id,seller,good,amount,price,created_at) VALUES(?,?,?,?,?,?)')
            .run(randomUUID(),id,good,body.amount,body.price,Date.now());
        }
      });
    }catch(error){
      if(error instanceof MarketError)return json(res,409,{error:error.message});
      throw error;
    }
    return json(res,200,{account:await account.get(id),offers:await offers.all(id),own:await own.all(id),recipes:RECIPES});
  };
}
