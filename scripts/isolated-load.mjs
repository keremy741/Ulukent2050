// Run only against a dedicated local staging instance and synthetic data.
const base=new URL(process.env.LOAD_TEST_URL||'http://127.0.0.1:3000');
if(process.env.LOAD_TEST_ISOLATED!=='1'||!['localhost','127.0.0.1','[::1]'].includes(base.hostname)||base.protocol!=='http:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Isolated loopback test only. Never point this tool at production.');
const tokens=JSON.parse(process.env.LOAD_TEST_TOKENS||'[]');
if(!Array.isArray(tokens)||tokens.length!==100||new Set(tokens).size!==100||tokens.some(t=>typeof t!=='string'||!/^[a-f0-9]{64}$/.test(t)))throw Error('Provide exactly 100 distinct synthetic staging profile tokens.');
const samples=[];
async function request(path,init){const start=performance.now();let code=0;try{const response=await fetch(new URL(path,base),{...init,redirect:'error',signal:AbortSignal.timeout(12000)});code=response.status;await response.arrayBuffer();}catch{}samples.push({path,code,ms:performance.now()-start});}
for(let round=0;round<3;round++){
 await Promise.all(tokens.map(async profileToken=>{
  await request('/api/config');
  await request('/api/story-cloud',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profileToken,action:'read'})});
 }));
 if(round!==2)await new Promise(r=>setTimeout(r,1000));
}
const report={clients:100,requests:samples.length};
for(const path of ['/api/config','/api/story-cloud']){const rows=samples.filter(s=>s.path===path),ms=rows.map(r=>r.ms).sort((a,b)=>a-b),statuses={};for(const r of rows)statuses[r.code]=(statuses[r.code]||0)+1;report[path]={statuses,p50:Math.round(ms[Math.ceil(ms.length*.5)-1]),p95:Math.round(ms[Math.ceil(ms.length*.95)-1]),max:Math.round(ms.at(-1))};}
console.log(JSON.stringify(report,null,2));
if(samples.some(r=>r.code!==200))process.exitCode=1;
