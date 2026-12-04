// ═══════════════════════════════════════════════════════════════
// STRUCTBOARD — Calendrier des constatations d'un produit structuré
// Pour chaque produit : constatations passées (coupon touché ? remboursé ?),
// prochaine date et ce qui s'y joue, échéance.
//  • Dates : p.observations (brochure) ; à défaut ESTIMÉES depuis l'échéance
//    (échéance − k périodes) ou le strike (strike + k périodes).
//  • Passé : p.couponLog (relevés datés) ; sinon coupon garanti (taux, années
//    garanties) ; sinon « à vérifier ».
//  • Niveau du sous-jacent : p.underlyingLevel (% du niveau initial). JAMAIS
//    tracking.level, qui est la valeur du TITRE saisie depuis le relevé.
// ═══════════════════════════════════════════════════════════════
(function () {
    var DAY = 864e5;
    var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

    function _d(s) {
        if (!s) return null;
        var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
    }
    function _addMonths(dt, n) { return new Date(dt.getFullYear(), dt.getMonth() + n, dt.getDate()); }
    function _today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
    function _fmt(dt) { return dt ? dt.getDate() + ' ' + MOIS[dt.getMonth()] + ' ' + dt.getFullYear() : '?'; }
    function _eur(x) { return (typeof formatNumber === 'function' ? formatNumber(Math.round(x)) : Math.round(x)) + ' €'; }
    function _pct(x) { return (Math.round(x * 10) / 10).toString().replace('.', ',') + ' %'; }

    function _isRate(p) {
        var trig = parseFloat(p.coupon && p.coupon.trigger);
        return /rate|taux/i.test(p.underlyingType || '') || (!isNaN(trig) && trig > 0 && trig < 15);
    }
    // Pas de calendrier : 0 = in fine (une seule date, l'échéance)
    function _step(p) {
        var c = p.coupon || {}, e = p.earlyRedemption || {};
        var noCall = !(e.possible === true || e.possible === 'true');
        if (noCall && (c.paymentTiming === 'maturity' || /in_fine|fine|maturit/i.test(c.frequency || ''))) return 0;
        var t = ((p.name || '') + ' ' + (e.frequency || '') + ' ' + (c.frequency || '')).toLowerCase();
        if (/trimestr|quarter/.test(t)) return 3;
        if (/semestr/.test(t)) return 6;
        return 12;
    }
    function _annualRate(p) {
        if (typeof scoring !== 'undefined' && scoring.annualizedCoupon) return scoring.annualizedCoupon(p) || 0;
        return parseFloat(p.coupon && p.coupon.rate) || 0;
    }
    function _underlyingName(p) {
        var u = (p.underlyings || [])[0] || '';
        if ((p.underlyings || []).length > 1) return 'panier';
        return String(u).replace(/^Action\s+/i, '').replace(/\s*\(.*\)$/, '').replace(/\s+(S\.?p\.?A\.?|SA|SE|NV|AG)$/i, '').split(' ').slice(0, 2).join(' ') || 'sous-jacent';
    }

    // Liste brute des constatations (brochure ou estimation)
    function _schedule(p) {
        var step = _step(p);
        var strike = _d(p.strikeDate);
        var years = parseFloat(p.maturityYears) || 0;
        var mat = _d(p.maturityDate) || (strike && years ? _addMonths(strike, Math.round(years * 12)) : null);
        var rate = _isRate(p);
        var e = p.earlyRedemption || {};
        var hasCall = (e.possible === true || e.possible === 'true') && !rate;
        var ab = hasCall ? parseFloat(e.trigger) : NaN;
        var cb = parseFloat(p.coupon && p.coupon.trigger);

        if (Array.isArray(p.observations) && p.observations.length) {
            return { source: 'brochure', step: step, maturity: _d(p.observations[p.observations.length - 1].pay) || mat,
                list: p.observations.map(function (o) { return { date: _d(o.date), pay: _d(o.pay), cb: o.couponBarrier, ab: o.autocallBarrier }; }) };
        }
        if (!mat) return { source: 'absent', step: step, maturity: null, list: [] };
        if (step === 0) return { source: strike ? 'estime' : 'absent', step: 0, maturity: mat, list: [{ date: mat, pay: mat, cb: null, ab: null, final: true }] };
        if (!strike) return { source: 'absent', step: step, maturity: mat, list: [] };

        var n = Math.max(1, Math.round((mat - strike) / DAY / 30.44 / step));
        // Début de l'autocall (n° de constatation, 1-based)
        var start = 1;
        if (e.startSemester) start = parseInt(e.startSemester, 10) || 1;
        else if (e.startYear) start = Math.max(1, Math.round((parseInt(e.startYear, 10) || 1) * 12 / step));
        var list = [];
        for (var k = 1; k <= n; k++) {
            var dt = p.maturityDate ? _addMonths(mat, -(n - k) * step) : _addMonths(strike, k * step);
            list.push({ date: dt, pay: dt, cb: isNaN(cb) ? null : cb, ab: (hasCall && k >= start && k < n && !isNaN(ab)) ? ab : null });
        }
        return { source: 'estime', step: step, maturity: mat, list: list };
    }

    // Calendrier complet avec statuts
    function productCalendar(p) {
        var sch = _schedule(p);
        // Base des coupons et du remboursement = parts détenues × nominal (relevé), pas le montant versé
        // (l'écart = frais du contrat : BNP 30 000 € versés → 29,446 parts × 1 000 €)
        var amount = (p.units && p.nominal) ? p.units * p.nominal : (parseFloat(p.investedAmount) || 0);
        var rate = _isRate(p);
        var atCall = p.couponMode === 'at_call';
        var memory = !!(p.coupon && p.coupon.memory);
        var annual = _annualRate(p);
        var step = sch.step || 12;
        var perCoupon = amount * annual / 100 * step / 12;
        var strike = _d(p.strikeDate);
        var gYears = parseInt((p.coupon && p.coupon.guaranteedYears) || p.guaranteedYears || 0, 10) || 0;
        var gUntil = (gYears && strike) ? new Date(strike.getTime() + gYears * 365.25 * DAY + 15 * DAY) : null;
        var tarnTarget = rate ? parseFloat(p.autocallCumulTarget || (p.earlyRedemption && p.earlyRedemption.trigger)) : NaN;
        var log = Array.isArray(p.couponLog) ? p.couponLog : [];
        var lvl = p.underlyingLevel && p.underlyingLevel.pct != null ? p.underlyingLevel : null;
        var today = _today();

        var obs = [], paidCount = 0, paidEur = 0, unknown = 0, missedRun = 0, cumPct = 0, called = null, next = null;
        sch.list.forEach(function (o, i) {
            if (called) return;
            var x = { n: i + 1, date: o.date, pay: o.pay, cb: o.cb, ab: o.ab, past: o.date < today, status: 'future', eur: 0 };
            if (x.past) {
                var L = log.find(function (l) { var d = _d(l.date); return d && Math.abs(d - o.date) <= 3 * DAY; });
                if (L) { x.level = L.level; x.close = L.close; x.status = L.called ? 'called' : (L.paid ? 'paid' : 'missed'); }
                else if (rate && gUntil && o.date < gUntil) x.status = 'guaranteed';
                else { x.status = 'unknown'; unknown++; }
                if (x.status === 'paid' || x.status === 'guaranteed' || (x.status === 'called' && !atCall)) {
                    x.eur = atCall ? 0 : perCoupon * (memory ? 1 + missedRun : 1);
                    missedRun = 0;
                    if (!atCall) { paidCount++; paidEur += x.eur; cumPct += annual * step / 12; }
                } else if (x.status === 'missed') missedRun++;
                if (x.status === 'called') { called = x; if (atCall) x.eur = amount * annual / 100 * x.n * step / 12; }
                if (rate && !isNaN(tarnTarget) && cumPct >= tarnTarget - 1e-9 && !called) { x.status = 'called'; called = x; }
            } else if (!next) next = x;
            obs.push(x);
        });

        // Ce qui se joue à la prochaine constatation
        var stake = null;
        if (next && !called) {
            var name = _underlyingName(p);
            var cEur = atCall ? amount * annual / 100 * next.n * step / 12 : perCoupon * (memory ? 1 + missedRun : 1);
            var parts = [], verdict = 'neutral', callToday = null, couponToday = null;
            if (rate) {
                var inG = gUntil && next.date < gUntil;
                parts.push(inG ? 'coupon garanti ' + _eur(cEur) : 'coupon ' + _eur(cEur) + ' si TEC 10 ≤ ' + String(next.cb).replace('.', ',') + ' %');
                verdict = inG ? 'coupon' : 'unknown';
                if (!isNaN(tarnTarget) && annual > 0) {
                    var need = Math.ceil((tarnTarget - 1e-9) / annual), done = Math.round(cumPct / annual);
                    parts.push('remboursement automatique après ' + need + ' coupons versés (' + done + '/' + need + ')');
                }
            } else if (sch.step === 0) {
                parts.push('échéance : capital + gain selon la formule');
            } else {
                // Constat À CE JOUR : le sous-jacent est-il au-dessus ou en dessous de chaque seuil ?
                var lp = lvl ? (lvl.approx ? '≈' : '') + _pct(lvl.pct) : null;
                var yn = function (ok) { return ok ? '<strong style="color:var(--green)">au-dessus → OUI</strong>' : '<strong style="color:var(--red)">en dessous → NON</strong>'; };
                if (next.ab != null) {
                    callToday = lvl ? lvl.pct >= next.ab : null;
                    parts.push('Remboursement ' + (atCall ? _eur(amount) + ' + gain ' + _eur(cEur) : _eur(amount)) + ' si ' + name + ' ≥ ' + next.ab + ' %' + (lvl ? ' : aujourd’hui ' + lp + ', ' + yn(callToday) : ''));
                } else if (!atCall) {
                    var fc = sch.list.find(function (o, i) { return o.ab != null && i + 1 > next.n; });
                    if (fc) parts.push('Remboursement impossible à cette date (dès le ' + _fmt(fc.date) + ')');
                }
                if (!atCall && next.cb != null) {
                    couponToday = lvl ? lvl.pct >= next.cb : null;
                    parts.push('Coupon ' + _eur(cEur) + (memory && missedRun ? ' (dont mémoire)' : '') + ' si ' + name + ' ≥ ' + next.cb + ' %' + (lvl ? ' : aujourd’hui ' + lp + ', ' + yn(couponToday) : ''));
                }
                if (atCall && next.ab == null && next.cb != null) parts.push('gain ' + _eur(cEur) + ' si ' + name + ' ≥ ' + next.cb + ' %');
                if (!lvl) verdict = 'nolevel';
                else if (callToday) verdict = 'call';
                else if (couponToday) verdict = 'coupon';
                else verdict = couponToday === false ? 'threat' : 'nocall';
            }
            stake = { lines: parts, text: parts.join(' · '), verdict: verdict, eurCoupon: cEur, callToday: callToday, couponToday: couponToday, isCallDate: next.ab != null };
        }

        return {
            source: sch.source, step: sch.step, obs: obs, total: sch.list.length, next: next, stake: stake,
            maturity: sch.maturity, called: called, paidCount: paidCount, paidEur: paidEur, unknown: unknown,
            pastCount: obs.filter(function (o) { return o.past; }).length, atCall: atCall, rate: rate,
            level: lvl, name: _underlyingName(p), perCoupon: perCoupon, amount: amount
        };
    }

    // ── Cellule « Calendrier » du tableau du dashboard ──
    function productCalendarCell(p) {
        var c = productCalendar(p);
        var dim = 'color:var(--text-dim);font-size:9.5px';
        if (c.source === 'absent') {
            return '<div style="font-size:10.5px;color:var(--orange);font-weight:600">Date de départ à saisir</div>'
                + '<div style="' + dim + '">brochure nécessaire pour le calendrier' + (c.maturity ? ' · échéance ≈ ' + _fmt(c.maturity) : '') + '</div>';
        }
        var h = '';
        if (c.called) {
            h += '<div style="font-size:11px;font-weight:700;color:var(--green)">🏁 Remboursé le ' + _fmt(c.called.pay || c.called.date) + '</div>';
        } else if (c.next) {
            var days = Math.round((c.next.date - _today()) / DAY);
            var col = days <= 31 ? 'var(--red)' : days <= 90 ? 'var(--orange)' : 'var(--text-bright)';
            h += '<div style="font-size:11px"><strong style="color:' + col + '">' + _fmt(c.next.date) + '</strong> <span style="' + dim + '">· J-' + days + ' · constat. ' + c.next.n + '/' + c.total + (c.source === 'estime' ? ' · date estimée' : '') + '</span></div>';
            if (c.stake) c.stake.lines.forEach(function (l) { h += '<div style="font-size:10px;color:var(--text-muted);margin-top:1px">' + l + '</div>'; });
        }
        var past;
        if (c.atCall) past = 'Gain versé au remboursement (aucun coupon en cours de vie)';
        else if (c.step === 0) past = 'Paiement unique à l’échéance';
        else if (c.pastCount === 0) past = 'Aucun coupon encore (1re constatation à venir)';
        else past = 'Coupons touchés : <strong style="color:var(--green)">' + c.paidCount + '/' + c.pastCount + '</strong> · ' + _eur(c.paidEur) + (c.unknown ? ' · <span style="color:var(--orange)">' + c.unknown + ' à vérifier</span>' : '');
        h += '<div style="' + dim + ';margin-top:2px">' + past + ' — échéance ' + _fmt(c.maturity) + '</div>';
        if (c.obs.length > 1) h += '<div style="margin-top:2px"><span style="font-size:9.5px;color:var(--accent);cursor:pointer;text-decoration:underline" onclick="event.stopPropagation();_toggleCalendarDetail(\'' + p.id + '\')">▸ toutes les dates</span></div>';
        return h;
    }

    // ── Statut lisible (remplace « AUTOCALL » ambigu) ──
    function productCalendarStatus(p) {
        var c = productCalendar(p);
        var pill = function (bg, fg, txt, tip) { return '<span title="' + (tip || '') + '" style="background:' + bg + ';color:' + fg + ';padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px;white-space:nowrap">' + txt + '</span>'; };
        var lv = c.level ? c.name + ' à ' + _pct(c.level.pct) + (c.level.approx ? ' (approché)' : '') + ' du niveau de départ, au ' + (_d(c.level.date) ? _fmt(_d(c.level.date)) : '') : '';
        if (c.called) return pill('rgba(76,175,80,0.15)', '#2E7D32', '🏁 REMBOURSÉ le ' + _fmt(c.called.pay || c.called.date));
        // Constat À CE JOUR (pas une prévision) : au-dessus du seuil → OUI, en dessous → NON
        var line = function (label, ok, tip) {
            return '<div title="' + (tip || '').replace(/"/g, '') + '" style="font-size:10px;font-weight:700;white-space:nowrap;color:' + (ok ? '#2E7D32' : '#C62828') + '">' + label + ' : ' + (ok ? '✅ OUI' : '❌ NON') + '</div>';
        };
        var ab = parseFloat(p.earlyRedemption && p.earlyRedemption.trigger);
        if (!c.stake && c.source === 'absent' && c.level && !c.rate && !isNaN(ab))
            return line('Remboursé à ce jour', c.level.pct >= ab, lv + ' vs seuil ' + ab + ' %') + '<div style="font-size:9px;color:var(--text-dim)">date de constatation à saisir</div>';
        if (!c.stake && !c.rate && !c.level && c.step !== 0)
            return pill('rgba(148,163,184,0.12)', '#64748B', '❔ NIVEAU À SAISIR', 'Date de départ et niveau du sous-jacent inconnus (la valeur du titre du relevé ne dit rien du coupon ni du remboursement)');
        if (!c.stake) return null;
        if (c.stake.verdict === 'nolevel')
            return pill('rgba(148,163,184,0.12)', '#64748B', '❔ NIVEAU À SAISIR', 'Niveau du sous-jacent vs son niveau de départ inconnu (la valeur du titre du relevé ne suffit pas)');
        var h = '';
        if (c.stake.callToday != null) h += line('Remboursé à ce jour', c.stake.callToday, lv);
        else if (c.stake.isCallDate === false && !c.atCall) h += '<div style="font-size:9.5px;color:var(--text-dim);white-space:nowrap">Remboursement : pas à cette date</div>';
        if (c.stake.couponToday != null) h += line('Coupon à ce jour', c.stake.couponToday, lv);
        return h || null;
        return null;
    }

    // ── Détail : toutes les constatations ──
    function productCalendarDetail(p) {
        var c = productCalendar(p);
        var icon = { paid: '✅ coupon versé', guaranteed: '✅ coupon garanti', missed: '✗ pas de coupon (mémorisé)', unknown: '❔ à vérifier', called: '🏁 remboursé', future: '' };
        var td = 'padding:3px 8px;border-bottom:1px solid var(--border)';
        var h = '<div style="padding:8px 10px 10px 24px;background:var(--bg-elevated)">';
        h += '<div style="font-size:10px;color:var(--text-muted);margin-bottom:4px">' + (c.source === 'brochure' ? 'Dates de la brochure' : 'Dates ESTIMÉES (à confirmer sur la brochure)')
            + (c.level ? ' · ' + c.name + ' aujourd’hui : <strong>' + _pct(c.level.pct) + '</strong> du niveau de départ' + (c.level.approx ? ' (approché)' : '') + (c.level.detail ? ' — ' + c.level.detail : '') + ' · relevé du ' + (_d(c.level.date) ? _fmt(_d(c.level.date)) : '?') + ' (' + (c.level.source || '') + ')' : '') + _seuilsEur(p) + '</div>';
        h += '<table style="border-collapse:collapse;font-size:10.5px;min-width:520px"><thead><tr style="color:var(--text-dim);font-size:9.5px;text-align:left">'
            + '<th style="' + td + '">N°</th><th style="' + td + '">Constatation</th><th style="' + td + '">Paiement</th><th style="' + td + '">Seuil coupon</th><th style="' + td + '">Seuil remb.</th><th style="' + td + ';text-align:right">Cours</th><th style="' + td + '">Résultat</th><th style="' + td + ';text-align:right">Montant</th></tr></thead><tbody>';
        c.obs.forEach(function (o) {
            var isNext = c.next && o.n === c.next.n;
            var res = o.past ? icon[o.status] + (o.level != null ? ' <span style="color:var(--text-dim)">(' + _pct(o.level) + ')</span>' : '') : (isNext ? '<strong>◀ prochaine</strong>' : '');
            var cours = o.close != null ? String(o.close).replace('.', ',') + ' €' : (isNext && c.level ? '<span style="color:var(--text-dim)" title="' + (c.level.detail || '').replace(/"/g, '') + '">auj. ' + _pct(c.level.pct) + '</span>' : '');
            h += '<tr style="' + (o.past ? 'color:var(--text-muted)' : '') + (isNext ? ';background:rgba(42,120,214,0.08)' : '') + '">'
                + '<td style="' + td + '">' + o.n + '</td><td style="' + td + '">' + _fmt(o.date) + '</td><td style="' + td + '">' + _fmt(o.pay) + '</td>'
                + '<td style="' + td + '">' + (o.cb != null ? (c.rate ? 'TEC ≤ ' + String(o.cb).replace('.', ',') + ' %' : '≥ ' + o.cb + ' %') : '—') + '</td>'
                + '<td style="' + td + '">' + (o.ab != null ? '≥ ' + o.ab + ' %' : '—') + '</td>'
                + '<td style="' + td + ';text-align:right;font-family:var(--mono)">' + cours + '</td>'
                + '<td style="' + td + '">' + res + '</td><td style="' + td + ';text-align:right;font-family:var(--mono)">' + (o.eur ? _eur(o.eur) : '') + '</td></tr>';
        });
        h += '</tbody></table></div>';
        return h;
    }

    // Seuils traduits en euros (sous-jacent unique) : « coupon si cours ≥ 67,14 € · remboursement si ≥ 87,20 € »
    function _seuilsEur(p) {
        var sp = p.strikePrices || {}, k = Object.keys(sp);
        if (k.length !== 1) return '';
        var s0 = parseFloat(sp[k[0]]), o = (p.observations || []).find(function (x) { return x.autocallBarrier != null; }) || {};
        var cb = o.couponBarrier != null ? o.couponBarrier : parseFloat(p.coupon && p.coupon.trigger), ab = o.autocallBarrier;
        var f = function (pct) { return (Math.round(s0 * pct) / 100).toFixed(2).replace('.', ',') + ' €'; };
        return '<br>Départ ' + s0.toFixed(2).replace('.', ',') + ' € → coupon si cours ≥ <strong>' + f(cb) + '</strong>' + (ab != null ? ' · remboursement si cours ≥ <strong>' + f(ab) + '</strong>' : '');
    }

    // ── Sorties anticipées à prévoir : sous-jacent AU-DESSUS du seuil de remboursement à ce jour ──
    // (constat du jour, rien n'est acquis avant la date de constatation)
    function productExits(portfolio, horizonDays) {
        var out = [];
        (portfolio || []).forEach(function (p) {
            var c = productCalendar(p);
            if (!c.next || c.called || !c.stake || !c.stake.callToday) return;
            var days = Math.round((c.next.date - _today()) / DAY);
            if (horizonDays && days > horizonDays) return;
            out.push({ id: p.id, product: p, name: (p.name || '').replace(/^SL\s*-\s*/, ''), date: c.next.date, pay: c.next.pay || c.next.date, days: days,
                total: c.amount + (c.stake.eurCoupon || 0), sj: c.name, level: c.level, threshold: c.next.ab });
        });
        return out.sort(function (a, b) { return a.date - b.date; });
    }
    function productExitsBanner(portfolio, horizonDays) {
        var ex = productExits(portfolio, horizonDays || 400);
        if (!ex.length) return '';
        var tot = ex.reduce(function (s, e) { return s + e.total; }, 0);
        var h = '<div data-exits-banner style="margin:12px 0;border:1px solid #F59E0B;border-left:5px solid #F59E0B;background:rgba(245,158,11,0.08);border-radius:8px;padding:10px 14px">';
        h += '<div style="font-weight:800;font-size:13px;color:#B45309">⚠ Sorties anticipées à prévoir : ' + ex.length + ' produit' + (ex.length > 1 ? 's' : '') + ', ≈ ' + _eur(tot) + ' à replacer</div>';
        h += '<div style="font-size:10.5px;color:var(--text-muted);margin:2px 0 6px">Sous-jacent au-dessus du seuil de remboursement <strong>à ce jour</strong> : si c’est encore le cas le jour de la constatation, le produit s’arrête et l’argent revient dans le contrat.</div>';
        ex.forEach(function (e) {
            h += '<div style="display:flex;gap:10px;align-items:baseline;font-size:12px;padding:3px 0;border-top:1px dashed rgba(245,158,11,0.35)">'
                + '<strong style="min-width:118px;color:' + (e.days <= 31 ? '#C2410C' : '#B45309') + '">' + _fmt(e.date) + ' <span style="font-weight:500;font-size:10px">(J-' + e.days + ')</span></strong>'
                + '<span style="flex:1">' + e.name + ' — ' + e.sj + ' à ' + (e.level && e.level.approx ? '≈' : '') + _pct(e.level.pct) + ' ≥ ' + e.threshold + ' %</span>'
                + '<strong style="font-family:var(--mono)">≈ ' + _eur(e.total) + '</strong>'
                + '<span style="font-size:10px;color:var(--text-dim);min-width:110px;text-align:right">versé vers le ' + _fmt(e.pay) + '</span></div>';
        });
        h += '</div>';
        return h;
    }
    window.productExits = productExits;
    window.productExitsBanner = productExitsBanner;

    window._toggleCalendarDetail = function (id) {
        var row = document.getElementById('cal-detail-' + id);
        if (!row) return;
        if (row.style.display === 'none') {
            var p = (app.state.portfolio || []).find(function (x) { return x.id === id; });
            if (p && !row.dataset.filled) { row.firstElementChild.innerHTML = productCalendarDetail(p); row.dataset.filled = '1'; }
            row.style.display = '';
        } else row.style.display = 'none';
    };

    window.productCalendar = productCalendar;
    window.productCalendarCell = productCalendarCell;
    window.productCalendarStatus = productCalendarStatus;
    window.productCalendarDetail = productCalendarDetail;
})();
