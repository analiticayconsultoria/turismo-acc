"""Recalcula, por separado y en Python, cada cifra del tablero «Turismo premium» (site/premium.html).

La página toma todo de site/premium-model.js. Esta prueba no usa ese archivo para calcular:
lee las bases (site/data/*.json), rehace cada indicador para Córdoba, el país y las seis regiones,
y compara con lo que devuelve el modelo. Cualquier diferencia hace fallar la verificación.
"""
import json
import math
import shutil
import subprocess
import unittest
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'site' / 'data'
SCOPES = ['Córdoba', 'Argentina', 'CABA', 'Buenos Aires', 'Litoral', 'Norte', 'Cuyo', 'Patagonia']
REGIONS = [s for s in SCOPES if s != 'Argentina']
ALIAS = {'Ciudad Autónoma de Buenos Aires': 'Ciudad de Buenos Aires',
         'Tierra del Fuego, Antártida e Islas del Atlántico Sur': 'Tierra del Fuego'}
GATES = {'Córdoba': 'Aep. Córdoba', 'Cuyo': 'Aep. Mendoza', 'CABA': 'Ezeiza y Aeroparque', 'Buenos Aires': 'Ezeiza y Aeroparque'}


def shift(p, n):
    y, m = int(p[:4]), int(p[5:7]) - 1 + n
    y += m // 12
    return f'{y}-{m % 12 + 1:02d}'


def expected(D, P):
    out = {s: {} for s in SCOPES}
    region = {p['name']: p['region'] for p in P['provinces']}
    col = {c: i for i, c in enumerate(P['columns'])}

    # Padrón de alojamiento
    for s in SCOPES:
        est45 = pl45 = pl_tot = pl_hot = 0
        groups = defaultdict(float)
        for r in P['rows']:
            loc = P['localities'][r[col['locality']]]
            if s != 'Argentina' and P['provinces'][loc[0]]['region'] != s:
                continue
            cls = P['classes'][r[col['class']]]
            pl, est = r[col['plazas']] or 0, r[col['establecimientos']] or 0
            pl_tot += pl
            if cls['type'] == 0:
                pl_hot += pl
                groups[cls['name']] += pl
            if cls['name'] in ('Hotel 4 estrellas', 'Hotel 5 estrellas'):
                est45 += est
                pl45 += pl
        o = out[s]
        o.update(est45=est45, pl45=pl45, plTot=pl_tot, plHot=pl_hot, share45=pl45 / pl_tot * 100, size45=pl45 / est45)
        o['group_45'] = (groups['Hotel 4 estrellas'], groups['Hotel 5 estrellas'])
        o['group_sum'] = sum(groups.values())

    # Vuelos que llegan: 12 meses que terminan tres meses antes del último publicado
    A = D['air']
    to = shift(A['periods'][-1], -3)
    fr = shift(to, -11)
    ap_region = {c: region.get(ALIAS.get(a['province'], a['province'])) for c, a in A['airports'].items() if a['domestic']}
    rc = {c: i for i, c in enumerate(A['route_columns'])}
    seats = defaultdict(float)
    flights = defaultdict(float)
    for r in A['route_rows']:
        if not fr <= r[rc['period']] <= to:
            continue
        dest = ap_region.get(r[rc['destination']])
        if not dest:
            continue
        intl = r[rc['kind_index']] == 1
        if intl:
            targets = ['Argentina', dest]
        else:
            targets = [] if ap_region.get(r[rc['origin']]) == dest else [dest]
        for s in targets:
            k = 'int' if intl else 'dom'
            seats[(s, k)] += r[rc['asientos']] or 0
            flights[(s, k, r[rc['origin']])] += r[rc['vuelos']] or 0
    for s in SCOPES:
        out[s]['seatsInt'] = seats[(s, 'int')]
        out[s]['seatsDom'] = None if s == 'Argentina' else seats[(s, 'dom')]
        out[s]['destInt'] = sum(1 for (a, k, _), v in flights.items() if a == s and k == 'int' and v >= 52)
        out[s]['destDom'] = None if s == 'Argentina' else sum(1 for (a, k, _), v in flights.items() if a == s and k == 'dom' and v >= 52)
    # Control cruzado: las rutas suman lo mismo que el total mensual publicado.
    monthly_ar = sum(r['asientos'] or 0 for r in A['monthly'] if r['scope'] == 'Argentina' and r['direction'] == 'llegadas'
                     and r['kind'] == 'Internacional' and fr <= r['period'] <= to)
    air_meta = (fr, to, monthly_ar)

    # Ocupación hotelera
    E = D['eoh']
    occ = defaultdict(dict)
    for r in E['occupancy']:
        if r['metric'] == 'plazas' and isinstance(r['value'], (int, float)):
            occ[(r['scope'], r['category'])][r['period']] = r['value']
    last = min(max(occ[(s, '4 y 5 estrellas')]) for s in SCOPES)
    w12 = [shift(last, -i) for i in range(11, -1, -1)]
    year = int(last[:4]) - (0 if last[5:] == '12' else 1)
    for s in SCOPES:
        a, t = occ[(s, '4 y 5 estrellas')], occ[(s, 'Total')]
        o = out[s]
        o['occ45'] = sum(a[p] for p in w12) / 12
        o['occTot'] = sum(t[p] for p in w12) / 12
        o['occGap'] = o['occ45'] - o['occTot']
        ys = [a[f'{year}-{m:02d}'] for m in range(1, 13)]
        o['season'] = max(ys) / min(ys)
        rows = [r for r in E['scopes'][s] if w12[0] <= r['period'] <= w12[-1]]
        assert len(rows) == 12
        o['viajeros'] = sum(r['viajeros'] for r in rows)
        o['pctNoRes'] = sum(r['viajeros_no_residentes'] for r in rows) / o['viajeros'] * 100
        o['stayHotel'] = sum(r['pernoctes'] for r in rows) / o['viajeros']

    # Viajes de los argentinos
    I = D['internal']['scopes']
    q_last = min(rows[-1]['period'] for rows in I.values())
    qs = {shift(q_last, -3 * i) for i in range(4)}
    for s in SCOPES:
        names = ['PBA - Partidos del GBA', 'PBA - Resto'] if s == 'Buenos Aires' else [s]
        rows = [r for n in names for r in I[n] if r['period'] in qs]
        tur = sum(r['turistas'] for r in rows)
        out[s].update(turInt=tur, stayInt=sum(r['pernoctes'] for r in rows) / tur,
                      spendInt=sum(r['gasto_total_ars_const'] for r in rows) / tur)

    # Turismo internacional: últimos cuatro trimestres del aeropuerto de Córdoba
    X = D['international']
    e_last = max(r['period'] for r in X['series'] if r['flow'] == 'receptivo' and r['gateway'] == 'Aep. Córdoba')
    eqs = {shift(e_last, -3 * i) for i in range(4)}
    markets = {}
    for s in SCOPES:
        g = GATES.get(s)
        if not g:
            out[s].update(turExt=None, stayExt=None, dailyExt=None)
            continue
        se = [r for r in X['series'] if r['flow'] == 'receptivo' and r['gateway'] == g and r['period'] in eqs]
        sp = [r for r in X['spending'] if r['flow'] == 'receptivo' and r['gateway'] == g and r['period'] in eqs]
        tur, pn = sum(r['turistas'] for r in se), sum(r['pernoctes'] for r in se)
        out[s].update(turExt=tur, stayExt=pn / tur, dailyExt=sum(r['gasto_total_usd'] for r in sp) / pn)
        markets[g] = sum(r['turistas'] for r in X['markets'] if r['flow'] == 'receptivo' and r['gateway'] == g and r['period'] in eqs)
    return out, air_meta, (fr, to, w12[0], w12[-1], year, sorted(qs), sorted(eqs)), markets


@unittest.skipUnless(shutil.which('node'), 'hace falta node para leer el modelo de la página')
class PremiumTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.D = json.loads((DATA / 'dashboard.json').read_text(encoding='utf-8'))
        cls.P = json.loads((DATA / 'puna.json').read_text(encoding='utf-8'))
        js = ("const fs=require('fs');const M=require(process.argv[1]+'/site/premium-model.js');"
              "const D=JSON.parse(fs.readFileSync(process.argv[1]+'/site/data/dashboard.json','utf8'));"
              "const P=JSON.parse(fs.readFileSync(process.argv[1]+'/site/data/puna.json','utf8'));"
              "process.stdout.write(JSON.stringify(M.compute(D,P)));")
        res = subprocess.run(['node', '-e', js, str(ROOT)], capture_output=True, text=True, check=True)
        cls.M = json.loads(res.stdout)
        cls.E, cls.air, cls.periods, cls.markets = expected(cls.D, cls.P)

    def close(self, a, b, what):
        if b is None:
            self.assertIsNone(a, what)
        else:
            self.assertIsNotNone(a, what)
            self.assertTrue(math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9), f'{what}: página {a} · recalculado {b}')

    def test_indicadores_de_la_tabla_y_las_fichas(self):
        keys = [i['key'] for i in self.M['indicators']] + ['occTot', 'stayInt', 'turExt', 'stayExt', 'viajeros', 'seatsDom', 'plTot', 'plHot']
        for s in SCOPES:
            for k in keys:
                self.close(self.M['by'][s][k], self.E[s][k], f'{s} · {k}')

    def test_periodos(self):
        m = self.M['meta']
        fr, to, efr, eto, year, qs, eqs = self.periods
        self.assertEqual((m['air']['from'], m['air']['to']), (fr, to))
        self.assertEqual((m['eoh']['from'], m['eoh']['to'], m['eoh']['seasonYear']), (efr, eto, year))
        self.assertEqual(m['evyth']['quarters'], qs)
        self.assertEqual(m['eti']['quarters'], eqs)

    def test_controles_cruzados(self):
        # Las rutas suman lo mismo que el total mensual de asientos internacionales del país.
        self.close(self.M['by']['Argentina']['seatsInt'], self.air[2], 'asientos internacionales del país')
        # Los grupos de categorías suman todas las plazas de hotel y 4 + 5 estrellas da el total premium.
        for s in SCOPES:
            g = {x['name']: x['pl'] for x in self.M['by'][s]['groups']}
            self.close(sum(g.values()), self.E[s]['group_sum'], f'{s} · suma de grupos')
            self.close(g['4 estrellas'] + g['5 estrellas'], self.E[s]['pl45'], f'{s} · 4 y 5 estrellas')
        # Las regiones suman el país en el padrón.
        for k in ('pl45', 'est45', 'plTot'):
            self.close(sum(self.M['by'][r][k] for r in REGIONS), self.M['by']['Argentina'][k], f'regiones = país · {k}')
        # Localidades de Córdoba suman la provincia.
        self.close(sum(x['pl'] for x in self.M['cbaLocalities']), self.M['by']['Córdoba']['pl45'], 'localidades de Córdoba')
        # Rutas regulares de Córdoba: tantas como el contador y al menos 52 vuelos cada una.
        self.assertEqual(len(self.M['cbaRoutesInt']), self.M['by']['Córdoba']['destInt'])
        self.assertEqual(len(self.M['cbaRoutesDom']), self.M['by']['Córdoba']['destDom'])
        self.assertTrue(all(r['vuelos'] >= 52 for r in self.M['cbaRoutesInt'] + self.M['cbaRoutesDom']))
        # Mercados de cada aeropuerto: suman los turistas del aeropuerto y los porcentajes suman 100.
        for g, rows in self.M['markets'].items():
            self.close(sum(r['turistas'] for r in rows), self.markets[g], f'mercados {g}')
            self.close(sum(r['share'] for r in rows), 100, f'porcentajes {g}')
        self.close(sum(r['turistas'] for r in self.M['markets']['Aep. Córdoba']), self.M['by']['Córdoba']['turExt'], 'mercados = turistas Córdoba')


if __name__ == '__main__':
    unittest.main()
