import { migrateSave, PLOTS, capacity, newGame } from './public/story-engine.mjs';
import { makeStoryWeekly } from './story-weekly.mjs';
import { makeStoryMarket } from './story-market.mjs';

export async function makeStoryCloud(db, auth, allow, json) {
  const weekly=await makeStoryWeekly(db,json);
  const market=await makeStoryMarket(db,json);
  await db.exec(`CREATE TABLE IF NOT EXISTS story_cloud (
    profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),
    revision INTEGER NOT NULL CHECK (revision > 0),
    save JSONB NOT NULL,
    visits BOOLEAN NOT NULL DEFAULT false
  )`);
  await db.exec('ALTER TABLE story_cloud ADD COLUMN IF NOT EXISTS updated_at BIGINT');
  await db.exec(`CREATE TABLE IF NOT EXISTS story_alliances (
    first_id TEXT NOT NULL REFERENCES player_profiles(id),
    second_id TEXT NOT NULL REFERENCES player_profiles(id),
    friendship_at BIGINT NOT NULL,
    invited_by TEXT NOT NULL REFERENCES player_profiles(id),
    accepted BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY(first_id, second_id),
    CHECK(first_id < second_id AND invited_by IN (first_id, second_id))
  )`);

  const read = db.prepare('SELECT revision, save, visits, updated_at FROM story_cloud WHERE profile_id=?');
  const insert = db.prepare(`INSERT INTO story_cloud(profile_id, revision, save, updated_at)
    VALUES (?,1,?,?) ON CONFLICT DO NOTHING RETURNING revision, updated_at`);
  const update = db.prepare(`UPDATE story_cloud SET revision=revision+1, save=?, updated_at=?
    WHERE profile_id=? AND revision=? RETURNING revision, updated_at`);
  const visibility = db.prepare('UPDATE story_cloud SET visits=? WHERE profile_id=? RETURNING visits');
  const friends = db.prepare(`SELECT p.name, c.save FROM story_cloud c
    JOIN player_profiles p ON p.id=c.profile_id AND p.disabled=false
    JOIN social_opt_in o ON o.profile_id=p.id AND o.enabled=true
    WHERE c.visits=true AND EXISTS (SELECT 1 FROM social_opt_in WHERE profile_id=? AND enabled=true)
    AND EXISTS (SELECT 1 FROM social_links l WHERE l.state='accepted'
      AND ((l.sender=? AND l.recipient=p.id) OR (l.recipient=? AND l.sender=p.id)))
    AND NOT EXISTS (SELECT 1 FROM social_links l WHERE l.state='blocked'
      AND ((l.sender=? AND l.recipient=p.id) OR (l.recipient=? AND l.sender=p.id)))
    ORDER BY p.name LIMIT 25`);
  const activeFriendships = `SELECT DISTINCT ON (p.id) p.id, p.name, l.created_at,
      LEAST(l.sender,l.recipient) AS first_id, GREATEST(l.sender,l.recipient) AS second_id
    FROM social_links l
    JOIN player_profiles p ON p.id=CASE WHEN l.sender=? THEN l.recipient ELSE l.sender END AND p.disabled=false
    JOIN social_opt_in o ON o.profile_id=p.id AND o.enabled=true
    WHERE (l.sender=? OR l.recipient=?) AND l.state='accepted'
    AND EXISTS (SELECT 1 FROM social_opt_in WHERE profile_id=? AND enabled=true)
    AND NOT EXISTS (SELECT 1 FROM social_links x WHERE x.state='blocked' AND
      ((x.sender=l.sender AND x.recipient=l.recipient) OR (x.sender=l.recipient AND x.recipient=l.sender)))
    ORDER BY p.id, l.created_at DESC`;
  const allianceList = db.prepare(`WITH f AS (${activeFriendships})
    SELECT f.id,f.name,a.invited_by,a.accepted FROM f LEFT JOIN story_alliances a
      ON a.first_id=f.first_id AND a.second_id=f.second_id AND a.friendship_at=f.created_at
    ORDER BY f.name LIMIT 100`);
  const invite = db.prepare(`WITH f AS (${activeFriendships})
    INSERT INTO story_alliances(first_id,second_id,friendship_at,invited_by)
    SELECT first_id,second_id,created_at,? FROM f WHERE id=?
    ON CONFLICT(first_id,second_id) DO UPDATE SET friendship_at=EXCLUDED.friendship_at,
      invited_by=EXCLUDED.invited_by, accepted=false
    WHERE story_alliances.friendship_at<>EXCLUDED.friendship_at
    RETURNING invited_by`);
  const accept = db.prepare(`WITH f AS (${activeFriendships})
    UPDATE story_alliances a SET accepted=true FROM f
    WHERE f.id=? AND a.first_id=f.first_id AND a.second_id=f.second_id
      AND a.friendship_at=f.created_at AND a.invited_by<>? AND a.accepted=false
    RETURNING a.accepted`);
  const leave = db.prepare('DELETE FROM story_alliances WHERE first_id=LEAST(?,?) AND second_id=GREATEST(?,?)');
  await db.exec(`CREATE TABLE IF NOT EXISTS story_alliance_contributions (
    first_id TEXT NOT NULL REFERENCES player_profiles(id),
    second_id TEXT NOT NULL REFERENCES player_profiles(id),
    friendship_at BIGINT NOT NULL,
    week INTEGER NOT NULL,
    contributor TEXT NOT NULL REFERENCES player_profiles(id),
    PRIMARY KEY(first_id,second_id,friendship_at,week,contributor),
    CHECK(first_id<second_id AND contributor IN (first_id,second_id))
  )`);
  const projectAlliance = `FROM f JOIN story_alliances a
    ON a.first_id=f.first_id AND a.second_id=f.second_id AND a.friendship_at=f.created_at
    WHERE f.id=? AND a.accepted=true`;
  const projectRead = db.prepare(`WITH f AS (${activeFriendships})
    SELECT ARRAY(SELECT c.contributor FROM story_alliance_contributions c
      WHERE c.first_id=f.first_id AND c.second_id=f.second_id AND c.friendship_at=f.created_at AND c.week=?) AS contributors
    ${projectAlliance}`);
  const contribute = db.prepare(`WITH f AS (${activeFriendships})
    INSERT INTO story_alliance_contributions(first_id,second_id,friendship_at,week,contributor)
    SELECT f.first_id,f.second_id,f.created_at,?,? ${projectAlliance}
    ON CONFLICT DO NOTHING`);
  await db.exec(`CREATE TABLE IF NOT EXISTS story_alliance_bridges (
    first_id TEXT NOT NULL REFERENCES player_profiles(id),
    second_id TEXT NOT NULL REFERENCES player_profiles(id),
    friendship_at BIGINT NOT NULL,
    stone_by TEXT REFERENCES player_profiles(id),
    road_by TEXT REFERENCES player_profiles(id),
    PRIMARY KEY(first_id,second_id,friendship_at),
    CHECK(first_id<second_id AND (stone_by IS NULL OR stone_by IN (first_id,second_id))
      AND (road_by IS NULL OR road_by IN (first_id,second_id))
      AND (stone_by IS NULL OR road_by IS NULL OR stone_by<>road_by))
  )`);
  const bridgeContext=db.prepare(`WITH f AS (${activeFriendships})
    SELECT f.first_id,f.second_id,f.created_at ${projectAlliance}`);

  // A separate, non-ranked two-player sandbox. Never feeds personal saves, market or research.
  await db.exec(`CREATE TABLE IF NOT EXISTS story_shared_cities (
    first_id TEXT NOT NULL REFERENCES player_profiles(id),
    second_id TEXT NOT NULL REFERENCES player_profiles(id),
    friendship_at BIGINT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
    save JSONB NOT NULL,
    first_actions INTEGER NOT NULL DEFAULT 0,
    second_actions INTEGER NOT NULL DEFAULT 0,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY(first_id,second_id,friendship_at),
    CHECK(first_id<second_id)
  )`);
  const sharedSelect='SELECT revision,save,first_actions,second_actions,updated_at FROM story_shared_cities WHERE first_id=? AND second_id=? AND friendship_at=?';
  const sharedPublic=(row,ctx,id)=>({revision:row.revision,save:row.save,ownActions:id===ctx.first_id?row.first_actions:row.second_actions,friendActions:id===ctx.first_id?row.second_actions:row.first_actions,updated_at:row.updated_at});
  async function sharedCity(res,id,body){
    const other=body.other;
    if(typeof other!=='string'||!/^[a-f0-9]{32}$/.test(other)||other===id)return json(res,400,{error:'invalid_target'});
    const ctx=await bridgeContext.get(id,id,id,id,other);
    if(!ctx)return json(res,403,{error:'alliance_unavailable'});
    const key=[ctx.first_id,ctx.second_id,ctx.created_at];
    if(body.action==='shared-read'){
      await db.prepare('INSERT INTO story_shared_cities(first_id,second_id,friendship_at,save,updated_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').run(...key,JSON.stringify(newGame()),Date.now());
      const row=await db.prepare(sharedSelect).get(...key);
      return row?json(res,200,sharedPublic(row,ctx,id)):json(res,404,{error:'shared_missing'});
    }
    if(body.action==='shared-write'){
      if(!Number.isInteger(body.revision)||body.revision<1||body.revision>=2147483647)return json(res,409,{error:'revision_conflict'});
      let save;try{save=migrateSave(body.save);}catch{}
      if(!save)return json(res,400,{error:'invalid_save'});
      const data=JSON.stringify(save);
      if(Buffer.byteLength(data)>60000)return json(res,400,{error:'invalid_save'});
      const column=id===ctx.first_id?'first_actions':'second_actions';
      // Both friendship and alliance are checked again in the same UPDATE statement.
      const sql=`WITH f AS (${activeFriendships}) UPDATE story_shared_cities c
        SET revision=c.revision+1,save=?,updated_at=?,${column}=c.${column}+1
        FROM f JOIN story_alliances a ON a.first_id=f.first_id AND a.second_id=f.second_id AND a.friendship_at=f.created_at
        WHERE f.id=? AND a.accepted=true AND c.first_id=f.first_id AND c.second_id=f.second_id AND c.friendship_at=f.created_at AND c.revision=?
        RETURNING c.revision,c.save,c.first_actions,c.second_actions,c.updated_at`;
      const row=await db.prepare(sql).get(id,id,id,id,data,Date.now(),other,body.revision);
      return row?json(res,200,sharedPublic(row,ctx,id)):json(res,409,{error:'revision_conflict'});
    }
    return json(res,400,{error:'invalid_request'});
  }
  const bridgeKey='first_id=? AND second_id=? AND friendship_at=?';
  const bridgeRow='SELECT stone_by,road_by FROM story_alliance_bridges WHERE '+bridgeKey;

  await db.exec(`CREATE TABLE IF NOT EXISTS story_aid (
    sender TEXT NOT NULL REFERENCES player_profiles(id), recipient TEXT NOT NULL REFERENCES player_profiles(id),
    day INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('production','construction')),
    friendship_at BIGINT NOT NULL, claimed BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY(sender,day,kind), UNIQUE(recipient,day,kind), CHECK(sender<>recipient)
  )`);
  const readLocked='SELECT revision,save FROM story_cloud WHERE profile_id=? FOR UPDATE';
  async function revise(query,id,revision,mutate){
    if(!Number.isInteger(revision)||revision<1||revision>=2147483647)return {error:'revision_conflict'};
    const row=await query(readLocked).get(id);
    if(!row)return {error:'backup_required'};
    if(row.revision!==revision)return {error:'revision_conflict'};
    let save;try{save=migrateSave(row.save);}catch{}
    if(!save)return {error:'invalid_save'};
    const error=await mutate(query,save);
    if(error)return {error};
    const now=Date.now();
    const data=await query('UPDATE story_cloud SET revision=revision+1,save=?,updated_at=? WHERE profile_id=? AND revision=? RETURNING revision,updated_at,save').get(JSON.stringify(save),now,id,revision);
    if(!data)throw Error('story_revision_update');
    return data;
  }
  return async function storyCloud(res, body) {
    if (!body || typeof body !== 'object') return json(res, 400, { error: 'invalid_request' });
    let profile;
    try {
      profile = await auth(body);
    } catch (error) {
      if (error.message === 'profile_required') return json(res, 401, { error: 'profile_required' });
      throw error;
    }
    const { id } = profile;
    if(['shared-read','shared-write'].includes(body.action)){
      if(!allow('story-shared:'+body.action+':'+id,body.action==='shared-read'?30:60,60000))return json(res,429,{error:'rate_limit'});
      return sharedCity(res,id,body);
    }
    if (!allow('story-cloud:' + id, 24, 60_000)) return json(res, 429, { error: 'rate_limit' });
    if (body.action==='supply-deliver'){
      const good=typeof body.good==='string'&&['wheat','wood','stone'].includes(body.good)?body.good:null;
      if(!good||!Number.isInteger(body.amount)||body.amount<1||body.amount>10)return json(res,400,{error:'invalid_offer'});
      const data=await db.transaction(query=>revise(query,id,body.revision,async(q,save)=>{
        if(save.goods[good]+body.amount>capacity(save))return 'market_capacity';
        const stock=await q('UPDATE story_market_accounts SET '+good+'='+good+'-? WHERE profile_id=? AND '+good+'>=? RETURNING '+good).get(body.amount,id,body.amount);
        if(!stock)return 'market_stock';
        save.goods[good]+=body.amount;
        return null;
      }));
      return json(res,data.error?409:200,data);
    }
    if (['aid-offer','aid-list','aid-claim'].includes(body.action)){
      const day=Math.floor(Date.now()/86400000);
      if(body.action==='aid-list'){
        const rows=await db.prepare('SELECT sender,kind,friendship_at FROM story_aid WHERE recipient=? AND day=? AND claimed=false').all(id,day),offers=[];
        for(const row of rows){const context=await bridgeContext.get(id,id,id,id,row.sender);if(context?.created_at===row.friendship_at){const p=await db.prepare('SELECT name FROM player_profiles WHERE id=? AND disabled=false').get(row.sender);if(p)offers.push({sender:row.sender,kind:row.kind,name:p.name});}}
        return json(res,200,{offers});
      }
      const other=body.other,kind=body.kind;
      if(typeof other!=='string'||!/^[a-f0-9]{32}$/.test(other)||other===id||!['production','construction'].includes(kind))return json(res,400,{error:'invalid_target'});
      const context=await bridgeContext.get(id,id,id,id,other);
      if(!context)return json(res,409,{error:'alliance_unavailable'});
      if(body.action==='aid-offer'){
        const value=await db.prepare('INSERT INTO story_aid(sender,recipient,day,kind,friendship_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING kind').get(id,other,day,kind,context.created_at);
        return json(res,value?200:409,value?{ok:true}:{error:'aid_limit'});
      }
      if(typeof body.job!=='string'||!PLOTS.some(p=>p.id===body.job))return json(res,400,{error:'invalid_target'});
      const data=await db.transaction(query=>revise(query,id,body.revision,async(q,save)=>{
        const ticket=await q('SELECT claimed,friendship_at FROM story_aid WHERE sender=? AND recipient=? AND day=? AND kind=? FOR UPDATE').get(other,id,day,kind);
        if(!ticket||ticket.claimed||ticket.friendship_at!==context.created_at)return 'aid_unavailable';
        const now=Date.now(),job=kind==='construction'?save.jobs.find(j=>j.id===body.job):save.crops[body.job];
        if(!job||!Number.isFinite(job.readyAt)||job.readyAt<=now)return 'aid_job';
        job.readyAt=Math.max(now,job.readyAt-(kind==='construction'?Math.min(900000,Math.ceil((job.readyAt-now)*.1)):Math.min(10000,Math.ceil((job.readyAt-now)*.25))));
        await q('UPDATE story_aid SET claimed=true WHERE sender=? AND recipient=? AND day=? AND kind=?').run(other,id,day,kind);
        return null;
      }));
      return json(res,data.error?409:200,data);
    }
    if (['weekly','weekly-play','weekly-visibility'].includes(body.action)) return weekly(res,id,body);
    if (typeof body.action==='string'&&(body.action==='market'||body.action.startsWith('market-'))) return market(res,id,body);
    if (body.action === 'read') {
      const row = await read.get(id);
      return json(res, 200, row ?? { revision: 0, save: null, visits: false });
    }
    if (body.action === 'write') {
      const { revision } = body;
      let save;
      try { save = migrateSave(body.save); } catch { /* Invalid backup shape. */ }
      if (!save || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) {
        return json(res, 400, { error: 'invalid_save' });
      }
      const data = JSON.stringify(save);
      if (Buffer.byteLength(data) > 60_000) return json(res, 400, { error: 'invalid_save' });
      const now=Date.now();
      const result = revision === 0 ? await insert.get(id, data, now) : await update.get(data, now, id, revision);
      return result ? json(res, 200, result) : json(res, 409, { error: 'revision_conflict' });
    }
    if (body.action === 'visibility' && typeof body.enabled === 'boolean') {
      const result = await visibility.get(body.enabled, id);
      return result ? json(res, 200, result) : json(res, 404, { error: 'backup_required' });
    }
    if (body.action === 'friends') {
      const rows = await friends.all(id, id, id, id, id);
      return json(res, 200, { cities: rows.map(({ name, save }) => ({
        name, buildings: PLOTS.filter(p => save.levels[p.id] > 0).map(p => ({
          id: p.id, level: save.levels[p.id], at: save.positions[p.id],
        })),
      })) });
    }
    if (body.action === 'alliances') {
      const rows = await allianceList.all(id,id,id,id);
      return json(res, 200, { friends: rows.map(row => ({
        id: row.id, name: row.name, state: row.accepted ? 'accepted' :
          !row.invited_by ? 'none' : row.invited_by === id ? 'outgoing' : 'incoming',
      })) });
    }
    if (['invite','accept','leave','project','contribute','bridge','bridge-stone','bridge-road'].includes(body.action)) {
      const other = body.other;
      if (typeof other !== 'string' || !/^[a-f0-9]{32}$/.test(other) || other === id) {
        return json(res, 400, { error: 'invalid_target' });
      }
      if (body.action === 'leave') {
        await leave.run(id,other,id,other);
        return json(res, 200, { ok: true });
      }
      if (body.action === 'project' || body.action === 'contribute') {
        const week=Math.floor((Math.floor(Date.now()/86_400_000)+3)/7);
        if (body.action==='contribute') await contribute.run(id,id,id,id,week,id,other);
        const project=await projectRead.get(id,id,id,id,week,other);
        if (!project) return json(res,409,{error:'alliance_unavailable'});
        return json(res,200,{kind:week%2===0?'flood':'parks', own:project.contributors.includes(id),
          partner:project.contributors.includes(other)});
      }
      if(body.action.startsWith('bridge')){
        const context=await bridgeContext.get(id,id,id,id,other);
        if(!context)return json(res,409,{error:'alliance_unavailable'});
        const key=[context.first_id,context.second_id,context.created_at];
        const snapshot=await read.get(id);
        const canRoad=(snapshot?.save?.levels?.road??0)>=2;
        if(body.action!=='bridge'){
          const error=await db.transaction(async query=>{
            await query(`INSERT INTO story_alliance_bridges(first_id,second_id,friendship_at)
              VALUES(?,?,?) ON CONFLICT DO NOTHING`).run(...key);
            const bridge=await query(bridgeRow+' FOR UPDATE').get(...key);
            if(body.action==='bridge-stone'){
              if(bridge.stone_by||bridge.road_by===id)return 'bridge_role';
              const stock=await query(`UPDATE story_market_accounts SET stone=stone-4 WHERE profile_id=?
                AND stone>=4 RETURNING stone`).get(id);
              if(!stock)return 'bridge_stone';
              await query('UPDATE story_alliance_bridges SET stone_by=? WHERE '+bridgeKey).run(id,...key);
            }else{
              if(bridge.road_by||bridge.stone_by===id)return 'bridge_role';
              if(!canRoad)return 'bridge_road';
              await query('UPDATE story_alliance_bridges SET road_by=? WHERE '+bridgeKey).run(id,...key);
            }
            return null;
          });
          if(error)return json(res,409,{error});
        }
        const value=await db.prepare(bridgeRow).get(...key);
        return json(res,200,{stone:!!value?.stone_by,road:!!value?.road_by,ownStone:value?.stone_by===id,
          ownRoad:value?.road_by===id,canRoad,complete:!!(value?.stone_by&&value?.road_by)});
      }
      const result = body.action === 'invite' ? await invite.get(id,id,id,id,id,other) :
        await accept.get(id,id,id,id,other,id);
      return result ? json(res, 200, { ok: true }) : json(res, 409, { error: 'alliance_unavailable' });
    }
    return json(res, 400, { error: 'invalid_action' });
  };
}
