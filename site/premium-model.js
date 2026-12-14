// Cifras del tablero «Turismo premium» (premium.html).
// Todo sale de los datos ya cargados (DASHBOARD_DATA, PUNA_DATA): no hay números escritos a mano.
// Cada indicador se calcula igual para Córdoba, para cada región turística y para el país,
// así la página solo elige cuál mostrar al lado de Córdoba.
// tests/test_premium.py recalcula cada cifra por separado, en Python, y la compara con esta función.
(function(root){
'use strict';
const ok=v=>typeof v==='number'&&isFinite(v);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const mean=xs=>xs.length?sum(xs)/xs.length:null;
const ym=(y,m)=>y+'-'+String(m).padStart(2,'0');
const addMonths=(p,n)=>{let y=+p.slice(0,4),m=+p.slice(5,7)-1+n;y+=Math.floor(m/12);m=((m%12)+12)%12;return ym(y,m+1);};

// Regiones turísticas de la EOH. Córdoba es una región en sí misma (la provincia).
const SCOPES=['Córdoba','Argentina','CABA','Buenos Aires','Litoral','Norte','Cuyo','Patagonia'];
const REGIONS=SCOPES.filter(s=>s!=='Argentina');
// Nombres de provincia de la ANAC que el padrón escribe distinto.
const PROV_ALIAS={'Ciudad Autónoma de Buenos Aires':'Ciudad de Buenos Aires','Tierra del Fuego, Antártida e Islas del Atlántico Sur':'Tierra del Fuego'};
// Aeropuertos que mide la ETI y la región con la que pueden compararse. El resto no tiene dato.
const ETI_GATE={'Córdoba':'Aep. Córdoba','Cuyo':'Aep. Mendoza','CABA':'Ezeiza y Aeroparque','Buenos Aires':'Ezeiza y Aeroparque'};
// La EVyTH divide la provincia de Buenos Aires en dos.
const EVYTH_SCOPES={'Buenos Aires':['PBA - Partidos del GBA','PBA - Resto']};

// Grupos de categorías hoteleras del padrón (PUNA).
const GROUPS=[
 ['1 y 2 estrellas',['Hotel 1 estrella','Hotel 2 estrellas']],
 ['3 estrellas',['Hotel 3 estrellas']],
 ['4 estrellas',['Hotel 4 estrellas']],
 ['5 estrellas',['Hotel 5 estrellas']],
 ['Apart y boutique',['Apart hotel','Hotel boutique']],
 ['Otros hoteles',['Hotel sin categorizar','Hotel sindical / mutual','Motel']]
];
const C45=['Hotel 4 estrellas','Hotel 5 estrellas'];
const EOH45='4 y 5 estrellas',EOHTOT='Total';
// Mercados de la ETI llevados a grupos comunes a los tres aeropuertos.
const MARKETS=['Brasil','Chile','Resto de América','América del Norte','Europa y resto del mundo'];
const MARKET_GROUP={'EE.UU, Canadá y México':'América del Norte','EE.UU, Canadá':'América del Norte','EE.UU y Canadá':'América del Norte','Bolivia':'Resto de América','Paraguay':'Resto de América','Uruguay':'Resto de América','Resto América':'Resto de América','Europa':'Europa y resto del mundo','Resto del Mundo':'Europa y resto del mundo'};
const REGULAR=52; // vuelos de llegada en 12 meses: uno por semana

function compute(D,P){
 const out={scopes:SCOPES,regions:REGIONS,by:{},meta:{}};
 for(const s of SCOPES)out.by[s]={};
 const regionOfProv=Object.fromEntries(P.provinces.map(p=>[p.name,p.region]));
 const regionOf=name=>regionOfProv[PROV_ALIAS[name]||name]||null;
 const inScope=(s,region)=>s==='Argentina'||s===region;

 // ---------- 1. Alojamiento (PUNA)
 const ci=Object.fromEntries(P.columns.map((c,i)=>[c,i]));
 const groupOf={};GROUPS.forEach(([g,cs])=>cs.forEach(c=>{groupOf[c]=g;}));
 const zero=()=>({est45:0,pl45:0,est4:0,pl4:0,est5:0,pl5:0,plTot:0,plHot:0,groups:Object.fromEntries(GROUPS.map(g=>[g[0],0]))});
 const acc=Object.fromEntries(SCOPES.map(s=>[s,zero()]));
 const locs={};const cbaProv=P.provinces.findIndex(p=>p.name==='Córdoba');
 for(const r of P.rows){
  const L=P.localities[r[ci.locality]],cls=P.classes[r[ci.class]],region=P.provinces[L[0]].region;
  const pl=r[ci.plazas]||0,est=r[ci.establecimientos]||0;
  for(const s of SCOPES){if(!inScope(s,region))continue;const a=acc[s];
   a.plTot+=pl;
   if(cls.type===0){a.plHot+=pl;if(groupOf[cls.name])a.groups[groupOf[cls.name]]+=pl;}
   if(C45.includes(cls.name)){a.est45+=est;a.pl45+=pl;if(cls.name===C45[0]){a.est4+=est;a.pl4+=pl;}else{a.est5+=est;a.pl5+=pl;}}
  }
  if(L[0]===cbaProv&&C45.includes(cls.name)){const n=L[2]==='Córdoba'?'Córdoba capital':L[2];const o=locs[n]=locs[n]||{name:n,est:0,pl:0};o.est+=est;o.pl+=pl;}
 }
 for(const s of SCOPES){const a=acc[s],o=out.by[s];
  Object.assign(o,{est45:a.est45,pl45:a.pl45,est4:a.est4,pl4:a.pl4,est5:a.est5,pl5:a.pl5,plTot:a.plTot,plHot:a.plHot,
   share45:a.plTot?a.pl45/a.plTot*100:null,share45Hot:a.plHot?a.pl45/a.plHot*100:null,size45:a.est45?a.pl45/a.est45:null,
   groups:GROUPS.map(([g])=>({name:g,pl:a.groups[g],share:a.plHot?a.groups[g]/a.plHot*100:null}))});
 }
 out.cbaLocalities=Object.values(locs).sort((a,b)=>b.pl-a.pl||a.name.localeCompare(b.name));
 out.meta.puna={year:P.year};

 // ---------- 2. Vuelos que llegan (ANAC): 12 meses que terminan antes de los 3 últimos, que son provisorios
 const A=D.air,last=A.periods[A.periods.length-1];
 const airTo=addMonths(last,-3),airFrom=addMonths(airTo,-11);
 const apRegion={};for(const [code,ap] of Object.entries(A.airports))if(ap.domestic)apRegion[code]=regionOf(ap.province);
 const rc=Object.fromEntries(A.route_columns.map((c,i)=>[c,i]));
 const routes={};
 for(const s of SCOPES)Object.assign(out.by[s],{seatsInt:0,seatsDom:0});
 for(const r of A.route_rows){
  const p=r[rc.period];if(p<airFrom||p>airTo)continue;
  const dest=apRegion[r[rc.destination]];if(!dest)continue;
  const kind=A.route_columns&&r[rc.kind_index]===1?'int':'dom';
  // En vuelos de cabotaje, un origen de la misma región no trae a nadie de afuera de la región.
  const targets=kind==='int'?['Argentina',dest]:(apRegion[r[rc.origin]]===dest?[]:[dest]);
  for(const s of targets){
   const o=out.by[s];if(kind==='int')o.seatsInt+=r[rc.asientos]||0;else o.seatsDom+=r[rc.asientos]||0;
   const k=s+'|'+kind+'|'+r[rc.origin];const x=routes[k]=routes[k]||{s,kind,origin:r[rc.origin],vuelos:0,asientos:0};
   x.vuelos+=r[rc.vuelos]||0;x.asientos+=r[rc.asientos]||0;
  }
 }
 out.by.Argentina.seatsDom=null;
 const regular=Object.values(routes).filter(o=>o.vuelos>=REGULAR);
 const apName=code=>{const ap=A.airports[code];if(!ap)return code;return ap.domestic?(ap.city||ap.name)+' ('+ap.province.replace('Ciudad Autónoma de Buenos Aires','CABA')+')':(ap.city||ap.name)+' ('+ap.country+')';};
 for(const s of SCOPES){
  const ints=regular.filter(o=>o.s===s&&o.kind==='int'),doms=regular.filter(o=>o.s===s&&o.kind==='dom');
  out.by[s].destInt=ints.length;out.by[s].destDom=s==='Argentina'?null:doms.length;
  if(s==='Córdoba'){
   const fmt=xs=>xs.map(o=>({code:o.origin,name:apName(o.origin),asientos:o.asientos,vuelos:o.vuelos})).sort((a,b)=>b.asientos-a.asientos||a.code.localeCompare(b.code));
   out.cbaRoutesInt=fmt(ints);out.cbaRoutesDom=fmt(doms);
  }
 }
 out.meta.air={from:airFrom,to:airTo,last,regular:REGULAR};

 // ---------- 3. Ocupación hotelera (EOH): últimos 12 meses con dato para todas las regiones
 const E=D.eoh,occ={};
 for(const r of E.occupancy){if(r.metric!=='plazas'||!ok(r.value))continue;(occ[r.scope+'|'+r.category]=occ[r.scope+'|'+r.category]||{})[r.period]=r.value;}
 const occTo=SCOPES.map(s=>Object.keys(occ[s+'|'+EOH45]||{}).sort().pop()||'0000-00').sort()[0];
 const occFrom=addMonths(occTo,-11);
 const months=(a,b)=>{const xs=[];for(let p=a;p<=b;p=addMonths(p,1))xs.push(p);return xs;};
 const w12=months(occFrom,occTo);
 const seasonYear=+occTo.slice(0,4)-(occTo.slice(5)==='12'?0:1);
 const fy=months(seasonYear+'-01',seasonYear+'-12');
 const m24=months(addMonths(occTo,-23),occTo);
 for(const s of SCOPES){const o=out.by[s],m45=occ[s+'|'+EOH45]||{},mt=occ[s+'|'+EOHTOT]||{};
  const v45=w12.map(p=>m45[p]),vt=w12.map(p=>mt[p]);
  o.occ45=v45.every(ok)?mean(v45):null;o.occTot=vt.every(ok)?mean(vt):null;
  o.occGap=ok(o.occ45)&&ok(o.occTot)?o.occ45-o.occTot:null;
  const y=fy.map(p=>m45[p]);
  o.season=y.every(ok)&&Math.min(...y)>0?Math.max(...y)/Math.min(...y):null;
  o.occ45Monthly=m24.map(p=>ok(m45[p])?m45[p]:null);
  // Viajeros alojados en todos los hoteles y parahoteles, mismos 12 meses.
  const rows=(E.scopes[s]||[]).filter(r=>r.period>=occFrom&&r.period<=occTo);
  const has=rows.length===12&&rows.every(r=>ok(r.viajeros)&&ok(r.viajeros_no_residentes)&&ok(r.pernoctes));
  o.viajeros=has?sum(rows.map(r=>r.viajeros)):null;
  o.pctNoRes=has?sum(rows.map(r=>r.viajeros_no_residentes))/o.viajeros*100:null;
  o.stayHotel=has?sum(rows.map(r=>r.pernoctes))/o.viajeros:null;
 }
 out.meta.eoh={from:occFrom,to:occTo,seasonYear,months24:m24};

 // ---------- 4. Turistas argentinos (EVyTH): últimos cuatro trimestres con dato
 const I=D.internal.scopes;
 const qLast=Object.values(I).map(rs=>rs[rs.length-1].period).sort()[0];
 const qs=[addMonths(qLast,-9),addMonths(qLast,-6),addMonths(qLast,-3),qLast];
 for(const s of SCOPES){const o=out.by[s],names=EVYTH_SCOPES[s]||[s];
  const rows=names.flatMap(n=>(I[n]||[]).filter(r=>qs.includes(r.period)));
  const has=rows.length===4*names.length&&rows.every(r=>ok(r.turistas)&&ok(r.pernoctes)&&ok(r.gasto_total_ars_const));
  o.turInt=has?sum(rows.map(r=>r.turistas)):null;
  o.stayInt=has?sum(rows.map(r=>r.pernoctes))/o.turInt:null;
  o.spendInt=has?sum(rows.map(r=>r.gasto_total_ars_const))/o.turInt:null;
 }
 out.meta.evyth={quarters:qs,base:D.ipc.base_label};

 // ---------- 5. Turistas del exterior (ETI): últimos cuatro trimestres, solo los aeropuertos que mide
 const X=D.international;
 const eLast=X.series.filter(r=>r.flow==='receptivo'&&r.gateway==='Aep. Córdoba').map(r=>r.period).sort().pop();
 const eqs=[addMonths(eLast,-9),addMonths(eLast,-6),addMonths(eLast,-3),eLast];
 for(const s of SCOPES){const o=out.by[s],g=ETI_GATE[s]||null;o.etiGate=g;
  o.turExt=o.stayExt=o.dailyExt=null;if(!g)continue;
  const se=X.series.filter(r=>r.flow==='receptivo'&&r.gateway===g&&eqs.includes(r.period));
  const sp=X.spending.filter(r=>r.flow==='receptivo'&&r.gateway===g&&eqs.includes(r.period));
  if(se.length!==4||!se.every(r=>ok(r.turistas)&&ok(r.pernoctes)))continue;
  o.turExt=sum(se.map(r=>r.turistas));
  o.stayExt=sum(se.map(r=>r.pernoctes))/o.turExt;
  o.dailyExt=sp.length===4&&sp.every(r=>ok(r.gasto_total_usd))?sum(sp.map(r=>r.gasto_total_usd))/sum(se.map(r=>r.pernoctes)):null;
 }
 // De dónde vienen, por aeropuerto. Cada aeropuerto agrupa los países distinto: se llevan a cinco grupos comunes.
 out.markets={};
 for(const g of new Set(Object.values(ETI_GATE))){const mk={};
  for(const r of X.markets)if(r.flow==='receptivo'&&r.gateway===g&&eqs.includes(r.period)&&ok(r.turistas)){const n=MARKET_GROUP[r.market]||r.market;mk[n]=(mk[n]||0)+r.turistas;}
  const tot=sum(Object.values(mk));
  out.markets[g]=MARKETS.filter(n=>n in mk).concat(Object.keys(mk).filter(n=>!MARKETS.includes(n))).map(n=>({name:n,turistas:mk[n],share:mk[n]/tot*100}));
 }
 out.meta.eti={quarters:eqs};

 // ---------- Indicadores de la tabla. better: 1 = más es mejor; -1 = menos es mejor; 0 = no se califica.
 out.indicators=[
  {block:'Qué tiene',key:'pl45',label:'Plazas en hoteles de 4 y 5 estrellas',unit:'n',better:0,src:'puna'},
  {block:'Qué tiene',key:'est45',label:'Hoteles de 4 y 5 estrellas',unit:'n',better:0,src:'puna'},
  {block:'Qué tiene',key:'share45',label:'Peso de 4 y 5 estrellas en todas las plazas',unit:'%',better:1,src:'puna'},
  {block:'Qué tiene',key:'size45',label:'Plazas por hotel de 4 y 5 estrellas',unit:'d0',better:0,src:'puna'},
  {block:'Qué ofrece',key:'seatsInt',label:'Asientos internacionales que llegan',unit:'n',better:0,src:'air'},
  {block:'Qué ofrece',key:'destInt',label:'Ciudades del exterior con vuelo semanal directo',unit:'n',better:0,src:'air'},
  {block:'Qué ofrece',key:'destDom',label:'Ciudades del país con vuelo semanal directo',unit:'n',better:0,src:'air'},
  {block:'Qué le llega',key:'occ45',label:'Ocupación de plazas en 4 y 5 estrellas',unit:'%',better:1,src:'eoh'},
  {block:'Qué le llega',key:'occGap',label:'Ocupación de 4 y 5 estrellas menos la de todos',unit:'pp',better:0,src:'eoh'},
  {block:'Qué le llega',key:'season',label:'Mes más lleno sobre mes más vacío, 4 y 5 estrellas',unit:'x',better:-1,src:'eohYear'},
  {block:'Qué le llega',key:'pctNoRes',label:'Viajeros del exterior en los hoteles',unit:'%',better:1,src:'eoh'},
  {block:'Qué le llega',key:'stayHotel',label:'Noches por viajero en los hoteles',unit:'d2',better:1,src:'eoh'},
  {block:'Qué le llega',key:'turInt',label:'Turistas argentinos que llegan',unit:'n',better:0,src:'evyth'},
  {block:'Qué le llega',key:'spendInt',label:'Gasto por turista argentino',unit:'ars',better:1,src:'evyth'},
  {block:'Qué le llega',key:'dailyExt',label:'Gasto diario del turista del exterior',unit:'usd',better:1,src:'eti'}
 ];
 return out;
}
const api={compute,SCOPES,REGIONS,ETI_GATE,GROUPS,MARKETS,MARKET_GROUP,addMonths};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PremiumModel=api;
})(typeof window!=='undefined'?window:this);
