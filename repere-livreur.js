/* Page du livreur : les arrêts dans l'ordre, un gros bouton pour se faire
   guider, et « C'est livré » pour passer au suivant.

   Les arrêts viennent de l'adresse, après le « # » : jamais envoyés au serveur.
     {t: titre, d: [nom, lat, lng], m: 'moto'|'voiture',
      s: [[nom, commune, lat, lng, arrivée en minutes depuis minuit, précis 0|1], …]}
   L'avancement reste sur le téléphone. Pas de carte ici : la page pèse peu et
   s'ouvre avec un réseau faible ; le guidage se fait dans RepèreMaps. */
'use strict';
(function () {
  const $ = (i) => document.getElementById(i);
  const mot = (v, n) => String(v == null ? '' : v).slice(0, n || 60);
  const bon = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && la > 3 && la < 28 && lo > -26 && lo < 17;
  function lire() {
    try {
      const b = atob(location.hash.slice(1).replace(/^d=/, '').replace(/-/g, '+').replace(/_/g, '/'));
      const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
      return { titre: mot(j.t, 80), mode: j.m === 'voiture' ? 'voiture' : 'moto', depot: Array.isArray(j.d) && bon(+j.d[1], +j.d[2]) ? { nom: mot(j.d[0]), lat: +j.d[1], lng: +j.d[2] } : null,
        arrets: (Array.isArray(j.s) ? j.s : []).filter((x) => Array.isArray(x) && bon(+x[2], +x[3])).slice(0, 25)
          .map((x) => ({ nom: mot(x[0]), commune: mot(x[1]), lat: +x[2], lng: +x[3], arrivee: Number.isFinite(+x[4]) ? +x[4] : null, precis: !!x[5] })) };
    } catch (e) { return { titre: '', mode: 'moto', depot: null, arrets: [] }; }
  }
  const T = lire(), n = T.arrets.length;

  // Une tournée = une adresse : deux tournées différentes ne se mélangent pas.
  let h = 0; for (const c of location.hash) h = (h * 31 + c.charCodeAt(0)) | 0;
  const CLE = 'repere-livreur-' + (h >>> 0).toString(36);
  let faits = {};   // rang → [état, heure]
  try { const g = JSON.parse(localStorage.getItem(CLE)); if (g && typeof g === 'object') faits = g; } catch (e) { /* rien gardé */ }
  const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(faits)); } catch (e) { /* stockage refusé : la page marche quand même */ } };

  const deux = (x) => String(x).padStart(2, '0');
  const heure = (m) => Math.floor(m / 60) % 24 + ' h ' + deux(Math.round(m) % 60);
  const maintenant = () => { const d = new Date(); return d.getHours() + ' h ' + deux(d.getMinutes()); };
  const guider = (a) => './?vers=' + encodeURIComponent(a.lat + ',' + a.lng + ',' + a.nom.replace(/,/g, ' ')) + '&mode=' + T.mode;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  function noter(i, etat) {
    if (etat) faits[i] = [etat, maintenant()]; else delete faits[i];
    garder(); dessiner();
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  function dessiner() {
    const suivant = T.arrets.findIndex((_, i) => !faits[i]);
    const livres = T.arrets.filter((_, i) => faits[i] && faits[i][0] === 'livre').length, vus = T.arrets.filter((_, i) => faits[i]).length;
    $('titre').textContent = T.titre || 'Ma tournée';
    $('vide').hidden = n > 0; $('toute').hidden = !n; $('barre').hidden = !n;
    $('avance').textContent = !n ? '' : vus ? vus + ' sur ' + n + (vus > 1 ? ' faits' : ' fait') : n + (n > 1 ? ' arrêts' : ' arrêt') + ' à faire';
    $('barreFaite').style.width = (n ? vus / n * 100 : 0) + '%';
    $('prochain').hidden = suivant < 0; $('fini').hidden = !n || suivant >= 0;
    if (suivant >= 0) {
      const a = T.arrets[suivant];
      $('pRang').textContent = 'Arrêt ' + (suivant + 1) + ' sur ' + n;
      $('pNom').textContent = a.nom;
      $('pDetail').textContent = [a.commune, a.arrivee === null ? '' : 'prévu vers ' + heure(a.arrivee), a.precis ? '' : 'position à confirmer'].filter(Boolean).join(' · ');
      $('pAller').href = guider(a);
      $('pLivre').onclick = () => noter(suivant, 'livre');
      $('pAbsent').onclick = () => noter(suivant, 'absent');
    } else if (n) {
      const absents = n - livres;
      $('finiTexte').textContent = livres + (livres > 1 ? ' arrêts livrés' : ' arrêt livré') + (absents ? ', ' + absents + (absents > 1 ? ' clients absents' : ' client absent') : '') + '.';
      $('bilan').href = 'https://wa.me/?text=' + encodeURIComponent('Bilan : ' + (T.titre || 'tournée') + '\n' + T.arrets.map((a, i) => (i + 1) + '. ' + a.nom + ' : ' + (faits[i][0] === 'livre' ? 'livré' : 'absent') + ' à ' + faits[i][1]).join('\n'));
      $('retour').hidden = !T.depot; if (T.depot) $('retour').href = guider(T.depot);
    }
    $('liste').replaceChildren(...T.arrets.map((a, i) => {
      const f = faits[i], li = el('li', f ? f[0] : i === suivant ? 'ici' : ''), lien = el('a', '', a.nom);
      lien.href = guider(a);
      lien.append(el('small', '', f ? (f[0] === 'livre' ? 'Livré à ' : 'Absent à ') + f[1] : a.commune));
      li.append(el('b', '', i + 1), lien);
      if (f) { const b = el('button', '', 'Annuler'); b.type = 'button'; b.setAttribute('aria-label', 'Annuler pour ' + a.nom); b.onclick = () => noter(i, null); li.append(b); }
      else li.append(el('time', '', a.arrivee === null ? '' : heure(a.arrivee)));
      return li;
    }));
    $('note').textContent = n ? 'Les heures sont estimées sans les embouteillages. Touchez un arrêt pour y aller directement.' : '';
  }
  dessiner();
  addEventListener('hashchange', () => location.reload());
  // Retour du guidage : la page peut sortir du cache du navigateur.
  addEventListener('pageshow', (e) => { if (e.persisted) dessiner(); });
})();
