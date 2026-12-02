// V152 illustrative scenario comparison, not a calibrated prediction.
export const BASE=[['29 Ekim',3312,5294],['30 Ağustos',10813,16332],['9 Eylül',3987,7475]];
export function twin(growth,investment,protection){
 if(![growth,investment,protection].every(Number.isFinite)||growth<0||growth>4||investment<0||investment>100||protection<0||protection>100)throw Error('invalid_assumptions');
 const base=BASE.reduce((a,x)=>a+x[2],0),years=31;
 const population=BASE.map(([name,previous,n])=>({name,previous,base:n,hypothetical:Math.round(n*(1+growth/100)**years)}));
 const demand=(1+growth/100)**years;
 // Dimensionless indices. 2019 reference = 100, not measured capacity or hectares.
 return {baseYear:2019,horizon:2050,baseTotal:base,population,growth,investment,protection,demandIndex:Math.round(demand*100),capacityIndex:100+investment,pressureIndex:Math.round(100*demand/(1+investment/100)),landPressureIndex:Math.round(100*(demand-1)*(1-protection/100)),source:'İBB Menemen 1/5000 nazım imar planı açıklama raporu, Tablo 2; TÜİK ADNKS',limitations:'Üç mahalle örneği; resmi Ulukent sınırı toplamı değildir. 2019 başlangıcı güncel veri değildir. Sabit büyüme ve kapasite/koruma katsayıları varsayımdır. Tarım alanı hektarı, gerçek şebeke kapasitesi veya gelecekteki nüfus tahmini değildir.'};
}
