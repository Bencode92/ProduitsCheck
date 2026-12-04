// ═══════════════════════════════════════════════════════════════
// STRUCTBOARD — « C'est quoi ce produit ? » en tête de chaque fiche
// Explique la FAMILLE (Phoenix, Athena / autocall à gain cumulé, TARN,
// participation à capital protégé) en langage clair, avec les vrais seuils
// du produit : comment on gagne, quand ça s'arrête, le risque, quoi surveiller.
// ═══════════════════════════════════════════════════════════════
(function () {
    function num(x) { var v = parseFloat(x); return isNaN(v) ? null : v; }
    function fr(x) { return String(Math.round(x * 1000) / 1000).replace('.', ','); }
    function periodOf(p) {
        var t = ((p.name || '') + ' ' + ((p.earlyRedemption || {}).frequency || '') + ' ' + ((p.coupon || {}).frequency || '')).toLowerCase();
        if (/trimestr/.test(t)) return { n: 4, mot: 'chaque trimestre', unite: 'trimestre' };
        if (/semestr/.test(t)) return { n: 2, mot: 'chaque semestre', unite: 'semestre' };
        return { n: 1, mot: 'chaque année', unite: 'an' };
    }
    function underlyingOf(p) {
        var u = p.underlyings || [];
        if (u.length > 1) return 'le panier (' + u.map(function (x) { return String(x).split(' ')[0]; }).join(', ') + ')';
        return u.length ? 'l’action ' + String(u[0]).replace(/^Action\s+/i, '').replace(/\s*\(.*\)$/, '').replace(/\s+(S\.?p\.?A\.?|SpA|SA|SE|NV|AG)$/i, '') : 'le sous-jacent';
    }

    function familyOf(p) {
        var n = (p.name || '').toLowerCase(), c = p.coupon || {}, cp = p.capitalProtection || {};
        var trig = num(c.trigger);
        var isRate = /rate|taux/i.test(p.underlyingType || '') || (trig != null && trig < 15);
        if (/tarn/.test(n) || (isRate && (p.autocallCumulTarget || (p.earlyRedemption || {}).targetCouponLevel))) return 'tarn';
        if (/athena/.test(n)) return 'athena';
        if (/phoenix/.test(n) || (c.memory && (p.earlyRedemption || {}).possible)) return 'phoenix';
        if (p.couponMode === 'at_call' || /oxyg/.test(n)) return 'gaincumule';
        if (c.type === 'participation' || c.paymentTiming === 'maturity') return 'participation';
        if (isRate) return 'taux';
        return null;
    }

    function build(p) {
        var fam = familyOf(p);
        if (!fam) return '';
        var c = p.coupon || {}, e = p.earlyRedemption || {}, cp = p.capitalProtection || {};
        var rate = num(c.rate), cb = num(c.trigger), ab = num(e.trigger), bar = num(cp.barrier);
        var per = periodOf(p), sj = underlyingOf(p);
        var years = num(p.maturityYears);
        var T = {}, li = [];

        if (fam === 'phoenix') {
            T.titre = 'Phoenix (à mémoire)';
            T.phrase = 'Vous touchez un coupon régulier tant que ' + sj + ' ne baisse pas trop, et le produit s’arrête tout seul (capital rendu) dès que ' + sj + ' revient au-dessus de son niveau de départ.';
            li.push(['💰 Coupon', (rate ? fr(rate / per.n) + ' % ' : 'un coupon ') + per.mot + (rate ? ' (' + fr(rate) + ' %/an)' : '') + ' si ' + sj + ' est ≥ ' + (cb != null ? cb + ' %' : 'au seuil') + ' de son niveau de départ le jour de la constatation.' + (c.memory ? ' <strong>Mémoire</strong> : un coupon manqué n’est pas perdu, il est rattrapé à la prochaine date où le seuil est atteint.' : '')]);
            li.push(['🏁 Remboursement anticipé (autocall)', 'À chaque date de remboursement possible, si ' + sj + ' est ≥ ' + (ab != null ? ab + ' %' : 'son seuil') + ' : capital rendu + coupon, et le produit s’arrête.']);
            li.push(['📅 À l’échéance' + (years ? ' (' + years + ' ans max)' : ''), bar != null ? 'Capital rendu en entier si ' + sj + ' est ≥ ' + bar + ' % de son départ ; en dessous, vous perdez la baisse de l’action (ex. action à 50 % → 50 % du capital).' : 'Voir la brochure pour la protection du capital.']);
            li.push(['⚖️ L’échange', 'Gain plafonné au coupon (même si l’action s’envole), pas de dividendes ; en contrepartie le coupon est versé même si l’action baisse un peu.']);
            T.surveiller = sj + ' face à ' + (cb != null ? cb + ' % (coupon)' : 'son seuil de coupon') + (ab != null ? ', ' + ab + ' % (remboursement)' : '') + (bar != null ? ' et ' + bar + ' % (capital à l’échéance)' : '') + '.';
        } else if (fam === 'athena' || fam === 'gaincumule') {
            T.titre = fam === 'athena' ? 'Athena (autocall à gain cumulé)' : 'Autocall à gain cumulé (même famille qu’Athena)';
            T.phrase = 'Aucun coupon en cours de route : le gain s’accumule (' + (rate ? fr(rate) + ' %' : 'x %') + ' par année écoulée) et n’est versé qu’au moment où le produit est remboursé.';
            li.push(['🏁 Remboursement anticipé', per.mot.charAt(0).toUpperCase() + per.mot.slice(1) + ', si ' + sj + ' est ≥ ' + (ab != null ? ab + ' %' : 'son seuil') + ' de son niveau de départ : capital + ' + (rate ? fr(rate) + ' % × nombre d’années écoulées' : 'gain cumulé') + ', et le produit s’arrête. Sinon il continue, le gain continue de s’accumuler.']);
            li.push(['📅 À l’échéance' + (years ? ' (' + years + ' ans max)' : ''), (bar != null ? 'Capital rendu si ' + sj + ' est ≥ ' + bar + ' % de son départ (gain en plus s’il est ≥ ' + (cb != null ? cb + ' %' : 'au seuil du gain') + ') ; en dessous de ' + bar + ' %, vous perdez la baisse.' : (cp.protected ? 'Capital rendu à l’échéance par la formule (risque de crédit de l’émetteur).' : 'Voir la brochure pour la protection du capital.'))]);
            li.push(['⚖️ L’échange', 'Gain plafonné (le gain cumulé, pas la hausse du sous-jacent), pas de dividendes, rien n’est versé tant qu’il n’y a pas de remboursement.']);
            T.surveiller = sj + ' face à ' + (ab != null ? ab + ' %' : 'son seuil') + ' aux dates de constatation : au-dessus → remboursé avec le gain.';
        } else if (fam === 'tarn') {
            var g = parseInt(c.guaranteedYears || p.guaranteedYears || 0, 10) || 0;
            var target = num(p.autocallCumulTarget || e.targetCouponLevel || e.trigger);
            T.titre = 'TARN — Target Redemption Note (produit de taux)';
            T.phrase = 'Coupon fixe' + (rate ? ' de ' + fr(rate) + ' %/an' : '') + ', versé tant que le taux long (TEC 10 ans) reste bas ; le produit s’arrête dès que la somme des coupons versés atteint un objectif.';
            li.push(['💰 Coupon', (g ? 'Les ' + g + ' premières années : <strong>garanti</strong>, quel que soit le taux. Ensuite : ' : '') + 'versé chaque année seulement si le TEC 10 ans est ≤ ' + (cb != null ? fr(cb) + ' %' : 'la barrière') + ' (si les taux montent, pas de coupon — et pas de mémoire).']);
            li.push(['🏁 Remboursement automatique', target ? 'Dès que les coupons versés cumulés atteignent ' + fr(target) + ' %' + (rate ? ' (soit ' + Math.ceil(target / rate - 1e-9) + ' coupons)' : '') + ' : capital rendu, fin du produit.' : 'Dès que la cible de coupons cumulés est atteinte.']);
            li.push(['📅 À l’échéance' + (years ? ' (' + years + ' ans)' : ''), 'Capital rendu en entier par l’émetteur (protection à l’échéance — risque : défaut de l’émetteur). En cours de route, la valeur de revente peut être nettement sous 100 %.']);
            li.push(['⚖️ L’échange', 'Bon placement si les taux longs restent bas ; si les taux montent, vous gardez un produit sans coupon jusqu’à 10 ans (risque de durée).']);
            T.surveiller = 'le TEC 10 ans face à ' + (cb != null ? fr(cb) + ' %' : 'la barrière') + ', surtout après la période garantie.';
        } else if (fam === 'participation') {
            T.titre = 'Participation à capital protégé (in fine)';
            T.phrase = 'Capital protégé à l’échéance ; le gain dépend de la hausse de ' + sj + ' et n’est versé qu’une seule fois, à la fin.';
            li.push(['💰 Gain', 'Versé à l’échéance selon la formule de participation' + (rate ? ' (la fiche indique ' + fr(rate) + ' %)' : '') + ' — pas de coupon intermédiaire.']);
            li.push(['📅 À l’échéance' + (years ? ' (' + years + ' ans)' : ''), 'Capital rendu (protection par l’émetteur, risque de crédit) + gain éventuel.']);
            li.push(['⚖️ L’échange', 'Sécurité du capital contre un gain incertain et bloqué jusqu’au bout.']);
            T.surveiller = 'la performance de ' + sj + ' depuis le départ (la date de départ doit être saisie).';
        } else {
            T.titre = 'Produit de taux';
            T.phrase = 'Le coupon dépend d’un taux de référence face à une barrière.';
            T.surveiller = 'le taux de référence face à ' + (cb != null ? fr(cb) + ' %' : 'la barrière') + '.';
        }

        var h = '<details open data-family-explainer style="margin:10px 0 14px;border:1px solid var(--border);border-left:4px solid #2a78d6;border-radius:8px;background:var(--bg-card);padding:10px 14px">';
        h += '<summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--text-bright)">📘 C’est quoi ? — ' + T.titre + '</summary>';
        h += '<div style="font-size:12.5px;color:var(--text-bright);margin:8px 0 6px">' + T.phrase + '</div>';
        if (li.length) {
            h += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;margin-top:6px">';
            li.forEach(function (x) { h += '<div style="background:var(--bg-elevated);border-radius:6px;padding:8px 10px"><div style="font-size:11px;font-weight:700;color:var(--text-muted);margin-bottom:3px">' + x[0] + '</div><div style="font-size:11.5px;line-height:1.45;color:var(--text-bright)">' + x[1] + '</div></div>'; });
            h += '</div>';
        }
        h += '<div style="font-size:11.5px;margin-top:8px;color:var(--text-muted)">👀 <strong>À surveiller :</strong> ' + T.surveiller + '</div>';
        h += '<div style="font-size:10px;margin-top:6px;color:var(--text-dim)">Vocabulaire — <strong>niveau de départ</strong> : cours du sous-jacent le jour du lancement (base 100 %) · <strong>constatation</strong> : date où l’on regarde le cours pour décider coupon / remboursement · <strong>barrière</strong> : seuil sous lequel le capital est entamé à l’échéance · <strong>prix de revente</strong> (relevé) : ce que vaut le titre si vous vendez avant, ≠ ce que vous toucherez.</div>';
        h += '</details>';
        return h.replace(/\bde le /g, 'du ').replace(/\bà le /g, 'au ');
    }

    window.productFamilyExplainer = build;
    window.productFamilyOf = familyOf;

    // Injection en tête de fiche, après le rendu de TOUTES les surcouches
    var _wait = setInterval(function () {
        if (typeof renderProductSheet !== 'function') return;
        clearInterval(_wait);
        var _prev = renderProductSheet;
        renderProductSheet = function (container, state) {
            _prev(container, state);
            var p = state && state.currentProduct;
            if (!p) return;
            setTimeout(function () {
                if (container.querySelector('[data-family-explainer]')) return;
                var html = build(p);
                var head = container.querySelector('.fiche-header');
                if (!html || !head) return;
                var div = document.createElement('div');
                div.innerHTML = html;
                head.parentNode.insertBefore(div.firstElementChild, head.nextSibling);
            }, 0);
        };
    }, 100);
    setTimeout(function () { clearInterval(_wait); }, 8000);
})();
