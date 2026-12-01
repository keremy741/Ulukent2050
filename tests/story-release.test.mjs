import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,startProduction} from '../public/story-engine.mjs';
import {makeStoryCloud} from '../story-cloud.mjs';
import {researchQuality} from '../research-ai.mjs';
test('protocol quality uses earliest eligible session, suppresses groups under five',()=>{
 const data=Array.from({length:5},(_,i)=>({id:String(i),profile_id:String(i),study_group:'game',protocol_version:'research-v40',created_at:i,pre:6,post:8}));
 data.push({...data[0],id:'later',created_at:10,post:10});
 assert.equal(researchQuality(data)[0].paired,5);
 assert.equal(researchQuality(data)[0].medianChange,2);
 assert.equal(researchQuality(data.slice(0,4)).length,0);
});
test('mocked cloud authorization, revision guard, stock debit and one-time ally aid',async()=>{
 const alice='a'.repeat(32),bob='b'.repeat(32);let cloud={revision:1,save:newGame()},stock=7,ticket=null,allied=true;
 const query=sql=>({get:async(...args)=>{
  if(sql.includes('SELECT revision,save')&&sql.includes('FOR UPDATE'))return structuredClone(cloud);
  if(sql.includes('UPDATE story_market_accounts SET wood=wood-')){if(stock<args[0])return null;stock-=args[0];return {wood:stock};}
  if(sql.startsWith('UPDATE story_cloud SET revision=revision+1')){if(args[3]!==cloud.revision)return null;cloud={revision:cloud.revision+1,save:JSON.parse(args[0]),updated_at:args[1]};return structuredClone(cloud);}
  if(sql.includes('SELECT f.first_id,f.second_id,f.created_at'))return allied?{first_id:alice,second_id:bob,created_at:123}:null;
  if(sql.startsWith('INSERT INTO story_aid(')){if(ticket)return null;ticket={sender:args[0],recipient:args[1],day:args[2],kind:args[3],friendship_at:args[4],claimed:false};return {kind:args[3]};}
  if(sql.startsWith('SELECT claimed,friendship_at'))return ticket&&ticket.sender===args[0]&&ticket.recipient===args[1]&&ticket.day===args[2]&&ticket.kind===args[3]?structuredClone(ticket):null;
  throw Error('Unexpected mock SQL');
 },run:async()=>{if(sql.startsWith('UPDATE story_aid SET claimed=true')){ticket.claimed=true;return {changes:1};}throw Error('Unexpected mock SQL');},all:async()=>[]});
 const db={exec:async()=>{},prepare:query,transaction:async fn=>{const old=structuredClone({cloud,stock,ticket});try{return await fn(query);}catch(e){({cloud,stock,ticket}=old);throw e;}}};
 let result;const handler=await makeStoryCloud(db,async b=>{if(b.profileToken===alice||b.profileToken===bob)return {id:b.profileToken};throw Error('profile_required');},()=>true,(_,code,body)=>{result={code,body};});
 const req=async(id,body)=>{await handler({}, {profileToken:id,...body});return result;};
 assert.equal((await req('bad',{action:'supply-deliver',good:'wood',amount:5,revision:1})).code,401);
 assert.equal((await req(alice,{action:'supply-deliver',good:'wood',amount:5,revision:1})).code,200);
 assert.equal(stock,2);assert.equal(cloud.save.goods.wood,11);
 assert.equal((await req(alice,{action:'supply-deliver',good:'wood',amount:1,revision:1})).code,409);
 assert.equal((await req(alice,{action:'supply-deliver',good:'wood',amount:3,revision:2})).code,409);
 assert.equal(stock,2);
 assert.equal((await req(alice,{action:'supply-deliver',good:'__proto__',amount:1,revision:2})).code,400);
 allied=false;assert.equal((await req(alice,{action:'aid-offer',other:bob,kind:'production'})).code,409);allied=true;
 assert.equal((await req(alice,{action:'aid-offer',other:bob,kind:'production'})).code,200);
 assert.equal((await req(alice,{action:'aid-offer',other:bob,kind:'production'})).code,409);
 cloud.save=startProduction(cloud.save,'field',Date.now()+10000);const before=cloud.save.crops.field.readyAt;
 assert.equal((await req(bob,{action:'aid-claim',other:alice,kind:'production',job:'field',revision:2})).code,200);
 assert.ok(cloud.save.crops.field.readyAt<before);
 assert.equal((await req(bob,{action:'aid-claim',other:alice,kind:'production',job:'field',revision:3})).code,409);
});
