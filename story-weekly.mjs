import { CITY_KEYS, cityScore, initialCity, stepShared } from './shared-city.mjs';

const CHALLENGES = [
  { scenario: 'dry', hazards: ['heat', 'drought', 'power', 'leak', 'pollution'] },
  { scenario: 'growth', hazards: ['traffic', 'slope', 'flood', 'power', 'recession'] },
];

export async function makeStoryWeekly(db, json) {
  await db.exec(`CREATE TABLE IF NOT EXISTS story_weekly_runs (
    profile_id TEXT NOT NULL REFERENCES player_profiles(id),
    week INTEGER NOT NULL,
    city JSONB NOT NULL,
    turn INTEGER NOT NULL DEFAULT 0 CHECK(turn BETWEEN 0 AND 5),
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    listed BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY(profile_id,week)
  )`);
  const get=db.prepare('SELECT city, turn, score, listed FROM story_weekly_runs WHERE profile_id=? AND week=?');
  const start=db.prepare('INSERT INTO story_weekly_runs(profile_id,week,city) VALUES(?,?,?) ON CONFLICT DO NOTHING');
  const play=db.prepare(`UPDATE story_weekly_runs SET city=?,score=?,turn=turn+1
    WHERE profile_id=? AND week=? AND turn=? RETURNING turn`);
  const visibility=db.prepare('UPDATE story_weekly_runs SET listed=? WHERE profile_id=? AND week=? AND turn=5 RETURNING listed');
  const leaderboard=db.prepare(`SELECT p.name,r.score,DENSE_RANK() OVER(ORDER BY r.score DESC) AS place
    FROM story_weekly_runs r JOIN player_profiles p ON p.id=r.profile_id AND p.disabled=false
    WHERE r.week=? AND r.listed=true AND r.turn=5 ORDER BY r.score DESC,p.name LIMIT 25`);
  return async function weekly(res,id,body){
    const week=Math.floor((Math.floor(Date.now()/86_400_000)+3)/7);
    const challenge=CHALLENGES[week%CHALLENGES.length];
    const turns=challenge.hazards.length;
    if(body.action!=='weekly'){
      if(body.week!==week)return json(res,409,{error:'weekly_reset'});
      if(body.action==='weekly-play'){
        if(!Number.isInteger(body.turn)||body.turn<0||body.turn>=turns||!CITY_KEYS.includes(body.sector)){
          return json(res,400,{error:'invalid_decision'});
        }
        if(body.turn===0)await start.run(id,week,JSON.stringify(initialCity()));
        const current=await get.get(id,week);
        if(!current||current.turn!==body.turn)return json(res,409,{error:'weekly_turn'});
        const city=stepShared(current.city,[body.sector],challenge.scenario,challenge.hazards[current.turn]);
        const result=await play.get(JSON.stringify(city),cityScore(city.values),id,week,current.turn);
        if(!result)return json(res,409,{error:'weekly_turn'});
      }else if(body.action==='weekly-visibility'&&typeof body.listed==='boolean'){
        if(!await visibility.get(body.listed,id,week))return json(res,409,{error:'weekly_unfinished'});
      }else return json(res,400,{error:'invalid_action'});
    }
    const run=await get.get(id,week)??{city:initialCity(),turn:0,score:null,listed:false};
    return json(res,200,{week,scenario:challenge.scenario,turns,
      nextHazard:challenge.hazards[run.turn]??null,...run,leaders:await leaderboard.all(week)});
  };
}
