// ═══════════════════════════════════════════════════════════════════════════
// CAT — nouvelle grille d'une banque : on ARCHIVE l'ancienne et on garde le
// comparatif « ce qui a changé ».
//
// Avant : l'import d'un e-mail effaçait les offres de même durée (l'ancienne grille
// disparaissait, aucune trace de l'évolution). Maintenant :
//   • toutes les offres confirmées de la banque passent dans rates.history
//     (archivedAt = date d'archivage), la nouvelle grille les remplace ;
//   • un comparatif est stocké dans rates.changes (10 derniers) : par produit,
//     taux avant → après en points de base, paliers, produits nouveaux / retirés ;
//   • la section « Taux du Marché » affiche le dernier changement de chaque banque.
// Le cœur (catApplyNewGrid) est pur : utilisable dans le navigateur et en script.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    function isTransition(r) { return /transition/i.test(r.productName || '') || String(r.category || '').toLowerCase() === 'transition'; }
    // Clé de rapprochement ancien ↔ nouveau : durée + type + offre Transition à part
    function key(r) { return [r.durationMonths, r.rateType || 'fixe', isTransition(r) ? 'transition' : 'std'].join('|'); }
    function steps(r) { return (r.rateSchedule || []).map(function (s) { return parseFloat(s.rate); }).filter(function (x) { return !isNaN(x); }); }

    function catApplyNewGrid(ratesObj, bankId, bankName, entries, date, today) {
        ratesObj.rates = ratesObj.rates || [];
        ratesObj.history = ratesObj.history || [];
        today = today || new Date().toISOString().slice(0, 10);
        var isOld = function (r) { return r.bankId === bankId && r.source !== 'web scan'; };
        var old = ratesObj.rates.filter(isOld);
        ratesObj.rates = ratesObj.rates.filter(function (r) { return !isOld(r); });
        old.forEach(function (r) { ratesObj.history.push(Object.assign({}, r, { archivedAt: today })); });
        entries.forEach(function (e) { ratesObj.rates.push(e); });

        var byOld = {}; old.forEach(function (r) { byOld[key(r)] = r; });
        var seen = {}, rows = [];
        entries.forEach(function (n) {
            var k = key(n), o = byOld[k]; seen[k] = true;
            rows.push({ product: n.productName || (n.durationMonths + ' mois'), duration: n.durationMonths, transition: isTransition(n),
                before: o ? parseFloat(o.rate) : null, after: parseFloat(n.rate), deltaBp: o ? Math.round((parseFloat(n.rate) - parseFloat(o.rate)) * 100) : null,
                stepsBefore: o ? steps(o) : [], stepsAfter: steps(n), status: o ? 'changed' : 'new' });
        });
        old.forEach(function (o) {
            if (seen[key(o)]) return;
            rows.push({ product: o.productName || (o.durationMonths + ' mois'), duration: o.durationMonths, transition: isTransition(o),
                before: parseFloat(o.rate), after: null, deltaBp: null, stepsBefore: steps(o), stepsAfter: [], status: 'absent' });
        });
        rows.sort(function (a, b) { return (a.transition - b.transition) || (a.duration - b.duration); });
        var prevDate = old.reduce(function (m, r) { return r.date > m ? r.date : m; }, '');
        var change = { bankId: bankId, bankName: bankName, date: date, previousDate: prevDate || null, archivedAt: today, archivedCount: old.length, rows: rows };
        ratesObj.changes = [change].concat((ratesObj.changes || []).filter(function (c) { return !(c.bankId === bankId && c.date === date); })).slice(0, 10);
        ratesObj.lastUpdated = new Date().toISOString();
        return change;
    }

    function fmtD(s) { if (!s) return '?'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
    function fr(x) { return x == null ? '—' : (Math.round(x * 100) / 100).toFixed(2).replace('.', ',') + ' %'; }

    function catRenderGridDiff(change, opts) {
        if (!change) return '';
        opts = opts || {};
        var up = change.rows.filter(function (r) { return r.deltaBp > 0; }).length, down = change.rows.filter(function (r) { return r.deltaBp < 0; }).length;
        var td = 'padding:4px 8px;border-bottom:1px solid var(--border)';
        var h = '<div data-grid-diff style="border:1px solid var(--border);border-left:4px solid #2a78d6;border-radius:8px;background:var(--bg-card);padding:10px 14px;margin:8px 0 12px">';
        h += '<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px"><strong style="font-size:12.5px">📝 ' + change.bankName + ' : nouvelle grille du ' + fmtD(change.date) + '</strong>'
            + '<span style="font-size:10.5px;color:var(--text-muted)">comparée à celle du ' + fmtD(change.previousDate) + ' · ' + change.archivedCount + ' ancienne' + (change.archivedCount > 1 ? 's' : '') + ' offre' + (change.archivedCount > 1 ? 's' : '') + ' archivée' + (change.archivedCount > 1 ? 's' : '')
            + (up || down ? ' · <span style="color:var(--green)">' + up + ' ↑</span> <span style="color:var(--red)">' + down + ' ↓</span>' : '') + '</span></div>';
        h += '<table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:6px"><thead><tr style="color:var(--text-dim);font-size:9.5px;text-align:left">'
            + '<th style="' + td + '">Produit</th><th style="' + td + ';text-align:right">Avant</th><th style="' + td + ';text-align:right">Maintenant</th><th style="' + td + ';text-align:right">Écart</th><th style="' + td + '">Paliers</th></tr></thead><tbody>';
        change.rows.forEach(function (r) {
            var ecart = r.status === 'new' ? '<span style="color:#2a78d6;font-weight:700">nouveau</span>'
                : r.status === 'absent' ? '<span style="color:var(--text-dim)">absent du mail</span>'
                : r.deltaBp === 0 ? '<span style="color:var(--text-dim)">=</span>'
                : '<strong style="color:' + (r.deltaBp > 0 ? 'var(--green)' : 'var(--red)') + '">' + (r.deltaBp > 0 ? '+' : '') + r.deltaBp + ' bp</strong>';
            var pal = r.stepsAfter.length ? (r.stepsBefore.length && r.stepsBefore.join() !== r.stepsAfter.join() ? '<span style="color:var(--text-dim);text-decoration:line-through">' + r.stepsBefore.map(fr).join(' → ') + '</span><br>' : '') + r.stepsAfter.map(fr).join(' → ') : '';
            h += '<tr' + (r.status === 'absent' ? ' style="color:var(--text-dim)"' : '') + '><td style="' + td + '">' + r.product + (r.transition ? ' <span style="font-size:8.5px;color:var(--cyan)">Transition</span>' : '') + '</td>'
                + '<td style="' + td + ';text-align:right;font-family:var(--mono)">' + fr(r.before) + '</td><td style="' + td + ';text-align:right;font-family:var(--mono);font-weight:700">' + fr(r.after) + '</td>'
                + '<td style="' + td + ';text-align:right">' + ecart + '</td><td style="' + td + ';font-size:10px">' + pal + '</td></tr>';
        });
        h += '</tbody></table>';
        if (change.rows.some(function (r) { return r.status === 'absent'; }))
            h += '<div style="font-size:10px;color:var(--orange);margin-top:4px">« absent du mail » : l’offre n’apparaît pas dans la nouvelle grille, elle est archivée. Demander à la banque si elle est encore proposée.</div>';
        h += '</div>';
        return h;
    }

    window.catApplyNewGrid = catApplyNewGrid;
    window.catRenderGridDiff = catRenderGridDiff;

    // ── Import d'e-mail : archive + comparatif (remplace l'ancienne version qui effaçait) ──
    if (typeof window.document !== 'undefined') {
        window.confirmImportRates = async function () {
            var pend = window._pendingRatesImport || {};
            var parsed = pend.parsed, bankId = pend.bankId, bankName = pend.bankName, date = pend.date || new Date().toISOString().split('T')[0];
            if (!parsed || !parsed.products) return;
            var entries = [];
            parsed.products.forEach(function (p) {
                var duration = parseInt(p.durationMonths) || 0, rate = parseFloat(p.averageRate) || 0;
                if (duration <= 0 || rate <= 0) return;
                entries.push({ bankId: bankId, bankName: bankName, durationMonths: duration, rate: rate, productType: p.type || 'cat', date: date,
                    rateType: p.rateType || 'fixe', rateSchedule: p.rateSchedule || null, earlyExitSchedule: p.earlyExitSchedule || null,
                    withdrawalConditions: p.withdrawalConditions || null, notice: p.notice || null, productName: p.name || null,
                    calculationBase: p.calculationBase || null, minAmount: p.minAmount ? parseFloat(p.minAmount) : null,
                    maxAmount: p.maxAmount ? parseFloat(p.maxAmount) : null, category: p.category || null, source: 'confirmed', confidence: 'high' });
            });
            var change = catApplyNewGrid(catManager.rates, bankId, bankName, entries, date);
            await catManager.saveRates();
            ['import-results', 'pdf-rate-results'].forEach(function (id) {
                var el = document.getElementById(id);
                if (el) el.innerHTML = '<div style="color:var(--green);padding:6px 0;font-size:12px">✅ ' + entries.length + ' taux importés pour ' + bankName + ' · ancienne grille archivée</div>' + catRenderGridDiff(change);
            });
            try { var rl = document.getElementById('rates-list'); if (rl && typeof renderRatesList === 'function') rl.innerHTML = renderRatesList(); } catch (e) {}
            showToast(entries.length + ' taux importés pour ' + bankName + ' (ancienne grille archivée)', 'success');
            window._pendingRatesImport = null;
        };

        // ── « Taux du Marché » : dernier changement de grille de chaque banque (< 60 j) ──
        var _wait = setInterval(function () {
            if (typeof renderCAT !== 'function') return;
            clearInterval(_wait);
            var _prev = renderCAT;
            renderCAT = function (container) {
                _prev(container);
                try {
                    var ch = ((catManager.rates || {}).changes || []);
                    var seen = {}, recent = ch.filter(function (c) {
                        if (seen[c.bankId]) return false; seen[c.bankId] = true;
                        return (Date.now() - new Date(c.date).getTime()) / 864e5 <= 60;
                    });
                    if (!recent.length || container.querySelector('[data-grid-diff]')) return;
                    var target = null;
                    container.querySelectorAll('.section').forEach(function (s) { var t = s.querySelector('.section-title'); if (t && t.textContent.indexOf('Taux du March') >= 0) target = s; });
                    if (!target) return;
                    var head = target.querySelector('.section-header');
                    var div = document.createElement('div');
                    div.innerHTML = recent.map(function (c) { return catRenderGridDiff(c); }).join('');
                    while (div.firstElementChild) head.parentNode.insertBefore(div.firstElementChild, head.nextSibling);
                } catch (e) { console.warn('[grid-diff]', e); }
            };
        }, 100);
        setTimeout(function () { clearInterval(_wait); }, 8000);
    }
})();
