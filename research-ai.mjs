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
