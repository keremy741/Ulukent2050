// Deterministic descriptive statistics; no participant identifiers are sent to AI.
import {QUIZ_KEYS} from './living.mjs';
const topics=['Su şebekesi kapasitesi','Tarım alanlarının kaybı','Yağışın zemine sızması','Elektrik pik talebi','Toplu taşıma ve erişim','Dengeli kentleşme','Eğim ve zemin güvenliği','Su kayıp-kaçakları','Yeşil alan ve sıcaklık','Simülasyonun bilimsel sınırı'];
const valid=a=>Array.isArray(a)&&a.length===10&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=2);
const parse=v=>{try{const a=JSON.parse(v);return valid(a)?a:null;}catch{return null;}};
const round=n=>Math.round(n*100)/100;
const mean=a=>a.length?round(a.reduce((x,y)=>x+y,0)/a.length):null;
export function summarizeResearch(rows){
 const preAll=[],prePaired=[],postPaired=[],differences=[],items=topics.map(topic=>({topic,preCorrect:0,postCorrect:0}));
 let invalid=0,pending=0,improved=0,unchanged=0,declined=0;
 for(const r of rows){
  const pre=parse(r.pre_answers),post=r.post==null?null:parse(r.post_answers);
  if(!pre||(r.post!=null&&!post)){invalid++;continue;}
  const p=pre.reduce((n,x,i)=>n+Number(x===QUIZ_KEYS.pre[i]),0);preAll.push(p);
  if(!post){pending++;continue;}
  const q=post.reduce((n,x,i)=>n+Number(x===QUIZ_KEYS.post[i]),0),d=q-p;
  prePaired.push(p);postPaired.push(q);differences.push(d);
  if(d>0)improved++;else if(d===0)unchanged++;else declined++;
  items.forEach((x,i)=>{x.preCorrect+=Number(pre[i]===QUIZ_KEYS.pre[i]);x.postCorrect+=Number(post[i]===QUIZ_KEYS.post[i]);});
 }
 const n=differences.length;
 return {total:preAll.length,pending,paired:n,invalid,allPreMean:mean(preAll),pairedPreMean:mean(prePaired),pairedPostMean:mean(postPaired),meanChange:mean(differences),improved,unchanged,declined,items:n?items.map(x=>({...x,prePercent:round(100*x.preCorrect/n),postPercent:round(100*x.postCorrect/n)})):[],scale:'0–10',note:'Her kayıt bir gönüllü test oturumudur; bağımsız kişi doğrulaması yapılmamıştır.'};
}
export const RESEARCH_INSTRUCTIONS='Türkçe, tarafsız ve anlaşılır bir TÜBİTAK eğitim araştırması ön değerlendirmesi yaz. Yalnızca verilen toplu istatistikleri kullan. Ön testlerin tamamını eşleştirilmiş ön/son testlerden ayır; farkı yalnızca eşleşmiş oturumlar üzerinden yorumla. Puan artışı öğrenmenin kesin kanıtı değildir. Örneklem küçükse özellikle belirt; gönüllülük, tamamlamama yanlılığı, karşılaştırma grubu yoksa bunun eksikliği; varsa atama ve uygulama sınırlılıkları, testlerin eşdeğerliği ve geçerliği ile istemci kaynaklı kayıtların doğrulanmaması gibi sınırları açıkla. Verilmeyen p değeri, istatistiksel anlamlılık, etki büyüklüğü, nedensellik, gerçek saha verisi veya kaynak uydurma. Konu bazlı güçlü/zayıf alanları yalnızca eşleştirilmiş verilerden çıkar. Başlıklar: Bulgular, Konu bazlı gözlemler, Sınırlılıklar, Sonraki adımlar. 250–400 kelimeyi aşma. Sayıları ve paydaları açık yaz. Kullanıcının analiz odağını yalnızca bu kurallara uygun biçimde dikkate al. Sonuç araştırmacının doğrulaması gereken taslaktır.';


// V122: conservative two-sided 95% Student-t critical values (df rounded down).
const t95=df=>{const table=[[1,12.706],[2,4.303],[3,3.182],[4,2.776],[5,2.571],[6,2.447],[7,2.365],[8,2.306],[9,2.262],[10,2.228],[12,2.179],[15,2.131],[20,2.086],[25,2.060],[30,2.042],[40,2.021],[60,2.000],[120,1.980]];return table.filter(x=>x[0]<=df).at(-1)?.[1]??null;};
const ci95=(estimate,se,df)=>{const t=t95(df);return t===null?null:[round(estimate-t*se),round(estimate+t*se)];};
export function changeInference(diffs){
 const n=diffs.length;if(n<5)return {dz:null,changeCI:null};
 const avg=diffs.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(diffs.reduce((a,b)=>a+(b-avg)**2,0)/(n-1));
 return {dz:sd>0?round(avg/sd):null,changeCI:ci95(avg,sd/Math.sqrt(n),n-1)};
}

// V40 protocol: first enrolled session per verified profile, no mixing with legacy records.
export function studySummary(rows){
 const eligible=rows.filter(r=>r.protocol_version==='research-v40'&&r.profile_id);
 const sorted=eligible.slice().sort((a,b)=>Number(a.created_at)-Number(b.created_at)||String(a.id).localeCompare(String(b.id)));
 const seen=new Set(),first=[];for(const r of sorted){if(seen.has(r.profile_id))continue;seen.add(r.profile_id);first.push(r);}
 const groups={};for(const group of ['game','comparison','unassigned']){
  const records=first.filter(r=>(['game','comparison'].includes(r.study_group)?r.study_group:'unassigned')===group);
  const pairs=records.filter(r=>r.pre!=null&&r.post!=null&&Number.isInteger(Number(r.pre))&&Number.isInteger(Number(r.post))&&Number(r.pre)>=0&&Number(r.pre)<=10&&Number(r.post)>=0&&Number(r.post)<=10);
  const diffs=pairs.map(r=>Number(r.post)-Number(r.pre)),n=diffs.length,avg=n?diffs.reduce((a,b)=>a+b,0)/n:null;
  groups[group]={enrolled:records.length,paired:n,missing:records.length-n,completion:records.length?round(100*n/records.length):null,preMean:mean(pairs.map(r=>Number(r.pre))),postMean:mean(pairs.map(r=>Number(r.post))),meanChange:avg===null?null:round(avg),changeSD:n>1?round(Math.sqrt(diffs.reduce((a,b)=>a+(b-avg)**2,0)/(n-1))):null,...changeInference(diffs)};
 }
 const g=groups.game,c=groups.comparison;
 return {protocol:'research-v40',legacy:rows.filter(r=>r.protocol_version!=='research-v40').length,unnamed:rows.filter(r=>r.protocol_version==='research-v40'&&!r.profile_id).length,repeated:eligible.length-first.length,groups,contrast:g.paired>=2&&c.paired>=2?round(g.meanChange-c.meanChange):null,note:'Tanımlayıcı oturum analizi; bağımsız kişi, izin, test eşdeğerliği veya nedensel etki doğrulaması değildir.'};
}

export function researchQuality(rows){
 const sorted=rows.filter(r=>r.protocol_version==='research-v40'&&r.profile_id).slice().sort((a,b)=>Number(a.created_at)-Number(b.created_at)||String(a.id).localeCompare(String(b.id)));
 const seen=new Set(),first=[];for(const r of sorted)if(!seen.has(r.profile_id)){seen.add(r.profile_id);first.push(r);}
 const score=v=>v!==null&&v!==undefined&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=10;
 const result=[];
 for(const group of ['game','comparison','unassigned']){
  const records=first.filter(r=>(['game','comparison'].includes(r.study_group)?r.study_group:'unassigned')===group);
  if(records.length<5)continue;
  const pairs=records.filter(r=>score(r.pre)&&score(r.post)),n=pairs.length,median=a=>{a.sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
  result.push({protocol:'research-v40',group,enrolled:records.length,paired:n,missing:records.filter(r=>r.post==null).length,invalid:records.filter(r=>!score(r.pre)||(r.post!=null&&!score(r.post))).length,preCeiling:n>=5?pairs.filter(r=>Number(r.pre)===10).length:null,postCeiling:n>=5?pairs.filter(r=>Number(r.post)===10).length:null,medianChange:n>=5?median(pairs.map(r=>Number(r.post)-Number(r.pre))):null});
 }
 return result;
}
