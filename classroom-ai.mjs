const keys=['water','power','farm','nature','access','housing'];
const mean=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length*10)/10:null;
export function classroomPayload(r){
 const players=[...r.players.values()].filter(p=>p.turn>0).sort((a,b)=>Number(a.alias.slice(2))-Number(b.alias.slice(2)));
 const data=players.map(p=>({id:p.alias,completed:p.turn===(r.hosted&&r.mode==='quick5'?5:r.hosted&&r.mode==='quick10'?10:20)&&!p.forfeited,rounds:p.turn,rank:p.cityRank??null,finalScore:p.score,history:(p.history||[]).map(x=>[x.turn,x.score,...x.values])}));
 const complete=data.filter(x=>x.completed);
 const series=Array.from({length:r.round},(_,i)=>{const rows=data.map(p=>p.history.find(x=>x[0]===i+1)).filter(Boolean);return [i+1,rows.length,...Array.from({length:7},(_,j)=>mean(rows.map(x=>x[j+1])))];});
 return {scenario:r.scenario,difficulty:r.difficulty,rounds:r.round,totalParticipants:r.players.size,completed:complete.length,unfinished:r.players.size-complete.length,meanFinalScore:mean(complete.map(p=>p.finalScore)),columns:['round','cityScore',...keys],aggregateColumns:['round','participants','cityScore',...keys],aggregate:series,players:data};
}
export const CLASSROOM_PROMPT='Sürdürülebilir Şehirler/Ulukent eğitim simülasyonunun Türkçe final değerlendirmesini yap. Girdi yalnızca takma kodlar, senaryo, zorluk ve tur bazlı istemci bildirimli şehir puanlarıdır. Altı alan: water su, power elektrik, farm tarım, nature çevre, access ulaşım, housing konut. Her satırın sütunları veride tanımlıdır. Sadece mevcut verileri kullan. Genel özette veride belirtilen tur sayısının eğilimi, alanların güçlü/zayıf yönleri, denge ve sonraki stratejiler, tamamlayan sayısı ile sınırları belirt. Her veri sahibi oyuncu kodu için kişiselleştirilmiş, yapıcı ve kısa (en fazla 35 kelime) bir performans yorumu oluştur; güçlü bir alan ve geliştirilecek alanı sayısal kanıtla belirt. Eksik oturumları tamamlanmış gibi yorumlama. Kararların kesin nedenini, gerçek saha verisini, öğrenme sonucunu, kişilik veya zekâyı çıkarma. Ön/son test verisi bu analizde yoktur. Verilen sıralamayı değiştirme. Sadece geçerli JSON döndür: {"summary":"...","players":[{"id":"U-1","feedback":"..."}]}. Genel özet en fazla 230 kelime; her girdideki oyuncu için bir kayıt, başka kod yok. Markdown kullanma.';
export function parseClassroomAnalysis(raw,payload){
 const parsed=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
 if(typeof parsed.summary!=='string'||!parsed.summary.trim()||parsed.summary.length>2500||!Array.isArray(parsed.players)||parsed.players.length!==payload.players.length)throw Error('invalid_analysis');
 const expected=new Set(payload.players.map(p=>p.id)),seen=new Set();
 for(const p of parsed.players){if(!p||!expected.has(p.id)||seen.has(p.id)||typeof p.feedback!=='string'||!p.feedback.trim()||p.feedback.length>600)throw Error('invalid_analysis');seen.add(p.id);}
 return {summary:parsed.summary.trim(),players:parsed.players.map(p=>({id:p.id,feedback:p.feedback.trim()})),at:Date.now()};
}
