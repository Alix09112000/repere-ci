/* Ouverture d'une session d'administration, partagée par les deux pages.
   Le serveur échange la clé (et le code à 6 chiffres s'il est en place) contre un jeton
   de 8 h : c'est lui que l'onglet garde, pas la clé. Un serveur qui ne connaît pas
   encore les sessions répond 404 : la clé sert alors comme avant. */
'use strict';
const SessionAdmin = (() => {
  const API = 'https://api-production-0a0674ae.up.railway.app';
  const MESSAGES = { 403: 'Clé ou code incorrect.', 429: 'Trop d’essais. Réessayez dans 15 minutes.', 503: 'Administration fermée sur le serveur.' };
  async function ouvrir(cle, code) {
    let r;
    try {
      r = await fetch(API + '/admin/session', { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cle, code: code || null }) });
    } catch (e) { throw new Error('Le serveur ne répond pas. Réessayez.'); }
    if (r.status === 404 || r.status === 405) return { jeton: cle };
    if (!r.ok) throw new Error(MESSAGES[r.status] || 'Le serveur ne répond pas. Réessayez.');
    const d = await r.json();
    if (!d.code_requis && !/^adm_/.test(d.session || '')) throw new Error('Réponse inattendue du serveur.');
    return d.code_requis ? { code_requis: true } : { jeton: d.session };
  }
  function fermer(jeton) {
    if (/^adm_/.test(jeton || '')) fetch(API + '/admin/session', { method: 'DELETE', headers: { 'X-Admin-Key': jeton }, keepalive: true }).catch(() => {});
  }
  /* champs : { cle, code, zoneCode, erreur } ; rend le jeton, ou null s'il faut encore quelque chose. */
  async function entrer(champs) {
    const cle = champs.cle.value.trim();
    if (!cle) return null;
    champs.erreur.hidden = true;
    try {
      const s = await ouvrir(cle, champs.code.value.trim());
      if (s.code_requis) { champs.zoneCode.hidden = false; champs.code.focus(); return null; }
      champs.cle.value = champs.code.value = ''; champs.zoneCode.hidden = true;
      return s.jeton;
    } catch (e) { champs.code.value = ''; champs.erreur.textContent = e.message; champs.erreur.hidden = false; return null; }
  }
  return { entrer, fermer };
})();
