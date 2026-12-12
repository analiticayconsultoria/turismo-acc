// Cifras de la página «Turismo premium» (premium.html).
// Todo sale de los datos del tablero (DASHBOARD_DATA, PUNA_DATA, HOTEL_DATA): no hay números escritos a mano.
// tests/test_premium.cjs recalcula cada cifra por separado y la compara con esta función.
(function(root){
'use strict';
const ok=v=>typeof v==='number'&&isFinite(v);
const ym=(y,m)=>y+'-'+String(m+1).padStart(2,'0');
const EOH={c12:'1 y 2 estrellas',c3:'3 estrellas/boutiques/aparts',c45:'4 y 5 estrellas',para:'Para Hoteles',tot:'Total'};
const PUNA_45=['Hotel 4 estrellas','Hotel 5 estrellas'];
const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;

function compute(D,P,H){
 // ---------- Oferta (PUNA)
 const ci=Object.fromEntries(P.columns.map((c,i)=>[c,i]));
 const prem=new Set(P.classes.map((c,i)=>PUNA_45.includes(c.name)?i:-1).filter(i=>i>=0));
 const CBA=P.provinces.findIndex(p=>p.name==='Córdoba');
 const prov={},loc={},all={ar:0,cba:0};const ar={est:0,pl:0,hab:0};
 for(const r of P.rows){
  const L=P.localities[r[ci.locality]],pl=r[ci.plazas]||0;
  all.ar+=pl;if(L[0]===CBA)all.cba+=pl;
  if(!prem.has(r[ci.class]))continue;
  const add=o=>{o.est+=r[ci.establecimientos]||0;o.pl+=pl;o.hab+=r[ci.habitaciones]||0;};
  add(ar);const pn=P.provinces[L[0]].name;add(prov[pn]=prov[pn]||{name:pn,est:0,pl:0,hab:0});
  if(L[0]===CBA){const ln=L[2]==='Córdoba'?'Córdoba capital':L[2];add(loc[ln]=loc[ln]||{name:ln,est:0,pl:0,hab:0});}
 }
 const top=Object.values(prov).sort((a,b)=>b.est-a.est||b.pl-a.pl);
 const cba=prov['Córdoba'];
 const supply={ar,cba,top,
  rankEst:top.findIndex(r=>r.name==='Córdoba')+1,
  rankPl:Object.values(prov).sort((a,b)=>b.pl-a.pl).findIndex(r=>r.name==='Córdoba')+1,
  cbaShare:cba.pl/all.cba*100,arShare:ar.pl/all.ar*100,
  locs:Object.values(loc).sort((a,b)=>b.pl-a.pl||b.est-a.est)};

 // ---------- Ocupación de plazas (EOH)
 const OCC=new Map();for(const r of D.eoh.occupancy)if(r.metric==='plazas'&&ok(r.value))OCC.set(r.scope+'|'+r.category+'|'+r.period,r.value);
 const om=(s,c,y,m)=>OCC.get(s+'|'+c+'|'+ym(y,m))??null;
 const meanMonths=(s,c,y,n)=>{const xs=[];for(let m=0;m<n;m++){const v=om(s,c,y,m);if(v===null)return null;xs.push(v);}return avg(xs);};
 const years=[...new Set(D.eoh.occupancy.filter(r=>r.scope==='Córdoba'&&r.category===EOH.c45&&r.metric==='plazas'&&ok(r.value)).map(r=>+r.period.slice(0,4)))].sort();
 const fullYears=years.filter(y=>meanMonths('Córdoba',EOH.c45,y,12)!==null);
 const fullYear=fullYears.at(-1);
 const partialYear=years.at(-1)>fullYear?years.at(-1):null;
 let partialMonths=0;if(partialYear)while(partialMonths<12&&om('Córdoba',EOH.c45,partialYear,partialMonths)!==null)partialMonths++;
 const ytdY=partialYear||fullYear,ytdN=partialYear?partialMonths:12;
 const by=(fn)=>Object.fromEntries(Object.entries(EOH).map(([k,c])=>[k,fn(c)]));
 const full=by(c=>meanMonths('Córdoba',c,fullYear,12));
 const ytd=by(c=>meanMonths('Córdoba',c,ytdY,ytdN));
 const ytdPrev=by(c=>meanMonths('Córdoba',c,ytdY-1,ytdN));
 const seasonOf=c=>{const xs=[];for(let m=0;m<12;m++)xs.push(om('Córdoba',c,fullYear,m));let hi=0,lo=0;xs.forEach((v,i)=>{if(v>xs[hi])hi=i;if(v<xs[lo])lo=i;});return {hi,lo,hiV:xs[hi],loV:xs[lo],ratio:xs[hi]/xs[lo]};};
 const monthly={c45:[],c12:[]};for(let m=0;m<12;m++){monthly.c45.push(om('Córdoba',EOH.c45,fullYear,m));monthly.c12.push(om('Córdoba',EOH.c12,fullYear,m));}
 const trendFrom=2016;
 const trend=[];for(let y=trendFrom;y<=ytdY;y++){const part=y===partialYear;const n=part?ytdN:12;trend.push({year:y,partial:part,cba:meanMonths('Córdoba',EOH.c45,y,n),ar:meanMonths('Argentina',EOH.c45,y,n)});}
 // Mes más alto de 4 y 5 estrellas en el año en curso y desde cuándo no se veía un valor igual o mayor.
 let bestMonth=null;
 if(partialYear){for(let m=0;m<partialMonths;m++){const v=om('Córdoba',EOH.c45,partialYear,m);if(!bestMonth||v>bestMonth.v)bestMonth={m,v};}
  const first=ym(partialYear,0);const prev=D.eoh.occupancy.filter(r=>r.scope==='Córdoba'&&r.category===EOH.c45&&r.metric==='plazas'&&ok(r.value)&&r.period<first&&r.value>=bestMonth.v).map(r=>r.period).sort();
  bestMonth.since=prev.at(-1)||null;}
 const occ={fullYear,partialYear:ytdY,partialMonths:ytdN,full,ytd,ytdPrev,
  fullAr:meanMonths('Argentina',EOH.c45,fullYear,12),ytdAr:meanMonths('Argentina',EOH.c45,ytdY,ytdN),
  season:{c45:seasonOf(EOH.c45),c12:seasonOf(EOH.c12)},monthly,trend,bestMonth};

 // ---------- Ciudad de Córdoba (observatorio municipal)
 const reps=(H?.observatory?.reports||[]).slice().sort((a,b)=>a.period.localeCompare(b.period));
 const star=(r,s)=>r.categories?.find(c=>c.stars===s&&c.type==='hotel')?.occupancy_percent??null;
 const capital={quarters:reps.map(r=>({year:r.year,quarter:r.quarter,total:r.occupancy_percent,s4:star(r,4),s5:star(r,5)})).filter(q=>ok(q.s4)&&ok(q.s5)&&ok(q.total))};

 // ---------- Exterior: ETI (aeropuerto de Córdoba) y ANAC (llegadas internacionales a SACO)
 const I=D.international;
 const etiY=(g,y,f)=>{const rs=I.series.filter(r=>r.flow==='receptivo'&&r.gateway===g&&r.period.startsWith(y+'-'));return rs.length===4&&rs.every(r=>ok(r[f]))?rs.reduce((a,r)=>a+r[f],0):null;};
 const spendY=(g,y)=>{const rs=I.spending.filter(r=>r.flow==='receptivo'&&r.gateway===g&&r.period.startsWith(y+'-'));return rs.length===4&&rs.every(r=>ok(r.gasto_total_usd))?rs.reduce((a,r)=>a+r.gasto_total_usd,0):null;};
 const motY=(g,y,mo)=>{const rs=I.motives.filter(r=>r.flow==='receptivo'&&r.gateway===g&&r.motive===mo&&r.period.startsWith(y+'-'));return rs.length===4&&rs.every(r=>ok(r.turistas))?rs.reduce((a,r)=>a+r.turistas,0):null;};
 const airY=y=>{let t=0;for(let m=0;m<12;m++){const r=D.air.monthly.find(x=>x.scope==='SACO'&&x.direction==='llegadas'&&x.kind==='Internacional'&&x.period===ym(y,m));if(!r||!ok(r.pasajeros))return null;t+=r.pasajeros;}return t;};
 const etiYears=[...new Set(I.series.filter(r=>r.gateway==='Aep. Córdoba'&&r.flow==='receptivo').map(r=>+r.period.slice(0,4)))].filter(y=>etiY('Aep. Córdoba',y,'turistas')!==null&&airY(y)!==null);
 const year=etiYears.at(-1);
 const daily=g=>spendY(g,year)/etiY(g,year,'pernoctes');
 const GW=[['Aep. Córdoba','Aeropuerto de Córdoba'],['Aep. Mendoza','Aeropuerto de Mendoza'],['Ezeiza y Aeroparque','Ezeiza y Aeroparque']];
 const eti=etiY('Aep. Córdoba',year,'turistas'),air=airY(year);
 const a19=airY(2019),e19=etiY('Aep. Córdoba',2019,'turistas');
 const intl={year,eti,air,
  etiChg:(eti/etiY('Aep. Córdoba',year-1,'turistas')-1)*100,
  airChg:(air/airY(year-1)-1)*100,
  eti19Chg:(eti/e19-1)*100,
  vfrShare:motY('Aep. Córdoba',year,'Visita flia/amigos')/eti*100,
  leisureShare:motY('Aep. Córdoba',year,'Vacaciones/ocio/recreación')/eti*100,
  dailyCba:daily('Aep. Córdoba'),dailyMza:daily('Aep. Mendoza'),dailyBa:daily('Ezeiza y Aeroparque'),
  daily:GW.map(([g,name])=>({name,cba:g==='Aep. Córdoba',daily:daily(g),stay:etiY(g,year,'pernoctes')/etiY(g,year,'turistas')})).reverse(),
  index:[2019,...etiYears.filter(y=>y>=2022)].map(y=>({year:y,air:airY(y)/a19*100,eti:etiY('Aep. Córdoba',y,'turistas')/e19*100}))};
 return {supply,occ,capital,intl};
}
const api={compute};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PremiumModel=api;
})(typeof window!=='undefined'?window:globalThis);
