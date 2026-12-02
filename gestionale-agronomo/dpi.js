/* Disciplinari di Produzione Integrata Regione Piemonte 2026 (Pesco, Albicocco, Nocciolo): sostanze attive ammesse per avversità e limiti d'uso.
   Dati normativi pubblici trascritti dalle schede "difesa" e "diserbo" (nessun dato personale). Sono un AIUTO ai controlli: fa fede il disciplinare.
   Modulo puro (UMD), testabile con Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DPI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /* sostanze attive: chiave -> { l: nome, re: riconoscimento nel testo "sostanza attiva" del prodotto, lim: max interventi/anno (colonna (1)), ibe: gruppo IBE (max 2/anno complessivi) } */
  const SA = {
    rame: { l: 'prodotti rameici', re: /\brame\b|ossicloruro|idrossido di rame|solfato (tribasico )?di rame|poltiglia|rameic/ },
    micro: { l: 'prodotti microbiologici', re: /bacillus|thuringiensis|beauveria|trichoderma|microbiolog|ampelomyces|aureobasidium|coniothyrium|streptomyces|metarhizium|isaria/ },
    zolfo: { l: 'zolfo', re: /\bzolfo|sulphur|\bsolfo\b/ },
    poli: { l: 'polisolfuro di calcio', re: /polisolfuro/ },
    ziram: { l: 'ziram', re: /ziram/, lim: 1 },
    captano: { l: 'captano', re: /captano/, lim: { Albicocco: 2 } },
    trifl: { l: 'trifloxystrobin', re: /trifloxystrobin/ },
    dodina: { l: 'dodina', re: /dodina/ },
    difeno: { l: 'difenoconazolo', re: /difenoconazol/, ibe: 1 },
    tebuco: { l: 'tebuconazolo', re: /tebuconazol/, ibe: 1 },
    mefen: { l: 'mefentrifluconazolo', re: /mefentrifluconazol/, ibe: 1 },
    penco: { l: 'penconazolo', re: /penconazol/, ibe: 1 },
    tetra: { l: 'tetraconazolo', re: /tetraconazol/, ibe: 1 },
    arancio: { l: 'olio di arancio dolce', re: /arancio/ },
    bupir: { l: 'bupirimate', re: /bupirimate/ },
    fluopy: { l: 'fluopyram', re: /fluopyram/, lim: 1 },
    fluxa: { l: 'fluxapyroxad', re: /fluxapyroxad/ },
    penthio: { l: 'penthiopyrad', re: /penthiopyrad/, lim: 1 },
    boscalid: { l: 'boscalid', re: /boscalid/ },
    pyraclo: { l: 'pyraclostrobin', re: /pyraclostrobin/ },
    ciflu: { l: 'ciflufenamid', re: /ciflufenamid/ },
    mandes: { l: 'mandestrobin', re: /mandestrobin/ },
    ditia: { l: 'ditianon', re: /ditianon/ },
    bicarb: { l: 'bicarbonato di potassio', re: /bicarbonato/ },
    lupino: { l: 'estratto di semi di lupino dolce', re: /lupino/ },
    isofet: { l: 'isofetamid', re: /isofetamid/ },
    pirimet: { l: 'pirimetanil', re: /pirimetanil/ },
    ciprod: { l: 'ciprodinil', re: /ciprodinil/ },
    fludio: { l: 'fludioxonil', re: /fludioxonil/ },
    fenex: { l: 'fenexamide', re: /fenexamide|fenesamide/ },
    fosfo: { l: 'fosfonato di potassio', re: /fosfonat|fosfit/, lim: 4 },
    acetam: { l: 'acetamiprid', re: /acetamiprid/, lim: { Pesco: 2, Albicocco: 1 } },
    pirimic: { l: 'pirimicarb', re: /pirimicarb/, lim: 1 },
    flonic: { l: 'flonicamid', re: /flonicamid/, lim: 2 },
    azadi: { l: 'azadiractina', re: /azadirac/ },
    tauflu: { l: 'tau-fluvalinate', re: /fluvalinate/, lim: 2 },
    piretr: { l: 'piretrine pure', re: /piretrin/ },
    sali: { l: 'sali potassici di acidi grassi', re: /sali potassic|acidi grassi/ },
    olio: { l: 'olio minerale', re: /olio (minerale|bianco|di paraffina)|paraffin/ },
    pirip: { l: 'piriproxifen', re: /piriproxifen|pyriproxyfen/, lim: 1 },
    malto: { l: 'maltodestrina', re: /maltodestrin/ },
    delta: { l: 'deltametrina', re: /deltametrin/, lim: { Pesco: 3, Albicocco: 2, Nocciolo: 3 } },
    lambda: { l: 'lambda-cialotrina', re: /lambda.?cialotrin|lambda.?cyhalothrin/, lim: 1 },
    etofen: { l: 'etofenprox', re: /etofenprox/, lim: { Pesco: 2, Albicocco: 1, Nocciolo: 1 } },
    spinos: { l: 'spinosad', re: /spinosad/, lim: 3 },
    cloran: { l: 'clorantraniliprole', re: /clorantraniliprol|chlorantraniliprol/, lim: 2 },
    emame: { l: 'emamectina benzoato', re: /emamectin/, lim: 2 },
    tebufe: { l: 'tebufenozide', re: /tebufenozide/, lim: 2 },
    fenpir: { l: 'fenpiroximate', re: /fenpiroximate/ },
    tebufp: { l: 'tebufenpirad', re: /tebufenpirad/, lim: 1 },
    cyflu: { l: 'cyflumetofen', re: /cyflumetofen/, lim: 1 },
    acequi: { l: 'acequinocil', re: /acequinocil/, lim: 1 },
    esfen: { l: 'esfenvalerate', re: /esfenvalerate/ },
  };
  const IBE_MAX = 2;
  const s = (x) => x.split(' ');

  /* difesa: per coltura, per avversità: sa = sostanze ammesse, max = interventi/anno contro quell'avversità, nota = vincoli del disciplinare */
  const DIFESA = {
    Pesco: {
      'Bolla del pesco': { sa: s('rame poli zolfo ziram captano trifl dodina difeno tebuco mefen'), nota: 'Rame in vegetazione max 4 interventi/anno. Tra ziram e captano max 4 trattamenti. Tebuconazolo solo in miscela con zolfo o trifloxystrobin; trifloxystrobin solo in miscela con tebuconazolo.' },
      'Corineo': { sa: s('rame dodina captano ziram'), nota: 'Rame in vegetazione max 4 interventi/anno. Tra ziram e captano max 4 trattamenti.' },
      'Mal bianco': { sa: s('zolfo arancio poli bupir mefen penco tetra tebuco difeno fluopy fluxa penthio boscalid trifl pyraclo ciflu'), nota: 'Boscalid solo in miscela con pyraclostrobin; fluopyram e trifloxystrobin solo in miscela con tebuconazolo.' },
      'Cancri rameali': { sa: s('rame micro mandes ditia mefen difeno captano'), nota: 'Ditianon: interventi in post raccolta.' },
      'Monilia': { sa: s('bicarb micro zolfo lupino poli dodina mefen penco tebuco difeno fluopy penthio isofet boscalid trifl mandes pyraclo pirimet ciprod fludio fenex'), max: 5, nota: 'Max 5 interventi/anno contro la monilia (bicarbonato, microbiologici, zolfo, lupino e polisolfuro non contano). Pre-raccolta: un trattamento 7-10 giorni prima della raccolta su varietà suscettibili.' },
      'Nerume': { sa: s('pyraclo bicarb zolfo') },
      'Cancro batterico delle drupacee': { sa: s('rame micro'), nota: 'Solo se la malattia è accertata: max 4 interventi a 8-10 giorni in caduta foglie, uno dopo la potatura o a ingrossamento gemme. Rame max 4 in vegetazione.' },
      'Afide verde': { sa: s('acetam pirimic flonic azadi tauflu piretr sali micro'), nota: 'Soglia: 3% germogli infestati in pre-fioritura (10% dopo fioritura; nettarine 3%). Pirimicarb: sospendere 30 giorni dalla raccolta. Flonicamid solo per afide verde.' },
      'Afide sigaraio': { sa: s('acetam pirimic azadi tauflu piretr sali micro') },
      'Afide farinoso': { sa: s('sali piretr acetam azadi pirimic'), nota: 'Soglia: presenza. Intervento localizzato sulle piante colpite.' },
      'Cocciniglia di San José': { sa: s('olio pirip malto'), nota: 'Soglia: presenza. Forme svernanti e neanidi estive.' },
      'Cocciniglia bianca': { sa: s('olio pirip malto') },
      'Cocciniglia cotonosa': { sa: s('malto') },
      'Tripidi': { sa: s('delta lambda tauflu etofen spinos micro azadi sali'), max: 2, nota: 'Max 2 interventi in primavera, più uno contro il tripide estivo.' },
      'Anarsia': { sa: s('acetam etofen tauflu spinos cloran emame tebufe'), nota: 'Soglia: 7 catture/trappola/settimana o 10 in due settimane. Si raccomanda la confusione sessuale.' },
      'Cidia (Cydia molesta)': { sa: s('micro acetam etofen spinos cloran emame tebufe'), nota: 'Soglia: 10 catture/trappola/settimana dal 2° volo.' },
      'Eulia': { sa: s('cloran delta') },
      'Miridi': { sa: s('acetam etofen'), max: 1, nota: 'Max 1 trattamento/anno contro i miridi.' },
      'Orgia': { sa: s('malto') },
      'Cicaline': { sa: s('acetam etofen lambda'), nota: 'Non trattare in prefioritura; sfalciare le fioriture prima del trattamento.' },
      'Cimice asiatica': { sa: s('sali acetam tebufe tauflu piretr delta lambda etofen') },
      'Ragnetto rosso': { sa: s('fenpir tebufp cyflu acequi malto'), nota: 'Max 2 trattamenti/anno con sostanze di sintesi. Soglia: 60% di foglie occupate. Cyflumetofen: 1 trattamento ogni 2 anni.' },
      'Eriofide': { sa: s('malto') },
      'Mosca della frutta': { sa: s('acetam esfen delta'), nota: 'Esfenvalerate/deltametrina solo come esca Attract and Kill.' },
      'Popillia japonica': { sa: s('delta piretr acetam cloran') },
      'Forficule': { sa: s('lambda spinos'), max: 2, nota: 'Ammessi 2 interventi sull\'avversità.' },
    },
    Albicocco: {
      'Monilia': { sa: s('bicarb lupino poli zolfo micro difeno tebuco mefen fluopy penthio boscalid isofet pirimet ciprod fludio fenex mandes pyraclo trifl'), max: 5, nota: 'Max 5 interventi/anno contro la monilia (bicarbonato, lupino, polisolfuro, zolfo e microbiologici non contano). Meglio trattare in pre-fioritura; limitare la pre-raccolta alle cv più suscettibili.' },
      'Corineo': { sa: s('captano rame'), nota: 'Captano max 2/anno. Rame in vegetazione max 4 interventi/anno. Intervenire a caduta foglie.' },
      'Mal bianco': { sa: s('zolfo poli arancio ciflu bupir fluxa fluopy penthio boscalid pyraclo trifl mefen tebuco difeno') },
      'Nerume': { sa: s('zolfo rame pyraclo bicarb'), nota: 'Rame in vegetazione max 4 interventi/anno.' },
      'Apiognomonia': { sa: s('zolfo mefen'), nota: 'Rischio da rilascio ascospore (aprile-maggio); gli IBE usati contro monilia e oidio in post fioritura sono efficaci anche su questa avversità.' },
      'Batteriosi': { sa: s('rame micro'), nota: 'Rame in vegetazione max 4 interventi/anno.' },
      'Anarsia': { sa: s('etofen spinos cloran emame tebufe acetam'), nota: 'Soglia: 7 catture/trappola/settimana o 10 in due settimane.' },
      'Cocciniglia di San José': { sa: s('olio pirip malto'), nota: 'Intervenire a ingrossamento gemme. Piriproxifen solo prima della fioritura.' },
      'Tignola dei fruttiferi': { sa: s('cloran'), nota: 'Clorantraniliprole autorizzato solo contro Cheimatobia.' },
      'Falena brumale': { sa: s('cloran'), nota: 'Clorantraniliprole autorizzato solo contro Cheimatobia.' },
      'Tortrice delle gemme': { sa: s('cloran'), nota: 'Clorantraniliprole autorizzato solo contro Cheimatobia.' },
      'Cidia (Cydia molesta)': { sa: s('etofen emame tebufe spinos cloran micro') },
      'Cocciniglia cotonosa': { sa: s('malto') },
      'Cocciniglia del corniolo': { sa: s('olio malto') },
      'Eulia': { sa: s('cloran') },
      'Afide farinoso': { sa: s('sali azadi pirimic tauflu piretr acetam'), max: 1, nota: 'Max 1 intervento/anno contro l\'afide farinoso (sali potassici e azadiractina non contano).' },
      'Forficula': { sa: s('lambda spinos') },
      'Drosophila suzukii': { sa: s('delta acetam'), nota: 'Deltametrina solo come esca Attract and Kill.' },
      'Acari': { sa: s('cyflu malto'), nota: 'Cyflumetofen: 1 trattamento ogni 2 anni.' },
      'Cimice asiatica': { sa: s('delta tauflu piretr etofen acetam tebufe sali') },
      'Popillia japonica': { sa: s('delta piretr acetam cloran') },
    },
    Nocciolo: {
      'Gleosporiosi': { sa: s('micro') },
      'Mal dello stacco e malattie del legno': { sa: s('rame'), nota: 'Rame: max 12 kg/ha di s.a. nel triennio 2025-2027 e non più di 5 kg/ha in un anno. Proteggere i tagli ampi con mastici addizionati con fungicidi.' },
      'Oidio': { sa: s('zolfo') },
      'Nuovo oidio': { sa: s('lupino') },
      'Necrosi grigia': { sa: s('fosfo micro'), nota: 'Fosfonato di potassio: max 4 interventi/anno.' },
      'Moniliosi': { sa: s('micro lupino') },
      'Cancro batterico (moria)': { sa: s('rame'), nota: 'Attacco grave: 2 trattamenti autunnali + 1-2 alla ripresa; attacco lieve: 1 a caduta foglie + 1 alla ripresa. Rame max 5 kg/ha/anno (12 kg nel triennio).' },
      'Necrosi batterica': { sa: s('rame micro'), nota: 'Rame max 5 kg/ha/anno (12 kg nel triennio).' },
      'Acaro delle gemme (eriofide)': { sa: s('zolfo olio sali'), nota: 'Soglia: 15% di gemme infestate; trattare alla massima migrazione. Olio minerale in miscela con zolfo: non oltre lo stadio di gemma gonfia.' },
      'Acari': { sa: s('sali malto acequi') },
      'Cocciniglia': { sa: s('olio malto sali'), nota: 'Soglia: scudetti sui campioni di legno prelevati in inverno.' },
      'Balanino': { sa: s('etofen delta'), max: 2, nota: 'Max 2 trattamenti/anno. Soglia: 2 individui/pianta su 5 piante/ha (frappage).' },
      'Cimici': { sa: s('lambda etofen piretr'), nota: 'Soglia indicativa: 2 individui/pianta (frappage, maggio-luglio).' },
      'Cimice asiatica': { sa: s('delta etofen lambda piretr sali'), nota: 'Non intervenire prima del 15 aprile.' },
      'Ifantria americana': { sa: s('micro') },
      'Popillia japonica': { sa: s('delta') },
    },
  };

  /* diserbo: sostanze ammesse per coltura, con max interventi/anno e note. cand = sostanza candidata alla sostituzione (max 1 intervento/anno in tutto) */
  const DIS = {
    glifo: { l: 'glifosate', re: /glifosat|glyphosat/ },
    pelarg: { l: 'acido pelargonico', re: /pelargonic/ },
    carfe: { l: 'carfentrazone etile', re: /carfentrazon/, lim: 2 },
    pirafl: { l: 'piraflufen etile', re: /piraflufen/, lim: 2 },
    fluroxy: { l: 'fluroxypir', re: /fluroxip|fluroxyp/, lim: 1 },
    d24: { l: '2,4 D', re: /2[,.]?4[ -]?d\b|2,4-d/ },
    quiza: { l: 'quizalofop-p-etile', re: /quizalofop/ },
    propaq: { l: 'propaquizafop', re: /propaquizafop/ },
    fluaz: { l: 'fluazifop-p-butile', re: /fluazifop/ },
    clet: { l: 'cletodim', re: /cletodim|clethodim/ },
    flazas: { l: 'flazasulfuron', re: /flazasulfuron/, lim: 1 },
    isoxa: { l: 'isoxaben', re: /isoxaben/ },
    pendi: { l: 'pendimetalin', re: /pendimetalin/, cand: 1 },
    diflu: { l: 'diflufenican', re: /diflufenican/, cand: 1 },
    oxifl: { l: 'oxifluorfen', re: /oxifluorfen/, cand: 1 },
    napro: { l: 'napropamide', re: /napropamide/ },
    cloma: { l: 'clomazone', re: /clomazone/ },
    naa: { l: 'NAA (spollonante)', re: /\bnaa\b|naftilacetic/, lim: 1 },
  };
  const DISERBO = {
    Pesco: { ok: s('glifo pelarg carfe pirafl fluroxy d24 quiza propaq fluaz clet flazas isoxa pendi diflu oxifl napro cloma'), nota: 'Frutteto: niente interventi chimici nell\'interfila, diserbo solo in banda sulla fila (max 30% della superficie). Glifosate max 9 l/ha/anno (6 se si usano anche residuali) di formulato a 360 g/l, riferiti alla superficie trattabile. Sostanze candidate alla sostituzione (pendimetalin, diflufenican, oxifluorfen): max 1 intervento/anno in tutto. 2,4 D solo da solo.' },
    Albicocco: { ok: s('glifo pelarg carfe pirafl fluroxy d24 quiza propaq fluaz clet flazas isoxa pendi diflu oxifl napro cloma'), nota: 'Frutteto: niente interventi chimici nell\'interfila, diserbo solo in banda sulla fila (max 30% della superficie). Glifosate max 9 l/ha/anno (6 se si usano anche residuali) di formulato a 360 g/l. Sostanze candidate alla sostituzione (pendimetalin, diflufenican, oxifluorfen): max 1 intervento/anno in tutto. 2,4 D solo da solo.' },
    Nocciolo: { ok: s('glifo pelarg carfe pirafl fluroxy d24 quiza propaq fluaz clet flazas pendi oxifl cloma naa'), nota: 'Niente interventi chimici nell\'interfila, diserbo solo in banda sulla fila (max 30%). 1 solo intervento chimico in pre-raccolta sull\'intera superficie. Glifosate max 9 l/ha/anno (6 con residuali) di formulato a 360 g/l. Pendimetalin e oxifluorfen (candidate alla sostituzione): max 1 intervento/anno in tutto. 2,4 D solo in miscela, 1 intervento/anno in produzione.' },
  };
  const GLIFO_L_HA = 9;

  const COLTURA = [[/pesc|nettarin|percoc/i, 'Pesco'], [/albicoc/i, 'Albicocco'], [/nocciol/i, 'Nocciolo']];
  const colturaDi = (txt) => { const t = String(txt || ''); const m = COLTURA.find(([re]) => re.test(t)); return m ? m[1] : null; };
  const isDis = (avv) => /^infestanti/i.test(String(avv || ''));
  const riconosci = (tab, testo) => { const t = String(testo || '').toLowerCase(); return Object.keys(tab).filter((k) => tab[k].re ? tab[k].re.test(t) : false); };
  const saDi = (testo) => riconosci(SA, testo);
  const disDi = (testo) => riconosci(DIS, testo);
  const lista = (tab, keys) => keys.map((k) => tab[k].l).join(', ');

  /* testo di aiuto per il form del trattamento */
  function aiuto(coltura, avv) {
    if (isDis(avv)) { const d = DISERBO[coltura]; return d ? 'Diserbo ' + coltura + ' (DPI 2026): ammessi ' + lista(DIS, d.ok) + '. ' + d.nota : ''; }
    const d = DIFESA[coltura] && DIFESA[coltura][avv];
    if (!d) return '';
    return 'DPI 2026 ' + coltura + ' – ammessi: ' + lista(SA, d.sa) + (d.max ? '. Max ' + d.max + ' interventi/anno' : '') + (d.nota ? '. ' + d.nota.replace(/\.$/, '') : '') + '.' + (d.sa.some((k) => SA[k].ibe) ? ' IBE max 2/anno in tutto.' : '');
  }

  /* controlli sui trattamenti: ritorna [{ t: <record>, msg, f }] (f = campo del form da correggere) */
  function controlla(d) {
    const out = [], campi = d.campi || [], prodotti = d.prodotti || [];
    const sorted = (d.trattamenti || []).slice().sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) || String(a.id || '').localeCompare(String(b.id || '')));
    const cont = {}; /* campo|anno|chiave -> n progressivo */
    const inc = (k) => (cont[k] = (cont[k] || 0) + 1);
    for (const t of sorted) {
      const c = campi.find((x) => x.idc === t.campo), col = c && colturaDi(c.coltura), p = prodotti.find((x) => x.nome === t.prodotto);
      if (!col || !has(t.avversita) || !t.data) continue;
      const anno = String(t.data).slice(0, 4), base = t.campo + '|' + anno + '|';
      const sa = p ? saDi(p.sostanza) : [];
      if (isDis(t.avversita)) {
        const dd = DISERBO[col], ds = p ? disDi(p.sostanza) : [];
        if (!p || !has(p.sostanza)) continue;
        const fuori = ds.filter((k) => !dd.ok.includes(k));
        if (fuori.length) out.push({ t, f: 'prodotto', msg: 'Diserbo ' + col + ': ' + lista(DIS, fuori) + ' non ammesso dal DPI 2026' });
        for (const k of ds.filter((k) => dd.ok.includes(k))) {
          const n = inc(base + 'd:' + k), lim = DIS[k].lim;
          if (lim && n > lim) out.push({ t, f: 'prodotto', msg: DIS[k].l + ': ' + n + '° intervento nel ' + anno + ', il disciplinare ne ammette ' + lim + '/anno' });
          if (DIS[k].cand) { const nc = inc(base + 'cand'); if (nc > 1) out.push({ t, f: 'prodotto', msg: 'Sostanze candidate alla sostituzione (pendimetalin/diflufenican/oxifluorfen): ' + nc + '° intervento nel ' + anno + ', ne è ammesso 1/anno' }); }
        }
        if (ds.includes('glifo') && p.unita === 'l' && +t.doseHa > 0) { const tot = (cont[base + 'glifoL'] = (cont[base + 'glifoL'] || 0) + (+t.doseHa)); if (tot > GLIFO_L_HA + 1e-9) out.push({ t, f: 'doseHa', msg: 'Glifosate: ' + Math.round(tot * 100) / 100 + ' l/ha di formulato nel ' + anno + ', massimo ' + GLIFO_L_HA + ' l/ha/anno (a 360 g/l; 6 se si usano anche residuali)' }); }
        continue;
      }
      const dif = DIFESA[col], avvCols = Object.keys(DIFESA).filter((k) => DIFESA[k][t.avversita]);
      const sc = dif[t.avversita];
      if (!sc) { if (avvCols.length && !/carenza|altro|fitoregolator/i.test(t.avversita)) out.push({ t, f: 'avversita', msg: '«' + t.avversita + '» non è tra le avversità del DPI 2026 per ' + col }); continue; }
      if (sa.length && p && has(p.sostanza)) {
        const ok = sa.some((k) => sc.sa.includes(k));
        if (!ok) out.push({ t, f: 'prodotto', msg: lista(SA, sa) + ' non ammessa dal DPI 2026 contro «' + t.avversita + '» su ' + col + ' (ammesse: ' + lista(SA, sc.sa) + ')' });
      }
      /* limiti per sostanza attiva (all'anno, indipendentemente dall'avversità) */
      for (const k of sa) {
        const n = inc(base + 's:' + k), L0 = SA[k].lim, lim = L0 && typeof L0 === 'object' ? L0[col] : L0;
        if (lim && n > lim) out.push({ t, f: 'prodotto', msg: SA[k].l + ': ' + n + '° trattamento nel ' + anno + ', il disciplinare ne ammette ' + lim + '/anno (' + col + ')' });
      }
      if (sa.some((k) => SA[k].ibe)) { const n = inc(base + 'ibe'); if (n > IBE_MAX) out.push({ t, f: 'prodotto', msg: 'IBE: ' + n + '° trattamento nel ' + anno + ', ne sono ammessi ' + IBE_MAX + '/anno in tutto (miscele comprese)' }); }
      if (sa.includes('ziram') || sa.includes('captano')) { const n = inc(base + 'zc'); if (col === 'Pesco' && n > 4) out.push({ t, f: 'prodotto', msg: 'Ziram + captano: ' + n + '° trattamento nel ' + anno + ', massimo 4 (pesco)' }); }
      if (sa.includes('rame') && !/riposo|rigonfiamento|caduta foglie|bbch 0[0-3]\b|bbch 9[3-5]/i.test(t.fase || '')) { const n = inc(base + 'rame'); if (n > 4) out.push({ t, f: 'prodotto', msg: 'Rame in vegetazione: ' + n + '° intervento nel ' + anno + ', ne sono ammessi al massimo 4 (verifica anche i 5 kg/ha/anno di rame metallo)' }); }
      if (sc.max) {
        const esenti = t.avversita === 'Monilia' ? ['bicarb', 'lupino', 'poli', 'zolfo', 'micro'] : t.avversita === 'Afide farinoso' ? ['sali', 'azadi'] : [];
        if (!sa.length || !sa.every((k) => esenti.includes(k))) { const n = inc(base + 'a:' + t.avversita); if (n > sc.max) out.push({ t, f: 'avversita', msg: t.avversita + ': ' + n + '° intervento nel ' + anno + ', il disciplinare ne ammette ' + sc.max + '/anno' }); }
      }
    }
    return out;
  }
  const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';

  return { SA, DIS, DIFESA, DISERBO, colturaDi, saDi, disDi, aiuto, controlla, IBE_MAX, colture: Object.keys(DIFESA) };
});
