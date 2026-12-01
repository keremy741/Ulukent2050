import { migrateSave, PLOTS } from './public/story-engine.mjs';

export async function makeStoryCloud(db, auth, allow, json) {
  await db.exec(`CREATE TABLE IF NOT EXISTS story_cloud (
    profile_id TEXT PRIMARY KEY REFERENCES player_profiles(id),
    revision INTEGER NOT NULL CHECK (revision > 0),
    save JSONB NOT NULL,
    visits BOOLEAN NOT NULL DEFAULT false
  )`);
  await db.exec(`CREATE TABLE IF NOT EXISTS story_alliances (
    first_id TEXT NOT NULL REFERENCES player_profiles(id),
    second_id TEXT NOT NULL REFERENCES player_profiles(id),
    friendship_at BIGINT NOT NULL,
    invited_by TEXT NOT NULL REFERENCES player_profiles(id),
    accepted BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY(first_id, second_id),
    CHECK(first_id < second_id AND invited_by IN (first_id, second_id))
  )`);

  const read = db.prepare('SELECT revision, save, visits FROM story_cloud WHERE profile_id=?');
  const insert = db.prepare(`INSERT INTO story_cloud(profile_id, revision, save)
    VALUES (?,1,?) ON CONFLICT DO NOTHING RETURNING revision`);
  const update = db.prepare(`UPDATE story_cloud SET revision=revision+1, save=?
    WHERE profile_id=? AND revision=? RETURNING revision`);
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
    if (!allow('story-cloud:' + id, 24, 60_000)) return json(res, 429, { error: 'rate_limit' });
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
      const result = revision === 0 ? await insert.get(id, data) : await update.get(data, id, revision);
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
    if (['invite','accept','leave'].includes(body.action)) {
      const other = body.other;
      if (typeof other !== 'string' || !/^[a-f0-9]{32}$/.test(other) || other === id) {
        return json(res, 400, { error: 'invalid_target' });
      }
      if (body.action === 'leave') {
        await leave.run(id,other,id,other);
        return json(res, 200, { ok: true });
      }
      const result = body.action === 'invite' ? await invite.get(id,id,id,id,id,other) :
        await accept.get(id,id,id,id,other,id);
      return result ? json(res, 200, { ok: true }) : json(res, 409, { error: 'alliance_unavailable' });
    }
    return json(res, 400, { error: 'invalid_action' });
  };
}
