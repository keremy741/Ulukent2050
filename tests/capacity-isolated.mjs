import {randomBytes,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
const base='http://127.0.0.1:3001',pool=new pg.Pool({connectionString:'postgresql://test:test_only@127.0.0.1:5432/ulukent_test'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),keys=['water','power','farm','nature','access','housing'];
let cookie='',records=[],measuring=false;
async function call(path,b,admin=false){
 const t=performance.now();let status=0;
 try{const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(admin?{cookie}: {})},body:JSON.stringify(b),signal:AbortSignal.timeout(8000)});status=r.status;const v=await r.json();if(path.endsWith('/login'))cookie=r.headers.get('set-cookie')?.split(';')[0]||'';if(!r.ok)throw Error(status+':'+v.error);return v;}
 finally{if(measuring)records.push({path,ms:performance.now()-t,status});}
}
const admin=b=>call('/api/admin/live-room',b,true);
const stats=()=>{try{return execFileSync('docker',['stats','--no-stream','--format','{{.CPUPerc}} {{.MemUsage}}','ulukent-load'],{encoding:'utf8',timeout:5000}).trim()}catch{return 'unavailable'}};
await call('/api/admin/login',{password:'local-load-only'},true);
// Seed test-only profiles into the isolated database to bypass the production registration rate limit.
// No production data, credentials, OpenAI requests or external traffic.
const tokens=[];
for(let i=0;i<100;i++){const token=randomBytes(32).toString('hex'),id=randomBytes(16).toString('hex');await pool.query('INSERT INTO player_profiles(id,name,token_hash,created_at) VALUES($1,$2,$3,$4)',[id,'LoadBot '+i,createHash('sha256').update(token).digest('hex'),Date.now()]);tokens.push(token);}
await pool.end();
const results=[];
for(const n of [10,30,50,75,100]){
 let room=(await admin({action:'create',capacity:n,scenario:'balanced',difficulty:'normal',mode:'classic',teamMode:true,teamCount:Math.min(6,n),teamNames:Array.from({length:Math.min(6,n)},(_,i)=>'LoadTeam '+(i+1)),voiceEnabled:true})).room;
 const code=room.code,players=[];
 try{
  for(let i=0;i<n;i+=10){const batch=await Promise.all(tokens.slice(i,Math.min(n,i+10)).map(profileToken=>call('/api/rooms',{action:'join',code,profileToken})));players.push(...batch.map(x=>({token:x.token,code,cursor:null})));}
  await Promise.all(players.map(p=>call('/api/rooms',{action:'ready',code,token:p.token,ready:true})));
  await admin({action:'start',code});
  records=[];measuring=true;
  const duration=18000,start=performance.now();
  const bot=async(p,i)=>{let nextRoom=performance.now()+Math.random()*3000,nextVoice=performance.now()+Math.random()*1800;while(performance.now()-start<duration){const now=performance.now();const requests=[];if(now>=nextRoom){nextRoom+=3000;requests.push(call('/api/rooms',{action:'sync',code,token:p.token}));}if(now>=nextVoice){nextVoice+=1800;requests.push(call('/api/team-voice',{action:'listen',code,token:p.token,after:p.cursor}).then(x=>{p.cursor=x.cursor}));}await Promise.allSettled(requests);await sleep(100);}};
  const decision=async()=>{await sleep(3000);await Promise.allSettled(players.map((p,i)=>call('/api/rooms',{action:'sync',code,token:p.token,submit:true,turn:1,scores:Object.fromEntries(keys.map(k=>[k,50+i%8]))})));try{await admin({action:'next',code,round:0})}catch{}};
  const talk=async()=>{await sleep(3500);for(let i=0;i<3;i++){await Promise.allSettled(players.slice(0,6).map(p=>call('/api/team-voice',{action:'send',code,token:p.token,mime:'audio/webm',audio:Buffer.alloc(9000).toString('base64')})));await sleep(3500);}};
  let peak=[];const sample=setInterval(()=>peak.push(stats()),6000);await Promise.all([Promise.all(players.map(bot)),decision(),talk()]);clearInterval(sample);measuring=false;
  const times=records.map(x=>x.ms).sort((a,b)=>a-b),bad=records.filter(x=>x.status<200||x.status>=300);const r={players:n,requests:records.length,p95_ms:Math.round(times[Math.ceil(times.length*.95)-1]||0),error_pct:Math.round(10000*bad.length/Math.max(1,records.length))/100,statuses:Object.fromEntries([...new Set(bad.map(x=>x.status))].map(s=>[s,bad.filter(x=>x.status===s).length])),resources:peak};results.push(r);console.log('RESULT '+JSON.stringify(r));await admin({action:'cancel',code});
  if(r.error_pct>=1||r.p95_ms>1000){console.log('STOP: overload threshold');break;}
 }catch(e){measuring=false;console.log('STOP '+n+' players: '+e.message);try{await admin({action:'cancel',code})}catch{};break;}
}
console.log('FINAL '+JSON.stringify(results));
