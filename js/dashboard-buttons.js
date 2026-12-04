// ═══════════════════════════════════════════════════════════════
// STRUCTBOARD — Dashboard Buttons + Portfolio Summary Table v5.1
// Restored "Liquidités disponibles" section (ByCam / Caméléons)
// ═══════════════════════════════════════════════════════════════

// ═══ QUICK VARIATION EDITOR ══════════════════════════════
window._quickEditVariation = function(productId) {
    var p = (app.state.portfolio || []).find(function(x) { return x.id === productId; });
    if (!p) return;
    var current = (p.tracking && p.tracking.level != null) ? (p.tracking.level - 100) : '';
    var currentStr = current !== '' ? (current >= 0 ? '+' + current : '' + current) : '';
    var input = prompt('Variation de ' + (p.name || 'Produit').substring(0, 30) + ' (%) :\nExemple: -6.7 ou +2.2', currentStr);
    if (input === null) return;
    var val = parseFloat(input);
    if (isNaN(val) || val < -99 || val > 200) { showToast('Variation invalide', 'error'); return; }
    var level = 100 + val;
    if (!p.tracking) p.tracking = { history: [] };
    if (!p.tracking.history) p.tracking.history = [];
    p.tracking.level = level;
    p.tracking.date = new Date().toISOString().split('T')[0];
    var subDate = p.subscriptionDate ? new Date(p.subscriptionDate) : new Date(p.addedDate || Date.now());
    var yearNum = Math.max(1, Math.ceil((Date.now() - subDate.getTime()) / (365.25 * 86400000)));
    var idx = p.tracking.history.findIndex(function(h) { return h.year === yearNum; });
    var entry = { date: p.tracking.date, level: level, year: yearNum };
    if (idx >= 0) p.tracking.history[idx] = entry;
    else { p.tracking.history.push(entry); p.tracking.history.sort(function(a, b) { return a.year - b.year; }); }
    github.writeFile(CONFIG.DATA_PATH + '/portfolio.json', app.state.portfolio, '[StructBoard] Tracking: ' + (p.name || '').substring(0, 25) + ' ' + (val >= 0 ? '+' : '') + val + '%').then(function() {
        showToast((p.name || 'Produit').substring(0, 20) + ': ' + (val >= 0 ? '+' : '') + val + '%', 'success');
        app.render();
    }).catch(function(e) { showToast('Erreur: ' + e.message, 'error'); });
};

// ═══ ENVELOPE BADGES ═════════════════════════════════════
function _envelopeBadge(envelope) {
    if (!envelope) return '<span style="color:var(--text-dim);font-size:10px">\u2014</span>';
    var info = typeof getEnvelopeInfo === 'function' ? getEnvelopeInfo(envelope) : null;
    if (!info || !info.id) return '<span style="color:var(--text-dim);font-size:10px">\u2014</span>';
    return '<span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600;background:' + info.color + '22;color:' + info.color + ';border:1px solid ' + info.color + '33">' + info.icon + ' ' + info.label + '</span>';
}
function _envelopeBadgeSmall(envelope) {
    if (!envelope) return '';
    var info = typeof getEnvelopeInfo === 'function' ? getEnvelopeInfo(envelope) : null;
    if (!info || !info.id) return '';
    return '<span style="display:inline-block;padding:1px 6px;border-radius:8px;font-size:9px;font-weight:600;background:' + info.color + '18;color:' + info.color + ';border:1px solid ' + info.color + '25;margin-left:4px">' + info.icon + ' ' + info.label + '</span>';
}

// ═══ PATCH renderProductCard — envelope badge on cards ═══
(function() {
    var _cardPatchInterval = setInterval(function() {
        if (typeof renderProductCard !== 'function') return;
        clearInterval(_cardPatchInterval);
        var _prevCard = renderProductCard;
        renderProductCard = function(product, context) {
            var html = _prevCard(product, context);
            if (product.envelope && typeof getEnvelopeInfo === 'function') {
                var badge = _envelopeBadgeSmall(product.envelope);
                if (badge) { var typeIdx = html.indexOf('product-card-type'); if (typeIdx > -1) { var closeDiv = html.indexOf('</div>', typeIdx); if (closeDiv > -1) { html = html.substring(0, closeDiv + 6) + '<div style="margin-top:2px">' + badge + '</div>' + html.substring(closeDiv + 6); } } }
            }
            return html;
        };
    }, 100);
    setTimeout(function() { clearInterval(_cardPatchInterval); }, 5000);
})();

// ═══ HELPERS: marge barrière + prochaine date ════════════
function _computeMargeBarriere(p, tracking) {
    // Marge = niveau du SOUS-JACENT − barrière (tracking.level = valeur du titre, pas le sous-jacent)
    if (!(tracking && tracking.isRate)) tracking = (p.underlyingLevel && p.underlyingLevel.pct != null) ? { level: p.underlyingLevel.pct } : null;
    var barrier = parseFloat(p.capitalProtection?.barrier) || 0;
    var isProtected = p.capitalProtection?.protected === true || p.capitalProtection?.protected === 'true';
    var grade = (p.grading && p.grading.grade) || '?';
    if (grade === '-') return { html: '<span style="color:#94A3B8;font-size:10px">\u2014</span>', value: 999 };
    if (isProtected && barrier === 0) { var _gt = (p.capitalProtection && p.capitalProtection.guaranteeType) === 'garantie'; return { html: '<span title="' + (_gt ? 'Capital garanti (garantie externe)' : 'Capital prot\u00e9g\u00e9 \u00e0 l\'\u00e9ch\u00e9ance \u2014 risque de cr\u00e9dit \u00e9metteur (pas une garantie)') + '" style="color:' + (_gt ? 'var(--green)' : 'var(--orange)') + ';font-weight:600;font-size:10px">' + (_gt ? '\u2705 Garanti' : '\ud83d\udee1\ufe0f Prot\u00e9g\u00e9 \u00e9ch.') + '</span>', value: 999 }; }
    if (barrier === 0) return { html: '<span style="color:var(--text-dim);font-size:10px">\u2014</span>', value: 999 };
    if (!tracking) return { html: '<span style="color:var(--text-dim);font-size:10px">' + (100 - barrier) + '%</span>', value: 100 - barrier };
    var marge = tracking.level - barrier;
    var mc = marge > 25 ? 'var(--green)' : marge > 15 ? '#4ECDC4' : marge > 10 ? 'var(--orange)' : 'var(--red)';
    return { html: '<span style="color:' + mc + ';font-weight:700;font-size:11px">' + marge.toFixed(0) + '%</span>', value: marge };
}

function _computeNextEvent(p) {
    var grade = (p.grading && p.grading.grade) || '?';
    if (grade === '-') return { html: '<span style="color:#94A3B8;font-size:10px">\u2014</span>', days: 9999 };
    var matDate = p.maturityDate ? new Date(p.maturityDate) : null;
    if (!matDate && p.maturity) { var yMatch = p.maturity.match(/(\d{2})\/(\d{2})\/(\d{4})/); if (yMatch) matDate = new Date(yMatch[3] + '-' + yMatch[2] + '-' + yMatch[1]); }
    var subDate = p.subscriptionDate ? new Date(p.subscriptionDate) : (p.addedDate ? new Date(p.addedDate) : null);
    var hasAutocall = p.earlyRedemption?.possible === true || p.earlyRedemption?.possible === 'true';
    var nextObs = null;
    if (subDate && hasAutocall) {
        var now = Date.now();
        var freq = p.earlyRedemption?.frequency || p.coupon?.frequency || 'annuel';
        var monthsStep = 12;
        if (typeof freq === 'string') { if (freq.indexOf('trimestr') >= 0) monthsStep = 3; else if (freq.indexOf('semestr') >= 0) monthsStep = 6; }
        for (var m = 12; m <= 240; m += monthsStep) { var d = new Date(subDate); d.setMonth(d.getMonth() + m); if (d.getTime() > now) { nextObs = d; break; } }
    }
    var eventDate = null, eventLabel = '';
    if (nextObs && matDate) { if (nextObs < matDate) { eventDate = nextObs; eventLabel = 'Obs'; } else { eventDate = matDate; eventLabel = 'Mat'; } }
    else if (nextObs) { eventDate = nextObs; eventLabel = 'Obs'; }
    else if (matDate) { eventDate = matDate; eventLabel = 'Mat'; }
    if (!eventDate) return { html: '<span style="color:var(--text-dim);font-size:10px">\u2014</span>', days: 9999 };
    var daysLeft = Math.ceil((eventDate.getTime() - Date.now()) / 86400000);
    var dateStr = eventDate.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
    var dc = daysLeft < 90 ? 'var(--red)' : daysLeft < 180 ? 'var(--orange)' : daysLeft < 365 ? '#4ECDC4' : 'var(--text-muted)';
    return { html: '<span style="font-size:10px"><span style="color:' + dc + ';font-weight:600">' + dateStr + '</span><br><span style="color:var(--text-dim);font-size:9px">' + eventLabel + ' ' + daysLeft + 'j</span></span>', days: daysLeft };
}

// ═══ LIQUIDIT\u00c9S DISPONIBLES ═════════════════════════════
function _renderLiquiditesSection(state) {
    var portfolio = state.portfolio || [];
    if (typeof ENVELOPES === 'undefined' || !ENVELOPES) return '';

    // Compute per-envelope: how much is already in structurés
    var envelopeData = {};
    ENVELOPES.forEach(function(e) {
        if (!e.id) return;
        envelopeData[e.id] = { label: e.label, icon: e.icon, color: e.color, structAmount: 0 };
    });
    var totalStruct = 0;
    portfolio.forEach(function(p) {
        var amount = parseFloat(p.investedAmount) || 0;
        totalStruct += amount;
        if (p.envelope && envelopeData[p.envelope]) {
            envelopeData[p.envelope].structAmount += amount;
        }
    });

    // CAT total (from catManager if available)
    var catTotal = 0;
    var catRate = 0;
    if (typeof catManager !== 'undefined' && catManager.deposits) {
        catManager.deposits.filter(function(d) { return d.status === 'active'; }).forEach(function(d) {
            catTotal += parseFloat(d.amount) || 0;
        });
        // Get weighted rate
        var catActive = catManager.deposits.filter(function(d) { return d.status === 'active'; });
        if (catActive.length > 0) {
            var totalW = 0, totalA = 0;
            catActive.forEach(function(d) { var a = parseFloat(d.amount) || 0; totalW += a * (parseFloat(d.rate) || 0); totalA += a; });
            if (totalA > 0) catRate = totalW / totalA;
        }
    }

    // Total assets = CAT + Structurés + Liquidity remaining
    // Liquidity = products tagged as grade '-' (cash)
    var liquidityAmount = 0;
    portfolio.forEach(function(p) {
        if (p.grading && p.grading.grade === '-') liquidityAmount += parseFloat(p.investedAmount) || 0;
    });
    var structOnly = totalStruct - liquidityAmount;
    var totalAssets = catTotal + totalStruct;
    var toInvest = liquidityAmount;

    // Build envelope cards
    var envelopeIds = Object.keys(envelopeData);
    if (envelopeIds.length === 0) return '';

    var html = '<div style="margin-bottom:20px;padding:16px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius)" data-section="liquidites-disponibles">';
    html += '<div style="font-size:13px;font-weight:700;color:var(--text-bright);margin-bottom:12px">Liquidit\u00e9s disponibles</div>';

    // Envelope cards
    html += '<div style="display:grid;grid-template-columns:repeat(' + envelopeIds.length + ',1fr);gap:12px;margin-bottom:12px">';
    envelopeIds.forEach(function(id) {
        var e = envelopeData[id];
        // Available = total products in this envelope that are cash/liquidity
        var envProducts = portfolio.filter(function(p) { return p.envelope === id; });
        var envCash = envProducts.filter(function(p) { return p.grading && p.grading.grade === '-'; }).reduce(function(s, p) { return s + (parseFloat(p.investedAmount) || 0); }, 0);
        var envStruct = envProducts.filter(function(p) { return !p.grading || p.grading.grade !== '-'; }).reduce(function(s, p) { return s + (parseFloat(p.investedAmount) || 0); }, 0);

        html += '<div style="background:var(--bg-card);border:1px solid ' + e.color + '33;border-radius:var(--radius-sm);padding:12px;display:flex;justify-content:space-between;align-items:center">';
        html += '<div><span style="color:' + e.color + ';font-weight:600;font-size:13px">' + e.icon + ' ' + e.label + '</span>';
        if (envStruct > 0) html += '<div style="font-size:10px;color:var(--text-dim);margin-top:2px">D\u00e9j\u00e0 en structur\u00e9s : ' + formatNumber(envStruct) + '\u20ac</div>';
        html += '</div>';
        html += '<span style="font-family:var(--mono);font-size:20px;font-weight:800;color:' + e.color + '">' + formatNumber(envCash) + '\u20ac</span>';
        html += '</div>';
    });
    html += '</div>';

    // Progress bar: CAT / Structurés / À investir
    if (totalAssets > 0 || toInvest > 0) {
        var total = catTotal + structOnly + toInvest;
        if (total > 0) {
            var catPct = Math.round(catTotal / total * 100);
            var structPct = Math.round(structOnly / total * 100);
            var investPct = 100 - catPct - structPct;
            html += '<div style="display:flex;height:8px;border-radius:4px;overflow:hidden;margin-bottom:6px">';
            if (catPct > 0) html += '<div style="width:' + catPct + '%;background:var(--green)"></div>';
            if (structPct > 0) html += '<div style="width:' + structPct + '%;background:var(--orange)"></div>';
            if (investPct > 0) html += '<div style="width:' + investPct + '%;background:var(--cyan)"></div>';
            html += '</div>';
            html += '<div style="display:flex;gap:16px;font-size:10px;color:var(--text-dim)">';
            if (catTotal > 0) html += '<span>\u25a0 CAT ' + formatNumber(catTotal) + '\u20ac' + (catRate > 0 ? ' (' + catRate.toFixed(1) + '%)' : '') + '</span>';
            html += '<span>\u25a0 Structur\u00e9s ' + formatNumber(structOnly) + '\u20ac</span>';
            if (toInvest > 0) html += '<span>\u25a0 \u00c0 investir ' + formatNumber(toInvest) + '\u20ac</span>';
            html += '</div>';
        }
    }

    html += '</div>';
    return html;
}

// ═══ PORTFOLIO SUMMARY TABLE ═════════════════════════════
function _renderPortfolioSummaryTable(state) {
    var portfolio = state.portfolio || [];
    if (portfolio.length === 0) return '';

    // Auto (1×/session) : rafraîchit EN MÉMOIRE les produits de taux sur le TEC10 live pour
    // l'affichage (déclenche un re-render). Fire-and-forget, aucune écriture github.
    if (typeof window.autoRefreshRateTrackingInMemory === 'function') window.autoRefreshRateTrackingInMemory();

    var totalInvested = 0, totalReturn = 0, totalNetReturn = 0, couponsOK = 0, couponsTotal = 0;
    var calPaid = 0, calPaidEur = 0, calUnknown = 0, calNext = null;
    var rows = [];

    portfolio.forEach(function(p) {
        var norm = typeof _graderNormalize === 'function' ? _graderNormalize(p) : { coupon: 0 };
        var amount = parseFloat(p.investedAmount) || 0;
        var coupon = norm.coupon || 0;
        var annualReturn = Math.round(amount * coupon / 100);
        var tracking = typeof getTrackingStatus === 'function' ? getTrackingStatus(p) : null;
        var grade = (p.grading && p.grading.grade) || '?';
        var bankName = '';
        if (typeof BANKS !== 'undefined') { var b = BANKS.find(function(bk) { return bk.id === p.bankId; }); if (b) bankName = b.name; }
        bankName = bankName || p.bankId || '';

        var statusHtml = '', statusType = 'ok';
        if (grade === '-') { statusHtml = '<span style="color:#94A3B8;font-weight:600">$ CASH</span>'; statusType = 'cash'; }
        else if (tracking && tracking.isRate) {
            // Produit de TAUX : coupon OK si le taux de r\u00e9f\u00e9rence est du bon c\u00f4t\u00e9 de la barri\u00e8re.
            var _cond = tracking.geCond ? '\u2265' : '\u2264';
            var _tip = tracking.refLabel + ' ' + tracking.rate.toFixed(2) + '% ' + (tracking.couponOK ? _cond : (tracking.geCond ? '<' : '>')) + ' barri\u00e8re ' + tracking.rateTrigger.toFixed(2) + '%' + (tracking.guaranteedYears ? ' \u00b7 ' + tracking.guaranteedYears + ' 1\u00e8res ann\u00e9es INCONDITIONNELLES (coupon garanti quel que soit le taux)' : ' \u00b7 coupon conditionnel chaque ann\u00e9e');
            var _gtag = tracking.guaranteedActive ? '<span style="font-size:8px;opacity:0.85;font-weight:500"> \u00b7 garanti jusqu\u2019au ' + (tracking.guaranteedUntil ? tracking.guaranteedUntil.toLocaleDateString('fr-FR') : '') + (tracking.couponOKByRate === false ? ' \u00b7 \u26a0 taux au-dessus de la barri\u00e8re ensuite' : '') + '</span>' : (tracking.guaranteedYears ? '<span style="font-size:8px;opacity:0.75;font-weight:500"> \u00b7 ' + tracking.guaranteedYears + 'a garantis</span>' : '');
            if (tracking.couponOK) { statusHtml = '<span title="' + _tip + '" style="background:rgba(76,175,80,0.15);color:#4CAF50;padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px">\u2705 COUPON OK' + _gtag + '</span>'; }
            else { statusHtml = '<span title="' + _tip + '" style="background:rgba(255,183,77,0.15);color:#FFB74D;padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px">\u26a0 COUPON PERDU</span>'; statusType = 'lost'; }
            couponsTotal++; if (tracking.couponOK) couponsOK++;
        }
        else if (typeof productCalendarStatus === 'function' && (statusHtml = productCalendarStatus(p) || '')) {
            statusType = /Coupon à ce jour : ❌/.test(statusHtml) ? 'lost' : /Remboursé à ce jour : ✅/.test(statusHtml) ? 'autocall' : 'ok';
        }
        else if (tracking) {
            if (tracking.autocallOK) { statusHtml = '<span style="background:rgba(76,175,80,0.15);color:#4CAF50;padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px">\u2705 AUTOCALL</span>'; statusType = 'autocall'; }
            else if (!tracking.couponOK) { statusHtml = '<span style="background:rgba(255,183,77,0.15);color:#FFB74D;padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px">\u26a0 COUPON PERDU</span>'; statusType = 'lost'; }
            else { statusHtml = '<span style="background:rgba(76,175,80,0.1);color:#81C784;padding:2px 8px;border-radius:10px;font-weight:600;font-size:10px">\ud83d\udfe2 OK</span>'; }
            couponsTotal++; if (tracking.couponOK) couponsOK++;
        } else if (grade !== '-') { statusHtml = '<span style="color:var(--text-dim);font-size:10px">\u2014</span>'; if (coupon > 0) { couponsTotal++; couponsOK++; } }

        var effectiveReturn = annualReturn;
        if (tracking && !tracking.couponOK && !(p.coupon && p.coupon.memory)) effectiveReturn = 0;
        // Net de frais et d'IS (cohérent avec le cockpit) : coupon×0,75 − drag de frais
        var feeDrag = (typeof scoring !== 'undefined' && scoring.getFeeDrag) ? scoring.getFeeDrag(p).dragPct : 0;
        var netAnnual = (effectiveReturn === 0) ? 0 : Math.round(amount * (coupon * 0.75 - feeDrag) / 100);
        totalInvested += amount;
        if (grade !== '-') { totalReturn += effectiveReturn; totalNetReturn += netAnnual; }

        var variationHtml;
        if (tracking && tracking.isRate) {
            // Taux : on montre le taux de r\u00e9f vs barri\u00e8re + la marge en points (positif = coupon s\u00fbr).
            var rc = tracking.marginPts >= 0.3 ? 'var(--green)' : tracking.marginPts >= 0 ? '#4ECDC4' : 'var(--red)';
            // Signe R\u00c9EL (le coupon peut \u00eatre \u00ab OK \u00bb gr\u00e2ce \u00e0 la garantie alors que le taux est du mauvais c\u00f4t\u00e9)
            var _inside = tracking.geCond ? tracking.rate >= tracking.rateTrigger : tracking.rate <= tracking.rateTrigger;
            var _sign = tracking.geCond ? (_inside ? '\u2265' : '<') : (_inside ? '\u2264' : '>');
            variationHtml = '<span style="color:' + rc + ';font-weight:700" title="' + tracking.refLabel + ' actuel vs barri\u00e8re coupon">' + tracking.refLabel + ' ' + tracking.rate.toFixed(2) + '% ' + _sign + ' ' + tracking.rateTrigger.toFixed(2) + '% <span style="font-size:9px;opacity:0.8">(' + (tracking.marginPts >= 0 ? '+' : '') + tracking.marginPts.toFixed(2) + 'pt)</span></span>';
        }
        else {
            // Deux chiffres distincts : le SOUS-JACENT vs son niveau de d\u00e9part (d\u00e9cide coupon/remboursement)
            // et la VALEUR DU TITRE saisie depuis le relev\u00e9 (prix de revente).
            var ul = p.underlyingLevel;
            variationHtml = '';
            if (ul && ul.pct != null) {
                var uc = ul.pct >= 100 ? 'var(--green)' : ul.pct >= 80 ? '#4ECDC4' : ul.pct >= 65 ? 'var(--orange)' : 'var(--red)';
                variationHtml += '<div style="color:' + uc + ';font-weight:700" title="' + ((ul.detail || '') + ' \u00b7 ' + (ul.source || '') + ' \u00b7 ' + (ul.date || '')).replace(/"/g, '') + '">' + (typeof productCalendar === 'function' ? productCalendar(p).name : 'Sous-jacent') + ' ' + (ul.approx ? '\u2248' : '') + Math.round(ul.pct) + '%<span style="font-size:8.5px;font-weight:400;color:var(--text-dim)"> du d\u00e9part</span></div>';
            }
            if (tracking) {
                var v = tracking.variation;
                // Gris volontairement : ce prix ne décide NI le coupon NI le remboursement (seul le sous-jacent compte)
                variationHtml += '<div style="font-size:9px;color:var(--text-dim);cursor:pointer;font-family:system-ui" onclick="event.stopPropagation();_quickEditVariation(\'' + p.id + '\')" title="Prix de revente du titre lu sur le relev\u00e9. Ne d\u00e9cide ni le coupon ni le remboursement \u2014 modifier">prix de revente (relev\u00e9) ' + (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + '% \u270e</div>';
            } else if (grade !== '-') {
                variationHtml += '<span style="cursor:pointer;color:var(--text-dim);border:1px dashed var(--border);padding:1px 6px;border-radius:4px;font-size:9.5px" onclick="event.stopPropagation();_quickEditVariation(\'' + p.id + '\')" title="Saisir le prix de revente du titre (relev\u00e9)">\u270e prix de revente</span>';
            }
            if (!variationHtml) variationHtml = '<span style="color:var(--text-dim)">\u2014</span>';
        }

        var marge = _computeMargeBarriere(p, tracking);
        var nextEvt = typeof productCalendarCell === 'function' && grade !== '-' ? { html: productCalendarCell(p) } : _computeNextEvent(p);
        if (typeof productCalendar === 'function' && grade !== '-') {
            var _cal = productCalendar(p);
            calPaid += _cal.paidCount; calPaidEur += _cal.paidEur; calUnknown += _cal.unknown;
            if (_cal.next && !_cal.called && (!calNext || _cal.next.date < calNext.date)) calNext = { date: _cal.next.date, name: p.name };
        }
        var _fullName = p.name || 'Produit';

        rows.push({
            name: _fullName.length > 48 ? _fullName.substring(0, 47) + '…' : _fullName, fullName: _fullName,
            bankName: bankName, amount: amount, coupon: coupon,
            annualReturn: effectiveReturn, variation: variationHtml,
            statusHtml: statusHtml, statusType: statusType, grade: grade,
            envelope: p.envelope || '', margeHtml: marge.html, nextEventHtml: nextEvt.html,
            productId: p.id, bankId: p.bankId
        });
    });

    var avgRate = totalInvested > 0 ? (totalReturn / totalInvested * 100) : 0;
    var avgNetRate = totalInvested > 0 ? (totalNetReturn / totalInvested * 100) : 0;
    var lostCoupons = couponsTotal - couponsOK;

    // ── Summary cards ──
    var html = (typeof productExitsBanner === 'function' ? productExitsBanner(portfolio) : '');
    html += '<div style="margin:20px 0;border:1px solid var(--border);border-radius:var(--radius);overflow:hidden" data-section="portfolio-summary">';
    html += '<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:1px;background:var(--border)">';
    html += '<div style="background:var(--bg-card);padding:14px;text-align:center"><div style="font-size:9px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.5px">INVESTI</div><div style="font-size:22px;font-weight:800;color:var(--text-bright);font-family:var(--mono);margin-top:4px">' + formatNumber(totalInvested) + '\u20ac</div></div>';
    html += '<div style="background:var(--bg-card);padding:14px;text-align:center"><div style="font-size:9px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.5px">RENDEMENT NET/AN</div><div style="font-size:22px;font-weight:800;color:var(--green);font-family:var(--mono);margin-top:4px">' + formatNumber(totalNetReturn) + '\u20ac</div><div style="font-size:10px;color:var(--text-dim)">' + avgNetRate.toFixed(2) + '% net \u00b7 ' + formatNumber(totalReturn) + '\u20ac brut</div></div>';
    // Coupons réellement TOUCHÉS depuis l'origine (calendrier des constatations) + prochaine date du portefeuille
    var _nextTxt = calNext ? 'prochaine : ' + calNext.date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + calNext.name.replace(/^SL - /, '').substring(0, 22) : '';
    html += '<div style="background:var(--bg-card);padding:14px;text-align:center"><div style="font-size:9px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.5px">COUPONS TOUCHÉS</div><div style="font-size:22px;font-weight:800;color:var(--green);font-family:var(--mono);margin-top:4px">' + calPaid + ' · ' + formatNumber(Math.round(calPaidEur)) + '€</div><div style="font-size:10px;color:var(--text-dim)">' + (calUnknown > 0 ? '<span style="color:var(--orange)">' + calUnknown + ' à vérifier</span> · ' : '') + _nextTxt + '</div></div>';
    // ÉMETTEURS (risque de crédit), en euros — pas le distributeur (Swiss Life n'émet rien)
    var _grp = function(p) {
        var e = (p.emitter || (p.aiParsed && p.aiParsed.emitter) || '') + '';
        if (/CIC|Crédit Industriel/i.test(e)) return 'CIC';
        if (/SG Issuer|Société Générale/i.test(e)) return 'SG';
        if (/Goldman/i.test(e)) return 'Goldman Sachs';
        if (/Morgan Stanley/i.test(e)) return 'Morgan Stanley';
        if (/BNP/i.test(e)) return 'BNP Paribas';
        if (/Natixis|BPCE/i.test(e)) return 'BPCE';
        return e ? e.split(' ')[0] : 'Émetteur ?';
    };
    var issuers = {};
    portfolio.forEach(function(p) { if ((p.grading && p.grading.grade) === '-') return; var g = _grp(p); issuers[g] = (issuers[g] || 0) + (parseFloat(p.investedAmount) || 0); });
    var issList = Object.entries(issuers).sort(function(a, b) { return b[1] - a[1]; });
    var topIss = issList[0], topPct = topIss && totalInvested > 0 ? Math.round(topIss[1] / totalInvested * 100) : 0;
    html += '<div style="background:var(--bg-card);padding:14px;text-align:center" title="' + issList.map(function(x) { return x[0] + ' ' + formatNumber(x[1]) + '€ (' + Math.round(x[1] / totalInvested * 100) + '%)'; }).join(' · ') + '"><div style="font-size:9px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.5px">ÉMETTEUR PRINCIPAL</div><div style="font-size:22px;font-weight:800;color:' + (topPct > 35 ? 'var(--red)' : 'var(--text-bright)') + ';margin-top:4px">' + (topIss ? topIss[0] + ' ' + topPct + '%' : '—') + '</div><div style="font-size:10px;color:var(--text-dim)">' + (topIss ? formatNumber(topIss[1]) + '€ · ' : '') + issList.length + ' émetteurs' + (topPct > 35 ? ' · <span style="color:var(--red)">> 35 % (hors CAT)</span>' : '') + '</div></div>';
    // CAPITAL À RISQUE : produits à barrière (perte si le sous-jacent finit sous la barrière)
    var atRisk = 0, belowBarrier = 0, atRiskN = 0;
    portfolio.forEach(function(p) {
        var cp = p.capitalProtection || {}, b = parseFloat(cp.barrier) || 0;
        if (cp.protected === false || (b > 0 && b < 100 && !/inconditionnelle/.test(cp.type || ''))) {
            atRisk += parseFloat(p.investedAmount) || 0; atRiskN++;
            var ul = p.underlyingLevel && p.underlyingLevel.pct;
            if (ul != null && b > 0 && ul < b) belowBarrier += parseFloat(p.investedAmount) || 0;
        }
    });
    var hasLost = rows.some(function(r) { return r.statusType === 'lost'; });
    var riskColor = belowBarrier > 0 ? 'var(--red)' : (atRisk > 0 || hasLost) ? 'var(--orange)' : 'var(--green)';
    html += '<div style="background:var(--bg-card);padding:14px;text-align:center"><div style="font-size:9px;text-transform:uppercase;color:var(--text-muted);letter-spacing:0.5px">CAPITAL À RISQUE</div><div style="font-size:22px;font-weight:800;color:' + riskColor + ';font-family:var(--mono);margin-top:4px">' + formatNumber(atRisk) + '€</div><div style="font-size:10px;color:var(--text-dim)">' + atRiskN + ' produit' + (atRiskN > 1 ? 's' : '') + ' à barrière · ' + (belowBarrier > 0 ? '<span style="color:var(--red)">' + formatNumber(belowBarrier) + '€ sous la barrière</span>' : 'aucun sous la barrière') + '</div></div>';
    html += '</div>';

    // ── Table ──
    var th = 'padding:8px 6px;text-align:center;color:var(--text-muted);font-size:9px;text-transform:uppercase;font-weight:500;letter-spacing:0.3px';
    html += '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:11px">';
    html += '<thead><tr style="border-bottom:2px solid var(--border)">';
    html += '<th style="padding:8px 10px;text-align:left;color:var(--text-muted);font-size:9px;text-transform:uppercase;font-weight:500">PRODUIT</th>';
    html += '<th style="' + th + '">ENVELOPPE</th>';
    html += '<th style="' + th + ';text-align:right">MONTANT</th>';
    html += '<th style="' + th + '">TAUX</th>';
    html += '<th style="' + th + ';text-align:right">RDT brut/an</th>';
    html += '<th style="' + th + '" title="Sous-jacent vs son niveau de départ (décide coupon et remboursement) · valeur du titre du relevé">SOUS-JACENT / TITRE</th>';
    html += '<th style="' + th + '" title="Distance entre le sous-jacent et la barrière de perte en capital">MARGE / BARRIÈRE</th>';
    html += '<th style="' + th + ';text-align:left">CALENDRIER — prochaine constatation · coupons touchés · échéance</th>';
    html += '<th style="' + th + '">STATUT</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
        html += '<tr style="border-bottom:1px solid var(--border);cursor:pointer" onclick="var p=(app.state.portfolio||[]).find(function(x){return x.id===\'' + r.productId + '\'});if(p)app.openProduct(p);">';
        html += '<td style="padding:8px 10px;max-width:230px"><strong style="color:var(--text-bright);font-size:11px" title="' + (r.fullName || '').replace(/"/g, '') + '">' + r.name + '</strong><div style="font-size:9px;color:var(--text-dim)">' + r.bankName + '</div></td>';
        html += '<td style="padding:8px 6px;text-align:center">' + _envelopeBadge(r.envelope) + '</td>';
        html += '<td style="padding:8px 6px;text-align:right;font-family:var(--mono);font-weight:600;font-size:11px">' + formatNumber(r.amount) + '\u20ac</td>';
        html += '<td style="padding:8px 6px;text-align:center;font-family:var(--mono);font-weight:700;color:' + (r.coupon > 0 ? 'var(--green)' : 'var(--text-dim)') + ';font-size:11px">' + (r.coupon > 0 ? (Math.round(r.coupon * 100) / 100) + '%' : '\u2014') + '</td>';
        html += '<td style="padding:8px 6px;text-align:right;font-family:var(--mono);font-weight:600;color:' + (r.annualReturn > 0 ? 'var(--green)' : 'var(--text-dim)') + ';font-size:11px">' + (r.annualReturn > 0 ? formatNumber(r.annualReturn) + '\u20ac' : '0\u20ac') + '</td>';
        html += '<td style="padding:8px 6px;text-align:center;font-family:var(--mono)">' + r.variation + '</td>';
        html += '<td style="padding:8px 6px;text-align:center">' + r.margeHtml + '</td>';
        html += '<td style="padding:8px 6px;text-align:left;min-width:260px">' + r.nextEventHtml + '</td>';
        html += '<td style="padding:8px 6px;text-align:center">' + r.statusHtml + '</td>';
        html += '</tr>';
        html += '<tr id="cal-detail-' + r.productId + '" style="display:none"><td colspan="9" style="padding:0"></td></tr>';
    });

    html += '<tr style="border-top:2px solid var(--border);background:var(--bg-elevated)"><td style="padding:8px 10px;font-weight:700;color:var(--text-bright)">TOTAL</td>';
    html += '<td></td>';
    html += '<td style="padding:8px 6px;text-align:right;font-family:var(--mono);font-weight:700">' + formatNumber(totalInvested) + '\u20ac</td>';
    html += '<td style="padding:8px 6px;text-align:center;font-family:var(--mono);font-weight:700;color:var(--green)">' + avgRate.toFixed(2) + '% <span style="font-size:9px;font-weight:500;color:var(--text-dim)">brut</span></td>';
    html += '<td style="padding:8px 6px;text-align:right;font-family:var(--mono);font-weight:700;color:var(--green)">' + formatNumber(totalReturn) + '\u20ac</td>';
    html += '<td colspan="4"></td></tr>';
    html += '</tbody></table></div></div>';
    return html;
}

// ═══ DASHBOARD BUTTONS + TABLE + LIQUIDIT\u00c9S INJECTION ═══
(function() {
    var _btnInterval = setInterval(function() {
        if (typeof renderDashboard !== 'function') return;
        var _prev = renderDashboard;
        renderDashboard = function(container, state) {
            _prev(container, state);
            setTimeout(function() {
                // ── Inject Liquidités disponibles ──
                if (!container.querySelector('[data-section="liquidites-disponibles"]')) {
                    var liqHtml = _renderLiquiditesSection(state);
                    if (liqHtml) {
                        var sections = container.querySelectorAll('.section');
                        var portfolioSection = null;
                        for (var j = 0; j < sections.length; j++) {
                            var t = sections[j].querySelector('.section-title');
                            if (t && (t.textContent || '').indexOf('Portefeuille') >= 0) { portfolioSection = sections[j]; break; }
                        }
                        if (portfolioSection) {
                            var liqDiv = document.createElement('div');
                            liqDiv.innerHTML = liqHtml;
                            portfolioSection.parentNode.insertBefore(liqDiv.firstElementChild, portfolioSection);
                        }
                    }
                }

                // ── Inject Portfolio Summary Table ──
                if (!container.querySelector('[data-section="portfolio-summary"]')) {
                    var tableHtml = _renderPortfolioSummaryTable(state);
                    if (tableHtml) {
                        var sections2 = container.querySelectorAll('.section');
                        for (var i = 0; i < sections2.length; i++) {
                            var title = sections2[i].querySelector('.section-title');
                            if (title && (title.textContent || '').indexOf('Portefeuille') >= 0) {
                                var div = document.createElement('div'); div.innerHTML = tableHtml;
                                while (div.firstElementChild) sections2[i].appendChild(div.firstElementChild);   // bandeau sorties + tableau
                                break;
                            }
                        }
                    }
                }

                // ── Buttons ──
                container.querySelectorAll('.section-header').forEach(function(header) {
                    var title = header.querySelector('.section-title'); if (!title) return;
                    var t = title.textContent || '';
                    if (t.indexOf('Portefeuille') >= 0 && !header.querySelector('.btn-bulk-del') && typeof window.openBulkDelete === 'function') {
                        var dbtn = document.createElement('button'); dbtn.className = 'btn btn-bulk-del'; dbtn.style.cssText = 'margin-right:8px;white-space:nowrap';
                        dbtn.innerHTML = '🗑️ Supprimer en lot'; dbtn.title = 'Sélectionner plusieurs produits et les supprimer d\'un coup';
                        dbtn.onclick = function() { window.openBulkDelete(); };
                        var dref = header.querySelector('.btn.primary') || header.querySelector('.btn');
                        if (dref) dref.parentNode.insertBefore(dbtn, dref); else header.appendChild(dbtn);
                    }
                    if (t.indexOf('Portefeuille') >= 0 && !header.querySelector('.btn-track-rates') && typeof window.refreshRateTracking === 'function') {
                        var tbtn = document.createElement('button'); tbtn.className = 'btn btn-track-rates'; tbtn.style.cssText = 'margin-right:8px;white-space:nowrap';
                        tbtn.innerHTML = '📈 Suivi taux'; tbtn.title = 'Met à jour le niveau des produits de taux (TEC10/Euribor) vs leur trigger';
                        tbtn.onclick = function() { window.refreshRateTracking(); };
                        var rref = header.querySelector('.btn.primary') || header.querySelector('.btn');
                        if (rref) rref.parentNode.insertBefore(tbtn, rref); else header.appendChild(tbtn);
                    }
                    if (t.indexOf('Portefeuille') >= 0 && !header.querySelector('.btn-regrade-all')) {
                        if (typeof window.batchReGradeAll === 'function') {
                            var pf = (state.portfolio || []).filter(function(p) { return !p.grading || p.grading.grade !== '-'; });
                            var pr = Object.values(state.proposals || {}).flat().filter(function(p) { return !p.grading || (p.grading.grade !== '-' && p.grading.grade !== '?'); });
                            var total = pf.length + pr.length;
                            if (total > 0) {
                                var btn = document.createElement('button'); btn.className = 'btn btn-regrade-all'; btn.style.cssText = 'margin-right:8px;white-space:nowrap';
                                btn.innerHTML = '\ud83d\udd04 Actualiser tout (' + total + ')'; btn.onclick = function() { window.batchReGradeAll(); };
                                var ref = header.querySelector('.btn-struct-opt') || header.querySelector('.btn.primary') || header.querySelector('.btn');
                                if (ref) ref.parentNode.insertBefore(btn, ref); else header.appendChild(btn);
                            }
                        }
                    }
                    if (t.indexOf('Propositions') >= 0 && !header.querySelector('.btn-bulk-del') && typeof window.openBulkDelete === 'function') {
                        var pdbtn = document.createElement('button'); pdbtn.className = 'btn btn-bulk-del'; pdbtn.style.cssText = 'margin-right:8px;white-space:nowrap';
                        pdbtn.innerHTML = '🗑️ Supprimer en lot'; pdbtn.title = 'Sélectionner plusieurs produits et les supprimer d\'un coup';
                        pdbtn.onclick = function() { window.openBulkDelete(); };
                        var pdref = header.querySelector('.btn.primary') || header.querySelector('.btn');
                        if (pdref) pdref.parentNode.insertBefore(pdbtn, pdref); else header.appendChild(pdbtn);
                    }
                    if (t.indexOf('Propositions') >= 0 && !header.querySelector('.btn-grade-all')) {
                        var ungraded = Object.values(state.proposals || {}).flat().filter(function(p) { return !p.grading; });
                        if (ungraded.length > 0 && typeof ProposalGrader !== 'undefined') {
                            var gbtn = document.createElement('button'); gbtn.className = 'btn btn-grade-all'; gbtn.style.cssText = 'margin-right:8px;white-space:nowrap';
                            gbtn.innerHTML = '\ud83c\udfaf Grader tout (' + ungraded.length + ')';
                            gbtn.onclick = function() {
                                var toGrade = Object.values(app.state.proposals).flat().filter(function(p) { return !p.grading; });
                                if (!toGrade.length) { showToast('Tout grad\u00e9', 'info'); return; }
                                if (!confirm('Grader ' + toGrade.length + ' propositions ?')) return;
                                showToast('Grading...', 'info');
                                if (typeof _mktCache !== 'undefined') { _mktCache = null; _mktCacheTs = 0; }
                                ProposalGrader.gradeBatch(toGrade, function(i, t, r) { showToast(i + '/' + t + ' \u2014 ' + r.grading.grade, 'info'); }).then(function(results) {
                                    Promise.all(results.map(function(r) { return r.proposal.bankId ? app._saveProductFile(r.proposal.bankId, r.proposal).catch(function(){}) : Promise.resolve(); })).then(function() {
                                        var c = {}; results.forEach(function(r) { c[r.grading.grade] = (c[r.grading.grade]||0)+1; });
                                        showToast('Termin\u00e9: ' + Object.entries(c).map(function(e) { return e[1]+'\u00d7'+e[0]; }).join(', '), 'success');
                                        app.render();
                                    });
                                }).catch(function(e) { showToast('Erreur: ' + e.message, 'error'); });
                            };
                            var addBtn = header.querySelector('.btn.primary');
                            if (addBtn) addBtn.parentNode.insertBefore(gbtn, addBtn);
                        }
                    }
                });
            }, 120);
        };
        clearInterval(_btnInterval);
    }, 300);
    setTimeout(function() { clearInterval(_btnInterval); }, 8000);
})();

console.log('[StructBoard] Dashboard v5.1 \u2014 Liquidit\u00e9s disponibles restored');
