// Turismo premium: cada cifra de premium.html se recalcula aquí por otro camino y se compara con premium-model.js.
// Uso: node tests/test_premium.cjs
const path=require('node:path'),assert=require('node:assert/strict');
const SITE=path.join(__dirname,'..','site');
const D=require(path.join(SITE,'data/dashboard.json')),P=require(path.join(SITE,'data/puna.json')),H=require(path.join(SITE,'data/hotel.json'));
const M=require(path.join(SITE,'premium-model.js')).compute(D,P,H);
let failures=0;
const ok=(name,fn)=>{try{fn();console.log('PASS',name);}catch(e){failures++;console.log('FAIL',name,'\n  ',e.message);}};
const near=(a,b,msg,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,`${msg}: ${a} ≠ ${b}`);

// ---------- Recalculo independiente, recorriendo las filas crudas
const col=P.columns.reduce((o,c,i)=>(o[c]=i,o),{});
const isPrem=r=>/^Hotel [45] estrellas$/.test(P.classes[r[col.class]].name);
const provOf=r=>P.provinces[P.localities[r[col.locality]][0]].name;
const sum=(rows,f)=>rows.reduce((a,r)=>a+(r[col[f]]||0),0);
const prem=P.rows.filter(isPrem),premCba=prem.filter(r=>provOf(r)==='Córdoba'),allCba=P.rows.filter(r=>provOf(r)==='Córdoba');
const occRows=D.eoh.occupancy.filter(r=>r.metric==='plazas'&&typeof r.value==='number');
const occ=(scope,cat,y,months)=>{const v=months.map(m=>occRows.find(r=>r.scope===scope&&r.category===cat&&r.period===`${y}-${String(m).padStart(2,'0')}`)?.value);return v.every(x=>typeof x==='number')?v.reduce((a,b)=>a+b,0)/v.length:null;};
const m12=[1,2,3,4,5,6,7,8,9,10,11,12];

ok('oferta 4 y 5 estrellas (PUNA)',()=>{
  assert.equal(M.supply.cba.est,sum(premCba,'establecimientos'));
  assert.equal(M.supply.cba.pl,sum(premCba,'plazas'));
  assert.equal(M.supply.cba.hab,sum(premCba,'habitaciones'));
  assert.equal(M.supply.ar.pl,sum(prem,'plazas'));
  near(M.supply.cbaShare,sum(premCba,'plazas')/sum(allCba,'plazas')*100,'participación Córdoba');
  near(M.supply.arShare,sum(prem,'plazas')/sum(P.rows,'plazas')*100,'participación país');
  const byProv={};for(const r of prem)byProv[provOf(r)]=(byProv[provOf(r)]||0)+r[col.establecimientos];
  const rank=Object.entries(byProv).sort((a,b)=>b[1]-a[1]).map(e=>e[0]);
  assert.equal(M.supply.rankEst,rank.indexOf('Córdoba')+1);
  assert.equal(M.supply.locs.reduce((a,l)=>a+l.pl,0),M.supply.cba.pl,'las localidades suman el total provincial');
});

ok('ocupación por categoría (EOH)',()=>{
  const {fullYear:y,partialYear:yp,partialMonths:n}=M.occ;const mn=m12.slice(0,n);
  const cats={c12:'1 y 2 estrellas',c3:'3 estrellas/boutiques/aparts',c45:'4 y 5 estrellas',para:'Para Hoteles'};
  for(const [k,c] of Object.entries(cats)){
    near(M.occ.full[k],occ('Córdoba',c,y,m12),'año completo '+k);
    near(M.occ.ytd[k],occ('Córdoba',c,yp,mn),'año en curso '+k);
    near(M.occ.ytdPrev[k],occ('Córdoba',c,yp-1,mn),'mismo período anterior '+k);
  }
  near(M.occ.fullAr,occ('Argentina','4 y 5 estrellas',y,m12),'país año completo');
  near(M.occ.ytdAr,occ('Argentina','4 y 5 estrellas',yp,mn),'país año en curso');
  for(const t of M.occ.trend)if(t.cba!==null)near(t.cba,occ('Córdoba','4 y 5 estrellas',t.year,t.partial?mn:m12),'tendencia '+t.year);
  const xs=m12.map(m=>occ('Córdoba','4 y 5 estrellas',y,[m]));near(M.occ.season.c45.ratio,Math.max(...xs)/Math.min(...xs),'pico/valle 4 y 5');
});

ok('ciudad de Córdoba (observatorio municipal)',()=>{
  const reps=H.observatory.reports;
  for(const q of M.capital.quarters){const r=reps.find(x=>x.year===q.year&&x.quarter===q.quarter);
    assert.equal(q.s4,r.categories.find(c=>c.label==='4 estrellas').occupancy_percent);
    assert.equal(q.s5,r.categories.find(c=>c.label==='5 estrellas').occupancy_percent);
    assert.equal(q.total,r.occupancy_percent);}
});

ok('exterior (ETI y ANAC)',()=>{
  const y=M.intl.year,I=D.international;
  const q=(arr,g,f,yy,extra=()=>true)=>arr.filter(r=>r.flow==='receptivo'&&r.gateway===g&&r.period.slice(0,4)===String(yy)&&extra(r)).reduce((a,r)=>a+r[f],0);
  assert.equal(M.intl.eti,q(I.series,'Aep. Córdoba','turistas',y));
  near(M.intl.dailyCba,q(I.spending,'Aep. Córdoba','gasto_total_usd',y)/q(I.series,'Aep. Córdoba','pernoctes',y),'gasto diario Córdoba');
  near(M.intl.dailyMza,q(I.spending,'Aep. Mendoza','gasto_total_usd',y)/q(I.series,'Aep. Mendoza','pernoctes',y),'gasto diario Mendoza');
  near(M.intl.vfrShare,q(I.motives,'Aep. Córdoba','turistas',y,r=>r.motive==='Visita flia/amigos')/M.intl.eti*100,'visita familia');
  const air=yy=>D.air.monthly.filter(r=>r.scope==='SACO'&&r.direction==='llegadas'&&r.kind==='Internacional'&&r.period.startsWith(yy+'-')).reduce((a,r)=>a+r.pasajeros,0);
  assert.equal(M.intl.air,air(y));near(M.intl.airChg,(air(y)/air(y-1)-1)*100,'variación vuelos');
});

// Cifras publicadas en la versión del 12/12/2026, verificadas a mano contra las fuentes.
// Si los datos se actualizan, esta prueba avisa para volver a revisar los textos de la página.
ok('cifras verificadas (datos del 3/11/2026)',()=>{
  if(D.generated_at!=='2026-11-03T15:44:14+00:00'){console.log('      datos nuevos: revisar los textos de premium.html');return;}
  const r1=x=>Math.round(x*10)/10;
  assert.deepEqual([M.supply.cba.est,M.supply.cba.pl,M.supply.rankEst,M.supply.rankPl],[29,4221,3,5]);
  assert.deepEqual([r1(M.supply.cbaShare),r1(M.supply.arShare)],[4.6,11.6]);
  assert.deepEqual(M.supply.locs.slice(0,2).map(l=>[l.name,l.est,l.pl]),[['Córdoba capital',9,1920],['Villa Carlos Paz',7,1102]]);
  assert.deepEqual([M.occ.fullYear,r1(M.occ.full.c45),r1(M.occ.fullAr)],[2024,36.1,39.8]);
  assert.deepEqual([M.occ.partialYear,M.occ.partialMonths,r1(M.occ.ytd.c45),r1(M.occ.ytdPrev.c45),r1(M.occ.ytdAr)],[2025,11,38.8,36,39.7]);
  assert.equal(r1(M.occ.season.c45.ratio),1.4);assert.equal(M.occ.season.c12.ratio,4.5);
  assert.deepEqual([M.intl.year,M.intl.eti,Math.round(M.intl.dailyCba),Math.round(M.intl.dailyMza),Math.round(M.intl.airChg)],[2025,72180,53,129,55]);
  const last=M.capital.quarters.at(-1);assert.deepEqual([last.year,last.quarter,last.s4,last.s5],[2026,2,60.5,38.2]);
});

if(failures){console.log(failures+' prueba(s) fallaron');process.exit(1);}else console.log('Turismo premium: todas las pruebas pasaron');
