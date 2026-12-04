#!/usr/bin/env python3
"""
Niveau des sous-jacents des structurés actions + constat des constatations passées.

Pour chaque produit de data/portfolio.json qui a `underlyingSymbols` (nom du
sous-jacent -> symbole Yahoo, place principale) et `strikePrices` (nom -> cours de
départ, MÊME devise que le symbole) :
  - underlyingLevel = cours du jour / cours de départ, en % (panier : moyenne
    équipondérée ; `basketMode: "worst"` : le plus bas)
  - pour chaque date de `observations` (dates de la brochure) déjà passée et absente
    de `couponLog` : clôture de ce jour-là -> coupon versé ? remboursé ?

Le niveau du TITRE (tracking.level, saisi depuis le relevé) n'est jamais touché.
Source : Yahoo Finance (clôtures), repli Twelve Data (`twelveData` : symbole + mic_code).
Tourne dans le workflow sync-market-data (07 h et 17 h UTC).
"""

import json, os, time
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen, Request

PORTFOLIO = 'data/portfolio.json'
TD_KEY = os.environ.get('TWELVE_DATA_API_KEY', '')
UA = {'User-Agent': 'Mozilla/5.0 (StructBoard)'}


def _get(url):
    with urlopen(Request(url, headers=UA), timeout=20) as r:
        return json.loads(r.read().decode())


def closes_yahoo(symbol, start):
    """{ 'YYYY-MM-DD': close } depuis `start` (datetime) jusqu'à aujourd'hui."""
    p1 = int((start - timedelta(days=7)).replace(tzinfo=timezone.utc).timestamp())
    p2 = int(datetime.now(timezone.utc).timestamp()) + 86400
    d = _get(f'https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1={p1}&period2={p2}&interval=1d')
    res = d['chart']['result'][0]
    out = {}
    for t, c in zip(res.get('timestamp') or [], res['indicators']['quote'][0]['close']):
        if c is not None:
            out[datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d')] = round(float(c), 4)
    return out


def closes_twelve(td, start):
    if not TD_KEY or not td:
        return {}
    sym, mic = td.split(':') if ':' in td else (td, '')
    url = (f'https://api.twelvedata.com/time_series?symbol={sym}&interval=1day&outputsize=5000'
           f'&start_date={(start - timedelta(days=7)).strftime("%Y-%m-%d")}&apikey={TD_KEY}')
    if mic:
        url += f'&mic_code={mic}'
    d = _get(url)
    return {v['datetime'][:10]: round(float(v['close']), 4) for v in d.get('values', [])}


def close_on(series, date_str):
    """Clôture du jour `date_str` ; à défaut le dernier jour de bourse précédent (≤ 4 j)."""
    dt = datetime.strptime(date_str, '%Y-%m-%d')
    for back in range(0, 5):
        k = (dt - timedelta(days=back)).strftime('%Y-%m-%d')
        if k in series:
            return k, series[k]
    return None, None


def level(perfs, mode):
    return min(perfs) if mode == 'worst' else sum(perfs) / len(perfs)


def main():
    with open(PORTFOLIO) as f:
        portfolio = json.load(f)
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    changed = 0

    for p in portfolio:
        syms, strikes = p.get('underlyingSymbols') or {}, p.get('strikePrices') or {}
        names = [n for n in syms if strikes.get(n)]
        if not names:
            continue
        start = datetime.strptime((p.get('strikeDate') or today)[:10], '%Y-%m-%d')
        series = {}
        for n in names:
            s = {}
            try:
                s = closes_yahoo(syms[n], start)
            except Exception as e:
                print(f'  ⚠ Yahoo {syms[n]} : {e}')
            if not s:
                try:
                    s = closes_twelve((p.get('twelveData') or {}).get(n), start)
                except Exception as e:
                    print(f'  ⚠ Twelve Data {n} : {e}')
            if not s:
                print(f'  ❌ {p["name"][:40]} : aucun cours pour {n} — produit ignoré')
                series = None
                break
            series[n] = s
            time.sleep(0.5)
        if not series:
            continue
        mode = p.get('basketMode', 'equal')

        # 1) Niveau du jour (dernière clôture commune)
        last = min(max(s) for s in series.values())
        perfs, parts = [], []
        for n in names:
            _, c = close_on(series[n], last)
            perfs.append(c / strikes[n] * 100)
            short = n.replace('Action ', '').split(' ')[0]
            parts.append(f'{short} {c:.2f} / {strikes[n]:.2f}'.replace('.', ','))
        new_lvl = {'pct': round(level(perfs, mode), 1), 'date': last,
                   'detail': ' · '.join(parts) + (' (panier ' + ('pire' if mode == 'worst' else 'équipondéré') + ')' if len(names) > 1 else ''),
                   'source': 'Yahoo Finance (auto)'}
        old = p.get('underlyingLevel') or {}
        if old.get('pct') != new_lvl['pct'] or old.get('date') != new_lvl['date']:
            p['underlyingLevel'] = new_lvl
            changed += 1
            print(f'  ✓ {p["name"][:40]} : {new_lvl["pct"]} % au {last}')

        # 2) Constatations passées non encore constatées (dates de la brochure uniquement)
        log = p.setdefault('couponLog', [])
        done = {e.get('date') for e in log}
        for i, o in enumerate(p.get('observations') or []):
            d = o.get('date')
            if not d or d > last or d in done:
                continue
            obs_perfs, ok = [], True
            for n in names:
                k, c = close_on(series[n], d)
                if c is None:
                    ok = False
                    break
                obs_perfs.append(c / strikes[n] * 100)
            if not ok:
                continue
            lv = round(level(obs_perfs, mode), 1)
            cb, ab = o.get('couponBarrier'), o.get('autocallBarrier')
            entry = {'date': d, 'level': lv, 'paid': cb is not None and lv >= cb, 'source': 'auto (clôture Yahoo Finance)'}
            if len(names) == 1:
                entry['close'] = close_on(series[names[0]], d)[1]
            if ab is not None and lv >= ab:
                entry['called'] = True
            log.append(entry)
            log.sort(key=lambda e: e['date'])
            changed += 1
            print(f'  ✓ {p["name"][:40]} : constatation {i + 1} du {d} → {lv} % '
                  f'{"REMBOURSÉ" if entry.get("called") else ("coupon versé" if entry["paid"] else "pas de coupon")}')
            if entry.get('called'):
                break

    if changed:
        with open(PORTFOLIO, 'w') as f:
            json.dump(portfolio, f, indent=2, ensure_ascii=False)
            f.write('\n')
    print(f'Sous-jacents : {changed} mise(s) à jour')


if __name__ == '__main__':
    main()
