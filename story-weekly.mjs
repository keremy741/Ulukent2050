import { CITY_KEYS, cityScore, initialCity, stepShared } from './shared-city.mjs';

const CHALLENGES = [
  { scenario: 'dry', hazards: ['heat', 'drought', 'power', 'leak', 'pollution'] },
  { scenario: 'growth', hazards: ['traffic', 'slope', 'flood', 'power', 'recession'] },
];
const weekAt=ms=>Math.floor((Math.floor(ms/86_400_000)+3)/7);
// Keep the V91 contest rules through the end of its active week.
const OBJECTIVES_START=weekAt(Date.UTC(2026,11,7));
const TRANSIT_COST={water:2,power:3,farm:1,nature:0,access:6,housing:4};
export function weeklyObjective(week){
  if(week<OBJECTIVES_START)return 'balance';
  return (week-OBJECTIVES_START)%2===0?'flood':'transit';
}
export function scoreWeeklyCity(city,goal){
  if(goal==='flood')return Math.round(.45*city.values[0]+.35*city.values[3]+.2*cityScore(city.values));
  if(goal==='transit')return Math.round(.55*city.values[4]+.25*Math.min(100,city.budget)+.2*cityScore(city.values));
  return cityScore(city.values);
}
export function adjustWeeklyInvestment(city,goal,sector,history){
  if(goal==='balance')return city;
  const index=CITY_KEYS.indexOf(sector);
  const repetitions=history.filter(turn=>turn.sector===sector).length;
  const values=[...city.values];
  values[index]=Math.max(0,values[index]-Math.min(10,repetitions*5));
  if(goal==='transit'&&sector==='access'&&['housing','nature','power'].includes(history.at(-1)?.sector)){
    values[index]=Math.min(100,values[index]+6);
  }
  return {...city,values};
}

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
  await db.exec("ALTER TABLE story_weekly_runs ADD COLUMN IF NOT EXISTS history JSONB NOT NULL DEFAULT '[]'::jsonb");
  const get=db.prepare('SELECT city, turn, score, listed, history FROM story_weekly_runs WHERE profile_id=? AND week=?');
  const start=db.prepare('INSERT INTO story_weekly_runs(profile_id,week,city) VALUES(?,?,?) ON CONFLICT DO NOTHING');
  const play=db.prepare(`UPDATE story_weekly_runs SET city=?,score=?,history=history||?::jsonb,turn=turn+1
    WHERE profile_id=? AND week=? AND turn=? RETURNING turn`);
  const visibility=db.prepare('UPDATE story_weekly_runs SET listed=? WHERE profile_id=? AND week=? AND turn=5 RETURNING listed');
  const leaderboard=db.prepare(`SELECT p.name,r.score,r.history,DENSE_RANK() OVER(ORDER BY r.score DESC) AS place
    FROM story_weekly_runs r JOIN player_profiles p ON p.id=r.profile_id AND p.disabled=false
    WHERE r.week=? AND r.listed=true AND r.turn=5 ORDER BY r.score DESC,p.name LIMIT 25`);
  return async function weekly(res,id,body){
    const week=weekAt(Date.now());
    const goal=weeklyObjective(week);
    const challenge=goal==='flood'?{scenario:'growth',hazards:['leak','flood','slope','flood','pollution']}:
      CHALLENGES[goal==='transit'?1:week%CHALLENGES.length];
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
        const stepped=stepShared(current.city,[body.sector],challenge.scenario,challenge.hazards[current.turn]);
        const city=adjustWeeklyInvestment(stepped,goal,body.sector,current.history);
        if(goal==='transit')city.budget=Math.max(0,city.budget-TRANSIT_COST[body.sector]);
        const score=scoreWeeklyCity(city,goal);
        const history=[{turn:current.turn+1,sector:body.sector,hazard:challenge.hazards[current.turn],score,budget:city.budget}];
        const result=await play.get(JSON.stringify(city),score,JSON.stringify(history),id,week,current.turn);
        if(!result)return json(res,409,{error:'weekly_turn'});
      }else if(body.action==='weekly-visibility'&&typeof body.listed==='boolean'){
        if(!await visibility.get(body.listed,id,week))return json(res,409,{error:'weekly_unfinished'});
      }else return json(res,400,{error:'invalid_action'});
    }
    const run=await get.get(id,week)??{city:initialCity(),turn:0,score:null,listed:false};
    return json(res,200,{week,scenario:challenge.scenario,turns,goal,costs:goal==='transit'?TRANSIT_COST:null,
      nextHazard:challenge.hazards[run.turn]??null,...run,leaders:await leaderboard.all(week)});
  };
}
