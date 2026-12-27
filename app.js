/* BelloGes v0.4 — gestion commerciale hors ligne (PWA, JavaScript sans framework)
 * Données : journal d'événements append-only, un fichier .jsonl par poste,
 * dans un dossier choisi (local ou Google Drive) ou dans le stockage du navigateur.
 * L'état de l'application = rejeu de tous les journaux fusionnés.
 */
'use strict';

/* ======================= Utilitaires ======================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
const r3 = n => Math.round((Number(n) || 0) * 1000 + Number.EPSILON) / 1000;
const fmt = n => r3(n).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const num = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(x) ? 0 : x; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const today = () => new Date().toISOString().slice(0, 10);
const fdate = d => d ? d.slice(0, 10).split('-').reverse().join('/') : '';
const fdt = d => d ? new Date(d).toLocaleString('fr-FR') : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function sha256(txt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function toast(msg) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 2600); }
function download(name, content, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
function csv(rows) { return '\ufeff' + rows.map(r => r.map(c => { const s = String(c ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n'); }

/* Montant en lettres (français) */
function nToWords(n) {
  const u = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const t = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
  const b100 = n => {
    if (n < 20) return u[n];
    const d = Math.floor(n / 10), r = n % 10;
    if (d === 7 || d === 9) return t[d] + (d === 7 && r === 1 ? ' et ' : '-') + u[10 + r];
    let s = t[d];
    if (r === 1 && d !== 8) s += ' et un'; else if (r > 0) s += '-' + u[r]; else if (d === 8) s += 's';
    return s;
  };
  const b1000 = (n, inv) => {
    const c = Math.floor(n / 100), r = n % 100; let s = '';
    if (c > 0) { s = c === 1 ? 'cent' : u[c] + ' cent'; if (r === 0 && c > 1 && !inv) s += 's'; }
    if (r > 0) s += (s ? ' ' : '') + b100(r);
    if (inv && s.endsWith('quatre-vingts')) s = s.slice(0, -1);
    return s;
  };
  if (n === 0) return 'zéro';
  const mil = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), rest = n % 1000; let s = '';
  if (mil) s += (mil === 1 ? 'un million' : b1000(mil) + ' millions') + ' ';
  if (th) s += (th === 1 ? 'mille' : b1000(th, true) + ' mille') + ' ';
  if (rest) s += b1000(rest);
  return s.trim();
}
function amountWords(x) {
  x = r3(x); let d = Math.floor(x + 1e-9), m = Math.round((x - d) * 1000);
  if (m === 1000) { d++; m = 0; }
  const s = nToWords(d) + ' dinar' + (d > 1 ? 's' : '') + (m ? ' et ' + nToWords(m) + ' millime' + (m > 1 ? 's' : '') : '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ======================= Traduction FR / AR ======================= */
const AR = {
  'Accueil': 'الرئيسية', 'Tableau de bord': 'لوحة القيادة', 'Ventes': 'المبيعات', 'Devis': 'عروض الأسعار', 'Factures': 'الفواتير',
  'Règlements clients': 'تسديدات الحرفاء', 'Clients': 'الحرفاء', 'Stock': 'المخزون', 'Articles': 'المنتجات', 'Administration': 'الإدارة',
  'Paramètres': 'الإعدادات', "Journal d'audit": 'سجل العمليات', 'Déconnexion': 'خروج', 'Rechercher': 'بحث', 'Aide': 'مساعدة',
  'Nouveau client': 'حريف جديد', 'Nouvel article': 'منتج جديد', 'Nouvelle facture': 'فاتورة جديدة', 'Nouveau devis': 'عرض سعر جديد',
  'Enregistrer': 'حفظ', 'Valider': 'مصادقة', 'Imprimer / PDF': 'طباعة / PDF', 'Retour': 'رجوع', 'Supprimer': 'حذف', 'Exporter CSV': 'تصدير CSV',
  'Brouillon': 'مسودة', 'Validé': 'مصادق', 'Converti': 'محوّل', 'Payée': 'خالصة', 'Synchronisé': 'متزامن', 'Nom': 'الاسم', 'Ville': 'المدينة',
  'Téléphone': 'الهاتف', 'Matricule fiscal': 'المعرف الجبائي', 'Solde': 'الرصيد', 'Désignation': 'التسمية', 'Référence': 'المرجع',
  'Prix de vente HT': 'سعر البيع دون أداءات', 'Total TTC': 'المجموع باعتبار الأداءات', 'Total HT': 'المجموع دون أداءات', 'Date': 'التاريخ',
  'Client': 'الحريف', 'Statut': 'الحالة', 'N°': 'رقم', 'Chiffre d\'affaires du mois (HT)': 'رقم معاملات الشهر', "Chiffre d'affaires de l'année (HT)": 'رقم معاملات السنة',
  'Créances clients': 'ديون الحرفاء', 'Factures impayées': 'فواتير غير خالصة', 'Ventes HT par mois': 'المبيعات الشهرية', 'À traiter': 'للمعالجة',
  'Aucun élément': 'لا توجد عناصر', 'lignes': 'أسطر', 'Raccourcis clavier': 'اختصارات لوحة المفاتيح',
};
Object.assign(AR, {
  'Achats': 'المشتريات', 'Bons de livraison': 'وصولات التسليم', 'Avoirs': 'الفواتير التعديلية', 'Bons de commande': 'أذون الشراء', 'Réceptions': 'وصولات الاستلام',
  'Factures fournisseurs': 'فواتير المزودين', 'Avoirs fournisseurs': 'فواتير تعديلية للمزودين', 'Règlements fournisseurs': 'تسديدات المزودين', 'Fournisseurs': 'المزودون',
  'Fournisseur': 'المزود', 'Nouveau fournisseur': 'مزود جديد', 'Mouvements de stock': 'حركات المخزون', 'Facturé': 'مفوتر',
});
Object.assign(AR, {
  'Commandes clients': 'طلبيات الحرفاء', 'Commande client': 'طلبية حريف', 'Déclaration TEJ': 'تصريح الخصم من المورد TEJ', 'Annulé': 'ملغاة',
  'Échue': 'حلّ أجلها', 'Partielle': 'خالصة جزئيا', 'Impayée': 'غير خالصة', 'Paiement': 'الخلاص', 'Échéance': 'تاريخ الاستحقاق',
  'Dupliquer': 'نسخ', 'Annuler le document': 'إلغاء الوثيقة', 'Reçu': 'وصل خلاص', 'Afficher les archivés': 'إظهار المؤرشف', 'Archivé': 'مؤرشف',
  'Nouveau règlement': 'تسديد جديد', 'Numérotation': 'الترقيم', 'Série du poste': 'سلسلة المركز',
});
let LANG = localStorage.getItem('bg-lang') || 'fr';
const t = s => (LANG === 'ar' && AR[s]) || s;
function setLang(l) { LANG = l; localStorage.setItem('bg-lang', l); document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; render(); }

/* ======================= Stockage ======================= */
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const IDB = {
  db: null,
  async open() {
    if (this.db) return this.db;
    const r = indexedDB.open('belloges', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('events', { keyPath: 'id' }); };
    return (this.db = await reqP(r));
  },
  async get(k) { return reqP((await this.open()).transaction('kv').objectStore('kv').get(k)); },
  async set(k, v) { return reqP((await this.open()).transaction('kv', 'readwrite').objectStore('kv').put(v, k)); },
  async del(k) { return reqP((await this.open()).transaction('kv', 'readwrite').objectStore('kv').delete(k)); },
  async allEvents() { return reqP((await this.open()).transaction('events').objectStore('events').getAll()); },
  async putEvents(evs) {
    const tx = (await this.open()).transaction('events', 'readwrite'), s = tx.objectStore('events');
    evs.forEach(e => s.put(e));
    return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  },
};

let DEVICE = localStorage.getItem('bg-device');
if (!DEVICE) { DEVICE = 'P' + uid().replace(/-/g, '').slice(0, 10); localStorage.setItem('bg-device', DEVICE); }
const DEVICE_NAME = () => localStorage.getItem('bg-device-name') || 'Poste';

class BrowserStore {
  constructor() { this.kind = 'browser'; this.label = 'Stockage du navigateur (ce poste uniquement)'; }
  async load() { return IDB.allEvents(); }
  async append(evs) { await IDB.putEvents(evs); }
  async changed() { return false; }
}
class FolderStore {
  constructor(handle) { this.kind = 'folder'; this.h = handle; this.label = 'Dossier « ' + handle.name + ' »'; this.marks = {}; }
  async permission(ask) {
    const o = { mode: 'readwrite' };
    if ((await this.h.queryPermission(o)) === 'granted') return true;
    if (!ask) return false;
    return (await this.h.requestPermission(o)) === 'granted';
  }
  async dir(path) { let d = this.h; for (const p of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p, { create: true }); return d; }
  async load() {
    const d = await this.dir('BelloGes/journal'), out = [];
    for await (const [name, fh] of d.entries()) {
      if (fh.kind !== 'file' || !name.endsWith('.jsonl')) continue;
      const f = await fh.getFile(); this.marks[name] = f.lastModified + ':' + f.size;
      for (const line of (await f.text()).split('\n')) { if (line.trim()) try { out.push(JSON.parse(line)); } catch { /* ligne incomplète (synchro en cours) */ } }
    }
    return out;
  }
  async changed() {
    const d = await this.dir('BelloGes/journal');
    for await (const [name, fh] of d.entries()) {
      if (fh.kind !== 'file' || !name.endsWith('.jsonl')) continue;
      const f = await fh.getFile(); if (this.marks[name] !== f.lastModified + ':' + f.size) return true;
    }
    return false;
  }
  async append(evs) {
    const d = await this.dir('BelloGes/journal'), name = DEVICE + '.jsonl';
    const fh = await d.getFileHandle(name, { create: true }), f = await fh.getFile();
    const w = await fh.createWritable({ keepExistingData: true });
    await w.seek(f.size); await w.write(evs.map(e => JSON.stringify(e)).join('\n') + '\n'); await w.close();
    const f2 = await fh.getFile(); this.marks[name] = f2.lastModified + ':' + f2.size;
    try { // fiche du poste (nom lisible dans les autres postes)
      const dd = await this.dir('BelloGes/devices'), dh = await dd.getFileHandle(DEVICE + '.json', { create: true }), dw = await dh.createWritable();
      await dw.write(JSON.stringify({ id: DEVICE, name: DEVICE_NAME(), lastSeen: new Date().toISOString() })); await dw.close();
    } catch { }
  }
}
const FS_OK = 'showDirectoryPicker' in window;

/* ======================= Moteur d'événements ======================= */
// Types de documents : côté vente ou achat, effet sur le stock (+1 entrée, -1 sortie), sur le solde du tiers, conversions possibles.
const KINDS = {
  devis: { label: 'Devis', plural: 'Devis', side: 'vente', prefix: 'DEV', stock: 0, conv: ['cmd', 'bl', 'facture'] },
  cmd: { label: 'Commande client', plural: 'Commandes clients', side: 'vente', prefix: 'CMD', stock: 0, conv: ['bl', 'facture'] },
  bl: { label: 'Bon de livraison', plural: 'Bons de livraison', side: 'vente', prefix: 'BL', stock: -1, conv: ['facture'] },
  facture: { label: 'Facture', plural: 'Factures', side: 'vente', prefix: 'FAC', stock: -1, conv: ['avoir'], balance: 1, timbre: true, pay: true },
  avoir: { label: 'Avoir', plural: 'Avoirs', side: 'vente', prefix: 'AV', stock: 1, retour: true, balance: -1 },
  cmdf: { label: 'Bon de commande', plural: 'Bons de commande', side: 'achat', prefix: 'BCF', stock: 0, conv: ['recep', 'factf'] },
  recep: { label: 'Bon de réception', plural: 'Réceptions', side: 'achat', prefix: 'BR', stock: 1, conv: ['factf'] },
  factf: { label: 'Facture fournisseur', plural: 'Factures fournisseurs', side: 'achat', prefix: 'FF', stock: 1, conv: ['avoirf'], balance: 1, timbre: true, pay: true },
  avoirf: { label: 'Avoir fournisseur', plural: 'Avoirs fournisseurs', side: 'achat', prefix: 'AVF', stock: -1, retour: true, balance: -1 },
};
const KIND = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label]));
const PARTY = {
  vente: { key: 'clientId', coll: 'clients', label: 'Client', type: 'client' },
  achat: { key: 'supplierId', coll: 'suppliers', label: 'Fournisseur', type: 'fournisseur' },
};
const partyOf = d => d.clientId || d.supplierId || '';
const partyName = d => (App.S[PARTY[KINDS[d.kind].side].coll][partyOf(d)] || {}).name || '';

// Taux usuels en Tunisie (à vérifier avec le comptable à chaque loi de finances)
const DEFAULT_RETENUES = [
  { label: 'Achats ≥ 1 000 DT TTC, cas général', rate: 1.5, min: 1000, code: 'RS7_000001' },
  { label: 'Achats ≥ 1 000 DT, fournisseur soumis à l\'IS au taux de 15 %', rate: 1, min: 1000, code: 'RS7_000002' },
  { label: 'Achats ≥ 1 000 DT, IS à 10 % ou déduction des 2/3', rate: 0.5, min: 1000, code: 'RS7_000003' },
  { label: 'Honoraires, commissions, courtages (forfaitaire)', rate: 10, min: 0, code: 'RS2_000001' },
  { label: 'Honoraires BNC au réel', rate: 3, min: 0, code: 'RS2_000002' },
  { label: 'Loyers', rate: 10, min: 0, code: 'RS1_000002' },
];
// Nomenclature TEJ (schéma TEJRSCodesOperations v1.0, jibaya.tn) : codes les plus courants
const TEJ_CODES = [
  ['RS1_000001', 'Loyers d\'hôtels'], ['RS1_000002', 'Loyers (résidents établis)'],
  ['RS2_000001', 'Honoraires BNC forfait, commissions, courtages'], ['RS2_000002', 'Honoraires BNC régime réel'],
  ['RS2_000003', 'Rémunérations de performance'], ['RS2_000004', 'Artistes et droits d\'auteur'], ['RS2_000005', 'Honoraires BNC réel exonérés'],
  ['RS3_000001', 'Revenus de capitaux mobiliers (résidents)'], ['RS5_000001', 'Dividendes (personnes physiques résidentes)'],
  ['RS6_000001', 'Cession de fonds de commerce'], ['RS6_000002', 'Cession d\'immeubles (résidents)'],
  ['RS7_000001', 'Achats ≥ 1 000 DT, cas général'], ['RS7_000002', 'Achats ≥ 1 000 DT, IS 15 %'], ['RS7_000003', 'Achats ≥ 1 000 DT, IS 10 % ou 2/3'],
  ['RS7_000004', 'Commissions distributeurs télécom (PP)'], ['RS7_000005', 'Commissions distributeurs télécom (PM)'], ['RS7_000006', 'Achats ≥ 1 000 DT, autres cas'],
  ['RS7_000007', 'Livraison de ventes en ligne'], ['RS8_000001', 'Jetons de présence (résidents)'],
  ['RS9_000001', 'Rémunérations de non-résidents non établis'], ['RS9_000002', 'Redevances (non-résidents)'],
  ['RS10_000001', 'Salaires et pensions'], ['RS10_000004', 'Travail occasionnel'],
];
const TEJ_CODE_RE = /^RS\d{1,2}_\d{6}$/;
function guessTejCode(r) {
  if (r.code) return r.code;
  const rate = num(r.rate), l = (r.label || '').toLowerCase();
  if (/loyer/.test(l)) return 'RS1_000002';
  return { 1.5: 'RS7_000001', 1: 'RS7_000002', 0.5: 'RS7_000003', 3: 'RS2_000002', 10: 'RS2_000001' }[rate] || '';
}
const DEFAULT_SETTINGS = {
  tvaRates: [19, 13, 7, 0], timbre: 1, fodecRate: 1, fodecDefault: false, blockNegativeStock: false,
  prefixes: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.prefix])), footer: '', notes: '', retenues: DEFAULT_RETENUES,
  numbering: {},
};
// Numérotation : jetons {P} préfixe, {S} série du poste, {AAAA} {AA} année, {MM} mois, {N} compteur
const DEFAULT_NUMBERING = { format: '{P}-{S}-{AAAA}-{N}', digits: 4, reset: 'year', start: 1 };
const numCfg = kind => ({ ...DEFAULT_NUMBERING, ...((App.S.settings.numbering || {})[kind] || {}) });
const App = { store: null, events: [], ids: new Set(), seq: 0, S: null, user: null, dirty: false, onSave: null, onValidate: null, onPrint: null };

function sortEv(a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s; }
function ingest(evs) {
  let n = 0;
  for (const e of evs) {
    if (!e || !e.id || App.ids.has(e.id)) continue;
    App.ids.add(e.id); App.events.push(e); n++;
    if (e.d === DEVICE && e.s > App.seq) App.seq = e.s;
  }
  if (n || !App.S) { App.events.sort(sortEv); App.S = replay(App.events); }
  return n;
}
async function emit(type, p) {
  const e = { id: DEVICE + ':' + (App.seq + 1), d: DEVICE, s: App.seq + 1, t: new Date().toISOString(), u: App.user?.id || null, type, p };
  await App.store.append([e]);
  ingest([e]);
  return e;
}
function emptyState() { return { company: null, settings: structuredClone(DEFAULT_SETTINGS), users: {}, clients: {}, suppliers: {}, articles: {}, docs: {}, payments: {}, conflicts: [], moves: [], devices: {}, seriesOwner: {} }; }

function apply(S, e) {
  const p = e.p || {};
  switch (e.type) {
    case 'company.set': S.company = { ...(S.company || {}), ...p }; break;
    case 'settings.set': S.settings = { ...S.settings, ...p, prefixes: { ...S.settings.prefixes, ...(p.prefixes || {}) }, numbering: { ...(S.settings.numbering || {}), ...(p.numbering || {}) } }; break;
    case 'device.series': { // série de numérotation d'un poste ; la première réclamation (ordre du journal) gagne
      const old = S.devices[p.device];
      if (old && S.seriesOwner[old.series] === p.device) delete S.seriesOwner[old.series];
      const owner = S.seriesOwner[p.series], conflict = !!owner && owner !== p.device;
      S.devices[p.device] = { ...(old || {}), series: p.series, name: p.name || old?.name || '', conflict };
      if (!conflict) S.seriesOwner[p.series] = p.device;
      break;
    }
    case 'user.upsert': S.users[p.id] = { ...(S.users[p.id] || {}), ...p }; break;
    case 'client.upsert': S.clients[p.id] = { ...(S.clients[p.id] || {}), ...p, updatedAt: e.t }; break;
    case 'client.delete': delete S.clients[p.id]; break;
    case 'supplier.upsert': S.suppliers[p.id] = { ...(S.suppliers[p.id] || {}), ...p, updatedAt: e.t }; break;
    case 'supplier.delete': delete S.suppliers[p.id]; break;
    case 'article.upsert': S.articles[p.id] = { ...(S.articles[p.id] || {}), ...p, updatedAt: e.t }; break;
    case 'article.delete': delete S.articles[p.id]; break;
    case 'doc.save': {
      const old = S.docs[p.id];
      if (old && old.status !== 'draft') break; // un document validé ne se modifie plus
      S.docs[p.id] = { ...(old || {}), ...p, status: 'draft', createdAt: old?.createdAt || e.t, updatedAt: e.t };
      break;
    }
    case 'doc.validate': {
      const d = S.docs[p.id];
      if (!d || d.status !== 'draft') break;
      Object.assign(d, { status: 'validated', number: p.number, frozen: p.totals, validatedAt: e.t });
      break;
    }
    case 'doc.convert': { const d = S.docs[p.id]; if (d && d.status !== 'draft') { d.status = 'converted'; d.convertedTo = p.to; } break; }
    case 'doc.delete': { const d = S.docs[p.id]; if (d && d.status === 'draft') delete S.docs[p.id]; break; }
    case 'doc.cancel': { const d = S.docs[p.id]; if (d && d.status === 'validated') Object.assign(d, { status: 'cancelled', cancelledAt: e.t, cancelReason: p.reason || '', cancelledBy: e.u }); break; }
    case 'payment.add': S.payments[p.id] = { ...p, createdAt: e.t }; break;
    case 'payment.delete': delete S.payments[p.id]; break;
  }
}
// Un règlement v0.3 vise une seule facture (docId) ; depuis v0.4 il peut être réparti (allocs)
const allocsOf = p => p.allocs || (p.docId ? [{ docId: p.docId, amount: num(p.amount), retenue: num(p.retenue), retenueRate: p.retenueRate, retenueLabel: p.retenueLabel, retenueBase: p.retenueBase, retenueCode: p.retenueCode }] : []);
const isLive = d => d.status === 'validated' || d.status === 'converted';
function replay(evs) {
  const S = emptyState();
  for (const e of evs) { try { apply(S, e); } catch (err) { console.warn('événement ignoré', e, err); } }
  for (const a of Object.values(S.articles)) a.stock = num(a.stockInitial);
  for (const c of [...Object.values(S.clients), ...Object.values(S.suppliers)]) { c.solde = num(c.soldeInitial); c.ca = 0; }
  const seen = {};
  const docs = Object.values(S.docs).filter(d => KINDS[d.kind]).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.validatedAt || '').localeCompare(b.validatedAt || ''));
  // un document annulé libère le document d'origine (il peut être retransformé)
  for (const d of docs) if (d.status === 'converted' && d.convertedTo && (!S.docs[d.convertedTo] || S.docs[d.convertedTo].status === 'cancelled')) { d.status = 'validated'; d.convertedTo = undefined; }
  for (const d of docs) {
    const K = KINDS[d.kind];
    d.totals = d.frozen || computeTotals(d, S.settings); d.paid = 0;
    if (d.status === 'draft') continue;
    if (d.number) { const k = d.kind + ':' + d.number; if (seen[k]) S.conflicts.push(d.number); seen[k] = 1; }
    if (d.status === 'cancelled') { // aucun effet sur le solde ; le stock est sorti puis remis (trace visible)
      if (K.stock && !d.noStock && (!K.retour || d.retour)) for (const l of d.lines || []) {
        const a = S.articles[l.articleId];
        if (a && a.stocked) { const q = K.stock * num(l.qty); S.moves.push({ date: d.date, docId: d.id, articleId: a.id, qty: q }, { date: (d.cancelledAt || '').slice(0, 10), docId: d.id, articleId: a.id, qty: -q, cancel: true }); }
      }
      continue;
    }
    const party = S[PARTY[K.side].coll][partyOf(d)];
    if (K.balance && party) { party.solde += K.balance * d.totals.ttc; party.ca += K.balance * d.totals.htNet; }
    if (K.stock && !d.noStock && (!K.retour || d.retour)) {
      for (const l of d.lines || []) {
        const a = S.articles[l.articleId];
        if (a && a.stocked) { const q = K.stock * num(l.qty); a.stock = r3(a.stock + q); S.moves.push({ date: d.date, docId: d.id, articleId: a.id, qty: q }); }
      }
    }
  }
  // un avoir lié à une facture diminue son reste à payer
  for (const d of docs) {
    if (KINDS[d.kind].balance === -1 && isLive(d) && d.fromDoc && S.docs[d.fromDoc]) S.docs[d.fromDoc].paid = r3(S.docs[d.fromDoc].paid + d.totals.ttc);
  }
  for (const p of Object.values(S.payments)) {
    const side = p.party === 'fournisseur' ? 'achat' : 'vente';
    const party = S[PARTY[side].coll][p.partyId || p.clientId], tot = num(p.amount) + num(p.retenue);
    if (party) party.solde = r3(party.solde - tot);
    for (const a of allocsOf(p)) { const d = S.docs[a.docId]; if (d) d.paid = r3(d.paid + num(a.amount) + num(a.retenue)); }
  }
  return S;
}

/* ======================= Calculs ======================= */
const lineHT = l => r3(num(l.qty) * num(l.pu) * (1 - num(l.remise) / 100));
function computeTotals(d, st) {
  const g = 1 - num(d.remiseGlobale) / 100;
  let brut = 0, htNet = 0, fodec = 0; const tva = {};
  for (const l of d.lines || []) {
    const lh = lineHT(l); brut += lh;
    const net = r3(lh * g); htNet += net;
    const lf = l.fodec ? r3(net * num(st.fodecRate) / 100) : 0; fodec += lf;
    const rate = d.exonere ? 0 : num(l.tva);
    tva[rate] = tva[rate] || { base: 0, montant: 0 }; tva[rate].base += net + lf;
  }
  let tvaTotal = 0;
  for (const r in tva) { tva[r].base = r3(tva[r].base); tva[r].montant = r3(tva[r].base * num(r) / 100); tvaTotal += tva[r].montant; }
  const timbre = KINDS[d.kind]?.timbre ? num(d.timbre ?? st.timbre) : 0;
  const ttc = r3(htNet + fodec + tvaTotal + timbre);
  return { brut: r3(brut), remise: r3(brut - htNet), htNet: r3(htNet), fodec: r3(fodec), tva, tvaTotal: r3(tvaTotal), timbre: r3(timbre), ttc };
}
// Série du poste : lettre unique (A, B, C…) réclamée par un événement à la première validation
function seriesLabel(i) { const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; return i < 26 ? L[i] : L[i % 26] + Math.floor(i / 26); }
function mySeries() { const d = App.S.devices[DEVICE]; return d && !d.conflict ? d.series : ''; }
function freeSeries() { const taken = App.S.seriesOwner; for (let i = 0; ; i++) { const s = seriesLabel(i); if (!taken[s] || taken[s] === DEVICE) return s; } }
async function ensureSeries() {
  const s = mySeries(); if (s) return s;
  const ns = freeSeries();
  await emit('device.series', { device: DEVICE, series: ns, name: DEVICE_NAME() });
  return ns;
}
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function formatNumber(kind, date, n, series) {
  const c = numCfg(kind), y = (date || today()).slice(0, 4), m = (date || today()).slice(5, 7);
  const prefix = (App.S.settings.prefixes || {})[kind] || KINDS[kind].prefix;
  return c.format.replace(/\{P\}/g, prefix).replace(/\{S\}/g, series ?? mySeries()).replace(/\{AAAA\}/g, y).replace(/\{AA\}/g, y.slice(2)).replace(/\{MM\}/g, m)
    .replace(/\{N\}/g, n == null ? '{N}' : String(n).padStart(Math.max(1, num(c.digits) || 4), '0'));
}
function nextNumber(kind, date, series) {
  date = date || today(); series = series ?? mySeries();
  const c = numCfg(kind), y = date.slice(0, 4), ym = date.slice(0, 7);
  const tpl = formatNumber(kind, date, null, series);
  const re = new RegExp('^' + tpl.split('{N}').map(reEsc).join('(\\d+)') + '$');
  let max = 0;
  for (const d of Object.values(App.S.docs)) {
    if (d.kind !== kind || !d.number) continue;
    if (c.reset === 'year' && (d.date || '').slice(0, 4) !== y) continue;
    if (c.reset === 'month' && (d.date || '').slice(0, 7) !== ym) continue;
    const mm = d.number.match(re); if (mm) max = Math.max(max, parseInt(mm[1]) || 0);
  }
  return formatNumber(kind, date, Math.max(max + 1, Math.floor(num(c.start)) || 1), series);
}
function dueDate(d) {
  if (d.echeance) return d.echeance;
  const p = App.S[PARTY[KINDS[d.kind].side].coll][partyOf(d)]; if (!d.date) return '';
  const x = new Date(d.date + 'T12:00:00'); x.setDate(x.getDate() + num(p?.delai)); return x.toISOString().slice(0, 10);
}
function payStatus(d) {
  if (!KINDS[d.kind]?.pay || !isLive(d)) return null;
  const reste = r3(d.totals.ttc - d.paid);
  if (reste <= 0.0005) return ['paid', t('Payée')];
  if (dueDate(d) < today()) return ['late', t('Échue')];
  return d.paid > 0 ? ['part', t('Partielle')] : ['unpaid', t('Impayée')];
}
function docStatus(d) {
  const K = KINDS[d.kind];
  if (d.status === 'draft') return ['draft', t('Brouillon')];
  if (d.status === 'cancelled') return ['cancelled', t('Annulé')];
  if (d.status === 'converted') return ['converted', d.kind === 'bl' || d.kind === 'recep' ? t('Facturé') : d.kind === 'cmdf' || d.kind === 'cmd' ? 'Traité' : t('Converti')];
  if (K.pay) {
    if (d.paid >= d.totals.ttc - 0.0005) return ['paid', t('Payée')];
    if (d.paid > 0) return ['validated', 'Partiellement payée'];
  }
  return ['validated', t('Validé')];
}

/* ======================= Démarrage ======================= */
async function boot() {
  document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  const saved = await IDB.get('store');
  if (!saved) return screenStore();
  if (saved.kind === 'folder') {
    const fs = new FolderStore(saved.handle);
    if (!(await fs.permission(false))) return screenReopen(fs);
    return openStore(fs);
  }
  return openStore(new BrowserStore());
}
async function openStore(store) {
  App.store = store; App.events = []; App.ids = new Set(); App.S = null; App.seq = 0;
  ingest(await store.load());
  const uid_ = sessionStorage.getItem('bg-user');
  App.user = uid_ && App.S.users[uid_] ? App.S.users[uid_] : null;
  if (!location.hash) location.hash = '#/dashboard';
  render();
  clearInterval(App.timer);
  App.timer = setInterval(syncTick, 4000);
}
async function syncTick() {
  try {
    if (!App.store || !(await App.store.changed())) return;
    const n = ingest(await App.store.load());
    if (n && !App.dirty && !$('.modal-bg')) render(); else if (n) toast('Nouvelles données d\'un autre poste reçues.');
  } catch (e) { console.warn(e); }
}

/* ======================= Écrans de démarrage ======================= */
function mount(el) { const app = $('#app'); app.replaceChildren(el); }
function screenStore() {
  const pickFolder = async () => {
    try {
      const handle = await window.showDirectoryPicker({ id: 'belloges', mode: 'readwrite' });
      await IDB.set('store', { kind: 'folder', handle });
      openStore(new FolderStore(handle));
    } catch (e) { if (e.name !== 'AbortError') alert('Impossible d\'ouvrir ce dossier : ' + e.message); }
  };
  const useBrowser = async () => { await IDB.set('store', { kind: 'browser' }); openStore(new BrowserStore()); };
  mount(h('div', { class: 'center' }, h('div', { class: 'box' },
    brandEl(true),
    h('h1', {}, 'Où ranger vos données ?'),
    h('p', { class: 'muted' }, 'Vos données restent chez vous : rien ne passe par un serveur.'),
    h('div', { class: 'choice' },
      h('div', { class: 'card', onclick: FS_OK ? pickFolder : null, style: FS_OK ? '' : 'opacity:.5;cursor:not-allowed' },
        h('b', {}, 'Un dossier (recommandé)'),
        h('p', { class: 'muted' }, 'Sur votre PC, ou un dossier Google Drive pour partager entre plusieurs postes.'),
        !FS_OK && h('p', { class: 'muted' }, 'Nécessite Chrome ou Edge sur ordinateur.')),
      h('div', { class: 'card', onclick: useBrowser },
        h('b', {}, 'Ce navigateur'),
        h('p', { class: 'muted' }, 'Le plus simple pour essayer. Données sur ce poste uniquement (pensez aux sauvegardes).'))),
  )));
}
function screenReopen(fs) {
  mount(h('div', { class: 'center' }, h('div', { class: 'box' }, brandEl(true),
    h('h1', {}, 'Rouvrir vos données'),
    h('p', { class: 'muted' }, 'Le navigateur demande votre accord pour accéder au dossier « ' + fs.h.name + ' ». Vos données ne sont pas perdues.'),
    h('div', { style: 'display:flex;gap:10px;margin-top:16px' },
      h('button', { class: 'btn pri', onclick: async () => { if (await fs.permission(true)) openStore(fs); } }, 'Autoriser l\'accès'),
      h('button', { class: 'btn', onclick: async () => { await IDB.del('store'); screenStore(); } }, 'Choisir un autre emplacement')))));
}
function brandEl(big) { return h('div', { class: 'brand', style: big ? 'color:var(--ink);padding-left:0' : '' }, h('img', { src: 'icon.svg', alt: '' }), 'BelloGes'); }

function screenSetup() {
  const f = buildForm([
    { k: 'name', label: 'Raison sociale *', w: 2 }, { k: 'mf', label: 'Matricule fiscal' }, { k: 'rc', label: 'Registre de commerce' },
    { k: 'address', label: 'Adresse', w: 2 }, { k: 'city', label: 'Ville' }, { k: 'zip', label: 'Code postal' },
    { k: 'phone', label: 'Téléphone' }, { k: 'email', label: 'E-mail' }, { k: 'rib', label: 'RIB', w: 2 },
    { k: 'fodec', label: 'Ma société facture le FODEC (fabricant) : l\'activer par défaut sur les articles', type: 'checkbox' },
  ], {});
  const a = buildForm([{ k: 'uname', label: 'Nom de l\'administrateur *' }, { k: 'pin', label: 'Code PIN (4 à 8 chiffres) *', type: 'password' }, { k: 'device', label: 'Nom de ce poste', ph: 'Bureau' }], {});
  const go = async () => {
    const c = f.values(), u = a.values();
    if (!c.name.trim()) return alert('La raison sociale est obligatoire.');
    if (!u.uname.trim() || !/^\d{4,8}$/.test(u.pin)) return alert('Indiquez le nom et un code PIN de 4 à 8 chiffres.');
    if (u.device) localStorage.setItem('bg-device-name', u.device);
    const { fodec, ...company } = c;
    await emit('company.set', { ...company, country: 'TN' });
    await emit('settings.set', { fodecDefault: !!fodec });
    const salt = uid(), id = uid();
    await emit('user.upsert', { id, name: u.uname.trim(), role: 'admin', salt, pinHash: await sha256(salt + u.pin), active: true });
    App.user = App.S.users[id]; sessionStorage.setItem('bg-user', id);
    location.hash = '#/dashboard'; render();
  };
  mount(h('div', { class: 'center' }, h('div', { class: 'box', style: 'width:min(960px,100%)' }, brandEl(true),
    h('span', { class: 'pill' }, '🇹🇳 Tunisie'),
    h('h1', { style: 'margin:14px 0' }, 'Votre société'), f.el,
    h('h3', { style: 'margin:22px 0 10px' }, 'Administrateur'), a.el,
    h('button', { class: 'btn pri', style: 'margin-top:18px', onclick: go }, 'Créer la société'))));
}
function screenLogin() {
  const users = Object.values(App.S.users).filter(u => u.active !== false);
  const sel = h('select', { class: 'inp' }, users.map(u => h('option', { value: u.id }, u.name)));
  const pin = h('input', { class: 'inp', type: 'password', inputmode: 'numeric', placeholder: 'Code PIN' });
  const go = async () => {
    const u = App.S.users[sel.value];
    if (u && (await sha256(u.salt + pin.value)) === u.pinHash) { App.user = u; sessionStorage.setItem('bg-user', u.id); render(); }
    else { pin.value = ''; toast('Code PIN incorrect'); pin.focus(); }
  };
  pin.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  mount(h('div', { class: 'center' }, h('div', { class: 'box', style: 'width:min(380px,100%)' }, brandEl(true),
    h('h1', {}, App.S.company?.name || ''), h('p', { class: 'muted' }, 'Connexion'),
    h('div', { style: 'display:grid;gap:10px' }, sel, pin, h('button', { class: 'btn pri', onclick: go }, 'Se connecter')))));
  setTimeout(() => pin.focus(), 50);
}

/* ======================= Mise en page ======================= */
const NAV = [
  ['Accueil', [['#/dashboard', 'Tableau de bord']]],
  ['Ventes', [['#/docs/devis', 'Devis'], ['#/docs/cmd', 'Commandes clients'], ['#/docs/bl', 'Bons de livraison'], ['#/docs/facture', 'Factures'], ['#/docs/avoir', 'Avoirs'], ['#/reglements/client', 'Règlements clients'], ['#/clients', 'Clients']]],
  ['Achats', [['#/docs/cmdf', 'Bons de commande'], ['#/docs/recep', 'Réceptions'], ['#/docs/factf', 'Factures fournisseurs'], ['#/docs/avoirf', 'Avoirs fournisseurs'], ['#/reglements/fournisseur', 'Règlements fournisseurs'], ['#/fournisseurs', 'Fournisseurs'], ['#/tej', 'Déclaration TEJ']]],
  ['Stock', [['#/articles', 'Articles'], ['#/stock', 'Mouvements de stock']]],
  ['Administration', [['#/settings', 'Paramètres'], ['#/audit', "Journal d'audit"]]],
];
function navKey() {
  const [, r, a, b] = location.hash.split('?')[0].split('/');
  if (r === 'doc') return '#/docs/' + (a === 'new' ? b : App.S.docs[a]?.kind);
  if (r === 'client') return '#/clients';
  if (r === 'fournisseur') return '#/fournisseurs';
  if (r === 'article') return '#/articles';
  if (r === 'reglements') return '#/reglements/' + (a || 'client');
  if (r === 'devis') return '#/docs/devis';
  if (r === 'factures') return '#/docs/facture';
  if (r === 'docs') return '#/docs/' + a;
  return '#/' + (r || 'dashboard');
}
function layout(content) {
  const key = navKey();
  const side = h('nav', { class: 'side', onclick: e => { if (e.target.tagName === 'A') document.body.classList.remove('nav-open'); } },
    brandEl(), NAV.map(([g, items]) => [h('h6', {}, t(g)), items.map(([href, l]) => h('a', { href, class: href === key ? 'on' : '' }, t(l)))]));
  const top = h('div', { class: 'top' },
    h('button', { class: 'btn sm burger', onclick: () => document.body.classList.toggle('nav-open'), title: 'Menu' }, '☰'),
    h('b', {}, App.S.company?.name || ''),
    h('button', { class: 'btn sm', onclick: palette }, '⌕ ' + t('Rechercher') + ' ', h('kbd', {}, 'Ctrl K')),
    h('button', { class: 'btn sm', onclick: helpModal }, '? ' + t('Aide')),
    h('span', { class: 'sp' }),
    App.S.conflicts.length ? h('span', { class: 'pill', style: 'color:var(--err)' }, '⚠ Numéros en double : ' + App.S.conflicts.join(', ')) : null,
    h('span', { class: 'pill ok', title: App.store.label }, '● ' + (App.store.kind === 'folder' ? t('Synchronisé') : 'Local')),
    h('span', { class: 'muted' }, App.user?.name),
    h('button', { class: 'btn sm', onclick: () => { sessionStorage.removeItem('bg-user'); App.user = null; render(); } }, t('Déconnexion')),
    h('button', { class: 'btn sm', onclick: () => setLang(LANG === 'fr' ? 'ar' : 'fr') }, LANG === 'fr' ? 'ع' : 'FR'));
  return h('div', { class: 'layout' }, side, h('div', { class: 'main' }, top, h('div', { class: 'content' }, h('div', { class: 'wrap' }, content))));
}
function head(title, ...right) {
  return h('div', { class: 'hrow' },
    location.hash !== '#/dashboard' && h('button', { class: 'btn', onclick: () => history.back() }, '← ' + t('Retour')),
    h('h1', {}, title), h('span', { class: 'sp' }), right);
}

/* ======================= Routeur ======================= */
function render() {
  if (!App.S) return;
  App.dirty = false; App.onSave = App.onValidate = App.onPrint = App.onPay = null;
  if (!App.S.company) return screenSetup();
  if (!App.user) return screenLogin();
  const [, route, a, b] = (location.hash.split('?')[0] || '#/dashboard').split('/');
  let view;
  switch (route) {
    case 'clients': view = viewParties('client'); break;
    case 'client': view = viewPartyForm('client', a); break;
    case 'fournisseurs': view = viewParties('fournisseur'); break;
    case 'fournisseur': view = viewPartyForm('fournisseur', a); break;
    case 'articles': view = viewArticles(); break;
    case 'article': view = viewArticleForm(a); break;
    case 'stock': view = viewStock(); break;
    case 'docs': view = viewDocs(a); break;
    case 'devis': view = viewDocs('devis'); break;
    case 'factures': view = viewDocs('facture'); break;
    case 'doc': view = a === 'new' ? viewDocEditor(null, b) : viewDocEditor(a); break;
    case 'reglements': view = viewPayments(a === 'fournisseur' ? 'fournisseur' : 'client'); break;
    case 'settings': view = viewSettings(); break;
    case 'audit': view = viewAudit(); break;
    case 'tej': view = viewTej(); break;
    default: view = viewDashboard();
  }
  mount(layout(view));
  const first = $('.content [autofocus]') || $('.content .search');
  if (first) first.focus();
}
window.addEventListener('hashchange', () => { if (App.dirty && !confirm('Quitter sans enregistrer ?')) return; render(); });

/* ======================= Composants ======================= */
function buildForm(fields, data) {
  const inputs = {};
  const el = h('div', { class: 'form' }, fields.map(f => {
    let inp;
    const v = data[f.k] ?? f.def ?? '';
    if (f.type === 'checkbox') {
      inp = h('input', { type: 'checkbox', checked: !!v });
      inputs[f.k] = inp;
      return h('label', { class: 'chk' }, inp, f.label);
    }
    if (f.type === 'select') inp = h('select', { class: 'inp' }, f.options.map(([val, lab]) => h('option', { value: val, selected: String(val) === String(v) }, lab)));
    else if (f.type === 'textarea') inp = h('textarea', { class: 'inp' }, v);
    else inp = h('input', { class: 'inp' + (f.type === 'number' ? ' num' : ''), type: f.type === 'number' ? 'text' : (f.type || 'text'), inputmode: f.type === 'number' ? 'decimal' : null, value: v, placeholder: f.ph || '', autofocus: f.autofocus });
    inputs[f.k] = inp;
    return h('label', { class: f.w === 4 ? 'w4' : f.w === 2 ? 'w2' : '' }, f.label, inp);
  }));
  el.addEventListener('input', () => { App.dirty = true; });
  const values = () => Object.fromEntries(fields.map(f => {
    const i = inputs[f.k];
    return [f.k, f.type === 'checkbox' ? i.checked : f.type === 'number' ? num(i.value) : i.value.trim()];
  }));
  return { el, values, inputs };
}
function listView({ cols, rows, onOpen, csvName, filter }) {
  const search = h('input', { class: 'inp search', placeholder: t('Rechercher') + '…', style: 'max-width:320px' });
  const count = h('span', { class: 'muted' });
  const tbody = h('tbody');
  const draw = () => {
    const q = search.value.toLowerCase().trim();
    const list = q ? rows.filter(r => cols.map(c => c.get(r)).join(' ').toLowerCase().includes(q)) : rows;
    count.textContent = list.length + ' ' + t('lignes');
    tbody.replaceChildren(...(list.length ? list.map(r => h('tr', { class: onOpen ? 'click' : '', onclick: onOpen ? () => onOpen(r) : null },
      cols.map(c => h('td', { class: c.num ? 'num' : '' }, c.cell ? c.cell(r) : c.get(r))))) : [h('tr', {}, h('td', { colspan: cols.length, class: 'empty' }, t('Aucun élément')))]));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = $('tr.click', tbody); if (tr) tr.click(); } });
  draw();
  return h('div', { class: 'card', style: 'padding:0' },
    h('div', { class: 'tools', style: 'padding:12px 12px 0' }, search, count, filter,
      csvName && h('button', { class: 'btn sm', onclick: () => download(csvName + '.csv', csv([cols.map(c => c.label), ...rows.map(r => cols.map(c => c.get(r)))]), 'text/csv') }, t('Exporter CSV'))),
    h('table', { class: 't' }, h('thead', {}, h('tr', {}, cols.map(c => h('th', { class: c.num ? 'num' : '' }, c.label)))), tbody));
}
function modal(content, { onClose } = {}) {
  const bg = h('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(); } }, h('div', { class: 'modal' }, content));
  const close = () => { bg.remove(); onClose && onClose(); };
  bg.close = close; document.body.append(bg);
  return bg;
}

/* ======================= Tableau de bord ======================= */
function viewDashboard() {
  const S = App.S, now = today(), ym = now.slice(0, 7), y = now.slice(0, 4);
  const val = k => Object.values(S.docs).filter(d => d.kind === k && isLive(d));
  const net = (plus, minus, pred) => val(plus).filter(pred).reduce((s, d) => s + d.totals.htNet, 0) - val(minus).filter(pred).reduce((s, d) => s + d.totals.htNet, 0);
  const caOf = pred => net('facture', 'avoir', pred);
  const caMonth = caOf(d => d.date?.startsWith(ym)), caYear = caOf(d => d.date?.startsWith(y));
  const achatsYear = net('factf', 'avoirf', d => d.date?.startsWith(y));
  const creances = Object.values(S.clients).reduce((s, c) => s + Math.max(0, c.solde), 0);
  const dettes = Object.values(S.suppliers).reduce((s, c) => s + Math.max(0, c.solde), 0);
  const unpaid = val('facture').filter(d => d.paid < d.totals.ttc - 0.0005);
  const months = Array.from({ length: 12 }, (_, i) => caOf(d => d.date?.startsWith(`${y}-${String(i + 1).padStart(2, '0')}`)));
  const mx = Math.max(...months, 1);
  const overdue = unpaid.filter(d => dueDate(d) < now);
  const blOpen = val('bl').filter(d => d.status === 'validated');
  const supUnpaid = val('factf').filter(d => d.paid < d.totals.ttc - 0.0005);
  const top = {}; for (const d of val('facture').filter(d => d.date?.startsWith(y))) for (const l of d.lines) top[l.designation] = (top[l.designation] || 0) + lineHT(l);
  const topList = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lowStock = Object.values(S.articles).filter(a => a.stocked && a.stock <= num(a.stockMin));
  return h('div', {},
    h('div', { class: 'hrow' }, h('h1', {}, t('Tableau de bord')), h('span', { class: 'sp' }), h('span', { class: 'muted' }, fdate(now))),
    h('div', { class: 'kpis' },
      kpi(t("Chiffre d'affaires du mois (HT)"), fmt(caMonth)), kpi(t("Chiffre d'affaires de l'année (HT)"), fmt(caYear)),
      kpi("Achats de l'année (HT)", fmt(achatsYear)), kpi(t('Créances clients'), fmt(creances)),
      kpi('Dettes fournisseurs', fmt(dettes)), kpi(t('Factures impayées'), unpaid.length)),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('b', {}, t('Ventes HT par mois') + ' ' + y),
        h('div', { class: 'bars' }, months.map((v, i) => h('div', { title: fmt(v) }, h('i', { style: `height:${(Math.max(v, 0) / mx) * 85}%` }), ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'][i])))),
      h('div', { class: 'card' }, h('b', {}, t('À traiter')),
        h('ul', {}, !overdue.length && !lowStock.length && !blOpen.length && !supUnpaid.length ? h('li', { class: 'muted' }, 'Rien d\'urgent.') : null,
          overdue.map(d => h('li', {}, h('a', { href: '#/doc/' + d.id }, `${d.number} · ${partyName(d)} : échue, reste ${fmt(d.totals.ttc - d.paid)}`))),
          blOpen.length ? h('li', {}, h('a', { href: '#/docs/bl' }, `${blOpen.length} bon(s) de livraison à facturer`)) : null,
          supUnpaid.length ? h('li', {}, h('a', { href: '#/docs/factf' }, `${supUnpaid.length} facture(s) fournisseur à régler`)) : null,
          lowStock.map(a => h('li', {}, h('a', { href: '#/article/' + a.id }, `Stock bas : ${a.designation} (${a.stock})`)))),
        h('b', {}, 'Meilleurs articles de l\'année'),
        h('ol', {}, topList.map(([n, v]) => h('li', {}, `${n} · ${fmt(v)}`))))),
    h('div', { style: 'display:flex;gap:10px;margin-top:16px;flex-wrap:wrap' },
      h('a', { class: 'btn pri', href: '#/doc/new/facture' }, '+ Facture'), h('a', { class: 'btn', href: '#/doc/new/bl' }, '+ Bon de livraison'),
      h('a', { class: 'btn', href: '#/doc/new/devis' }, '+ Devis'), h('a', { class: 'btn', href: '#/doc/new/factf' }, '+ Facture fournisseur'),
      h('a', { class: 'btn', href: '#/client/new' }, '+ Client'), h('a', { class: 'btn', href: '#/article/new' }, '+ Article')),
    keysLegend());
}
const kpi = (l, v) => h('div', { class: 'card kpi' }, h('small', {}, l), h('b', {}, v));
const SHORTCUTS = [['F2', 'Nouvelle facture'], ['F3', 'Nouveau devis'], ['F4', 'Nouveau bon de livraison'], ['F6', 'Nouvelle facture fournisseur'],
['F8', 'Nouveau client'], ['F9', 'Nouvel article'], ['Alt R', 'Règlement (facture, tiers ou liste des règlements)'], ['Ctrl K', 'Recherche rapide'],
['Entrée', 'Champ suivant'], ['Ctrl S', 'Enregistrer'], ['Ctrl Entrée', 'Valider le document'], ['Ctrl P', 'Imprimer'], ['F1', 'Tous les raccourcis'], ['Échap', 'Fermer']];
function keysLegend() { return h('div', { class: 'keys' }, h('b', {}, t('Raccourcis clavier')), SHORTCUTS.map(([k, l]) => h('span', {}, h('kbd', {}, k), ' ', l))); }

/* ======================= Archives (tiers et articles masqués des listes de choix) ======================= */
let SHOW_ARCH = false;
const archToggle = () => h('label', { class: 'chk muted', style: 'display:flex;gap:6px;align-items:center;font-size:13px' },
  h('input', { type: 'checkbox', checked: SHOW_ARCH, onchange: e => { SHOW_ARCH = e.target.checked; render(); } }), t('Afficher les archivés'));
const archFilter = rows => SHOW_ARCH ? rows : rows.filter(r => !r.archived);

/* ======================= Tiers (clients, fournisseurs) ======================= */
const PT = {
  client: { coll: 'clients', ev: 'client', label: 'Client', plural: 'Clients', list: '#/clients', route: 'client', prefix: 'C', side: 'vente', newLabel: 'Nouveau client', inv: 'facture' },
  fournisseur: { coll: 'suppliers', ev: 'supplier', label: 'Fournisseur', plural: 'Fournisseurs', list: '#/fournisseurs', route: 'fournisseur', prefix: 'F', side: 'achat', newLabel: 'Nouveau fournisseur', inv: 'factf' },
};
function viewParties(type) {
  const P = PT[type], rows = archFilter(Object.values(App.S[P.coll])).sort((a, b) => a.name.localeCompare(b.name));
  return h('div', {}, head(t(P.plural), h('button', { class: 'btn', onclick: () => partyPaymentModal(type) }, '+ ' + t('Nouveau règlement')), h('a', { class: 'btn pri', href: `#/${P.route}/new` }, '+ ' + t(P.newLabel))),
    listView({
      csvName: P.coll, rows, filter: archToggle(), onOpen: r => location.hash = `#/${P.route}/` + r.id, cols: [
        { label: 'Code', get: r => r.code || '' }, { label: t('Nom'), get: r => r.name }, { label: t('Ville'), get: r => r.city || '' },
        { label: t('Téléphone'), get: r => r.phone || '' }, { label: t('Matricule fiscal'), get: r => r.mf || '' },
        { label: t('Solde'), num: true, get: r => fmt(r.solde), cell: r => h('span', {}, fmt(r.solde), r.archived ? h('span', { class: 'badge', style: 'margin-inline-start:6px' }, t('Archivé')) : null) }]
    }));
}
const PARTY_FIELDS = type => [
  { k: 'name', label: 'Nom / raison sociale *', w: 2, autofocus: true }, { k: 'code', label: 'Code' }, { k: 'mf', label: 'Matricule fiscal' },
  { k: 'address', label: 'Adresse', w: 2 }, { k: 'city', label: 'Ville' }, { k: 'phone', label: 'Téléphone' },
  { k: 'email', label: 'E-mail' }, { k: 'delai', label: 'Délai de paiement (jours)', type: 'number', def: 0 },
  type === 'client' ? { k: 'plafond', label: 'Plafond de crédit', type: 'number', def: 0 } : { k: 'rib', label: 'RIB' },
  { k: 'soldeInitial', label: 'Solde initial', type: 'number', def: 0 },
  { k: 'remiseDefaut', label: 'Remise habituelle % (nouvelles lignes)', type: 'number', def: 0 },
  ...(type === 'client' ? [{ k: 'exoRef', label: 'Réf. attestation d\'exonération' }, { k: 'exoFin', label: 'Attestation valable jusqu\'au', type: 'date' }] : []),
  type === 'client' ? { k: 'exonere', label: 'Client exonéré de TVA', type: 'checkbox' } : { k: 'retenueDefaut', label: 'Soumis à la retenue à la source', type: 'checkbox', def: true },
  { k: 'archived', label: 'Archivé (masqué des listes de choix)', type: 'checkbox' },
  ...(type === 'client' ? [] : [
    { k: 'idType', label: 'Identifiant fiscal (TEJ)', type: 'select', options: [['mf', 'Matricule fiscal'], ['cin', 'CIN'], ['passeport', 'Passeport'], ['sejour', 'Carte de séjour']] },
    { k: 'cin', label: 'N° CIN / passeport / carte' }, { k: 'dateNaissance', label: 'Date de naissance (sans MF)', type: 'date' },
    { k: 'pays', label: 'Pays (code ISO)', def: 'TN' },
    { k: 'categorie', label: 'Catégorie', type: 'select', options: [['PM', 'Personne morale'], ['PP', 'Personne physique']] },
    { k: 'activite', label: 'Activité' }, { k: 'resident', label: 'Résident en Tunisie', type: 'checkbox', def: true }]),
  { k: 'notes', label: 'Notes', type: 'textarea', w: 4 }];
const CLIENT_FIELDS = () => PARTY_FIELDS('client');
function nextPartyCode(type) { const P = PT[type]; return P.prefix + String(Object.keys(App.S[P.coll]).length + 1).padStart(4, '0'); }
function viewPartyForm(type, id) {
  const P = PT[type], isNew = id === 'new', c = isNew ? {} : App.S[P.coll][id];
  if (!c) return h('p', {}, P.label + ' introuvable.');
  const f = buildForm(PARTY_FIELDS(type), c);
  const save = async () => {
    const v = f.values(); if (!v.name) return toast('Le nom est obligatoire.');
    if (isNew && !v.code) v.code = nextPartyCode(type);
    await emit(P.ev + '.upsert', { id: isNew ? uid() : id, ...v }); App.dirty = false; toast(P.label + ' enregistré'); location.hash = P.list;
  };
  App.onSave = save; if (!isNew) App.onPay = () => partyPaymentModal(type, id);
  const docs = isNew ? [] : Object.values(App.S.docs).filter(d => partyOf(d) === id && KINDS[d.kind].side === P.side).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return h('div', {}, head(isNew ? t(P.newLabel) : c.name,
    !isNew && h('button', { class: 'btn dan', onclick: async () => { if (docs.length) return toast('Ce tiers a des documents : suppression impossible.'); if (confirm('Supprimer ?')) { await emit(P.ev + '.delete', { id }); location.hash = P.list; } } }, t('Supprimer')),
    !isNew && h('a', { class: 'btn', href: `#/doc/new/${P.inv}?party=${id}` }, '+ ' + KINDS[P.inv].label),
    !isNew && h('button', { class: 'btn', onclick: () => partyPaymentModal(type, id) }, '+ Règlement'),
    h('button', { class: 'btn pri', onclick: save }, t('Enregistrer'))),
    h('div', { class: 'card' }, f.el),
    !isNew && h('div', { style: 'margin-top:16px' },
      h('div', { class: 'kpis' }, kpi(t('Solde'), fmt(c.solde)), kpi(type === 'client' ? 'CA HT' : 'Achats HT', fmt(c.ca))),
      h('h3', {}, 'Historique'), docsTable(docs, P.side),
      h('h3', {}, 'Règlements'), paymentsTable(Object.values(App.S.payments).filter(p => (p.partyId || p.clientId) === id && (p.party || 'client') === type), type)));
}

/* ======================= Articles ======================= */
function viewArticles() {
  const rows = archFilter(Object.values(App.S.articles)).sort((a, b) => (a.ref || '').localeCompare(b.ref || ''));
  return h('div', {}, head(t('Articles'), h('a', { class: 'btn pri', href: '#/article/new' }, '+ ' + t('Nouvel article'))),
    listView({
      csvName: 'articles', rows, filter: archToggle(), onOpen: r => location.hash = '#/article/' + r.id, cols: [
        { label: t('Référence'), get: r => r.ref || '' }, { label: t('Désignation'), get: r => r.designation }, { label: 'Famille', get: r => r.famille || '' },
        { label: 'PU HT', num: true, get: r => fmt(r.pu) }, { label: 'TVA %', num: true, get: r => r.tva },
        { label: 'Stock', num: true, get: r => r.stocked ? String(r3(r.stock)) : '—' }]
    }));
}
function viewArticleForm(id) {
  const isNew = id === 'new', S = App.S, a = isNew ? { tva: S.settings.tvaRates[0], fodec: S.settings.fodecDefault, stocked: true, unite: 'U' } : S.articles[id];
  if (!a) return h('p', {}, 'Article introuvable.');
  const f = buildForm([
    { k: 'designation', label: 'Désignation *', w: 2, autofocus: true }, { k: 'ref', label: 'Référence' }, { k: 'barcode', label: 'Code-barres' },
    { k: 'famille', label: 'Famille' }, { k: 'unite', label: 'Unité' }, { k: 'pu', label: 'Prix de vente HT', type: 'number', def: 0 }, { k: 'pa', label: 'Prix d\'achat HT', type: 'number', def: 0 },
    { k: 'tva', label: 'TVA %', type: 'select', options: S.settings.tvaRates.map(r => [r, r + ' %']) },
    { k: 'stockInitial', label: 'Stock initial', type: 'number', def: 0 }, { k: 'stockMin', label: 'Stock minimum (alerte)', type: 'number', def: 0 },
    { k: 'fodec', label: 'Soumis au FODEC', type: 'checkbox' }, { k: 'stocked', label: 'Article stocké (sinon : service)', type: 'checkbox' },
    { k: 'archived', label: 'Archivé (masqué des listes de choix)', type: 'checkbox' },
  ], a);
  const save = async () => {
    const v = f.values(); if (!v.designation) return toast('La désignation est obligatoire.');
    v.tva = num(v.tva);
    if (isNew && !v.ref) v.ref = 'A' + String(Object.keys(S.articles).length + 1).padStart(4, '0');
    await emit('article.upsert', { id: isNew ? uid() : id, ...v }); App.dirty = false; toast('Article enregistré'); location.hash = '#/articles';
  };
  App.onSave = save;
  return h('div', {}, head(isNew ? t('Nouvel article') : a.designation,
    !isNew && h('button', { class: 'btn dan', onclick: async () => { if (confirm('Supprimer cet article ?')) { await emit('article.delete', { id }); location.hash = '#/articles'; } } }, t('Supprimer')),
    h('button', { class: 'btn pri', onclick: save }, t('Enregistrer'))),
    h('div', { class: 'card' }, f.el),
    !isNew && a.stocked && h('p', { class: 'muted' }, 'Stock actuel : ', h('b', {}, String(r3(a.stock))), ' ', a.unite || ''));
}

function viewStock() {
  const S = App.S, rows = [...S.moves].reverse();
  return h('div', {}, head(t('Mouvements de stock')),
    h('p', { class: 'muted' }, 'Calculé à partir des documents validés : bons de livraison, factures, avoirs avec retour, réceptions, factures et avoirs fournisseurs.'),
    listView({
      csvName: 'mouvements-stock', rows, onOpen: r => location.hash = '#/doc/' + r.docId, cols: [
        { label: t('Date'), get: r => fdate(r.date) }, { label: 'Document', get: r => S.docs[r.docId]?.number || '' },
        { label: 'Type', get: r => (r.cancel ? 'Annulation · ' : '') + (KINDS[S.docs[r.docId]?.kind]?.label || '') }, { label: 'Tiers', get: r => S.docs[r.docId] ? partyName(S.docs[r.docId]) : '' },
        { label: t('Référence'), get: r => S.articles[r.articleId]?.ref || '' }, { label: t('Désignation'), get: r => S.articles[r.articleId]?.designation || '' },
        { label: 'Entrée', num: true, get: r => r.qty > 0 ? String(r.qty) : '' }, { label: 'Sortie', num: true, get: r => r.qty < 0 ? String(-r.qty) : '' }]
    }));
}

/* ======================= Documents (ventes et achats) ======================= */
// dans une liste avec colonne Paiement, le statut ne répète pas l'état du paiement
const listStatus = (d, showPay) => showPay && KINDS[d.kind].pay && d.status === 'validated' ? ['validated', t('Validé')] : docStatus(d);
function docsTable(docs, side, kind) {
  side = side || 'vente';
  const showPay = kind ? !!KINDS[kind].pay : docs.some(d => KINDS[d.kind].pay);
  return listView({
    rows: docs, onOpen: r => location.hash = '#/doc/' + r.id, csvName: 'documents', cols: [
      { label: t('N°'), get: r => r.number || '(brouillon)' }, { label: 'Type', get: r => KINDS[r.kind].label },
      { label: t('Date'), get: r => fdate(r.date) }, { label: t(PARTY[side].label), get: r => partyName(r) },
      ...(side === 'achat' ? [{ label: 'Réf. fournisseur', get: r => r.refFournisseur || '' }] : []),
      ...(showPay ? [{ label: t('Échéance'), get: r => KINDS[r.kind].pay ? fdate(dueDate(r)) : '' }] : []),
      { label: t('Total TTC'), num: true, get: r => fmt(r.totals.ttc) },
      ...(showPay ? [{ label: 'Reste', num: true, get: r => KINDS[r.kind].pay && isLive(r) ? fmt(r.totals.ttc - r.paid) : '' }] : []),
      { label: t('Statut'), get: r => listStatus(r, showPay)[1], cell: r => { const [c, l] = listStatus(r, showPay); return h('span', { class: 'badge ' + c }, l); } },
      ...(showPay ? [{ label: t('Paiement'), get: r => (payStatus(r) || ['', ''])[1], cell: r => { const ps = payStatus(r); return ps ? h('span', { class: 'badge ' + ps[0] }, ps[1]) : ''; } }] : [])]
  });
}
function viewDocs(kind) {
  const K = KINDS[kind]; if (!K) return h('p', {}, 'Page introuvable.');
  const docs = Object.values(App.S.docs).filter(d => d.kind === kind).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.number || '~').localeCompare(a.number || '~'));
  return h('div', {}, head(t(K.plural),
    (kind === 'bl' || kind === 'recep') && h('button', { class: 'btn', onclick: () => groupInvoice(kind) }, kind === 'bl' ? 'Facturer plusieurs BL' : 'Facturer plusieurs réceptions'),
    h('a', { class: 'btn pri', href: '#/doc/new/' + kind }, '+ ' + K.label)),
    docsTable(docs, K.side, kind));
}

// Crée un document à partir d'un ou plusieurs documents validés (devis → BL, BL → facture, facture → avoir…)
async function convertDocs(ids, toKind) {
  const S = App.S, srcs = ids.map(i => S.docs[i]).filter(Boolean);
  if (!srcs.length) return;
  const T = KINDS[toKind], first = srcs[0], nid = uid();
  const fromStock = srcs.some(s => KINDS[s.kind].stock !== 0);
  const p = {
    id: nid, kind: toKind, date: today(), [PARTY[T.side].key]: partyOf(first), lines: srcs.flatMap(s => structuredClone(s.lines || [])),
    remiseGlobale: srcs.length === 1 ? num(first.remiseGlobale) : 0, exonere: !!first.exonere, timbre: T.timbre ? S.settings.timbre : 0,
    notes: srcs.length > 1 ? 'Selon ' + srcs.map(s => s.number).join(', ') : (first.notes || ''), fromDoc: first.id, fromDocs: ids,
    refFournisseur: first.refFournisseur || '', refClient: first.refClient || '', noStock: T.retour ? false : fromStock, retour: false,
  };
  await emit('doc.save', p);
  if (!T.retour) for (const s of srcs) await emit('doc.convert', { id: s.id, to: nid });
  App.dirty = false;
  toast(T.label + ' créé(e) depuis ' + srcs.map(s => s.number).join(', '));
  location.hash = '#/doc/' + nid;
}
function groupInvoice(kind) {
  const S = App.S, K = KINDS[kind], P = PARTY[K.side], target = K.side === 'vente' ? 'facture' : 'factf';
  const open = Object.values(S.docs).filter(d => d.kind === kind && d.status === 'validated');
  const partyIds = [...new Set(open.map(partyOf))];
  if (!partyIds.length) return toast('Aucun document validé à facturer.');
  const sel = h('select', { class: 'inp' }, partyIds.map(id => h('option', { value: id }, S[P.coll][id]?.name || '?')));
  const box = h('div', { style: 'margin:12px 0;display:grid;gap:6px' });
  const draw = () => box.replaceChildren(...open.filter(d => partyOf(d) === sel.value).map(d =>
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: true, value: d.id }), `${d.number} · ${fdate(d.date)} · ${fmt(d.totals.ttc)}`)));
  sel.addEventListener('change', draw); draw();
  const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, 'Facturer plusieurs ' + K.plural.toLowerCase()), h('label', {}, t(P.label), sel), box,
    h('button', {
      class: 'btn pri', onclick: async () => {
        const ids = $$('input:checked', box).map(i => i.value);
        if (!ids.length) return toast('Cochez au moins un document.');
        m.close(); await convertDocs(ids, target);
      }
    }, 'Créer la facture')));
}

function viewDocEditor(id, newKind) {
  const S = App.S;
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let doc;
  if (id) { doc = S.docs[id]; if (!doc) return h('p', {}, 'Document introuvable.'); doc = structuredClone(doc); }
  else {
    const K0 = KINDS[newKind]; if (!K0) return h('p', {}, 'Type de document inconnu.');
    doc = { id: uid(), kind: newKind, date: today(), [PARTY[K0.side].key]: params.get('party') || params.get('client') || '', lines: [], remiseGlobale: 0, timbre: K0.timbre ? S.settings.timbre : 0, notes: S.settings.notes || '', status: 'draft', _new: true };
  }
  const K = KINDS[doc.kind], side = K.side, P = PARTY[side], parties = S[P.coll];
  const ro = doc.status !== 'draft';
  const priceOf = a => side === 'achat' ? num(a.pa) : num(a.pu);
  const partyRemise = () => num(parties[partyOf(doc)]?.remiseDefaut);
  const blank = () => ({ articleId: '', designation: '', qty: 1, pu: 0, remise: partyRemise(), tva: S.settings.tvaRates[0], fodec: side === 'vente' && !!S.settings.fodecDefault });
  if (!doc.lines.length && !ro) doc.lines.push(blank());

  const artList = h('datalist', { id: 'art-list' }, Object.values(S.articles).filter(a => !a.archived).map(a => h('option', { value: a.ref + ' — ' + a.designation })));
  const findArt = v => { v = (v || '').trim().toLowerCase(); if (!v) return null; return Object.values(S.articles).find(a => (a.ref + ' — ' + a.designation).toLowerCase() === v || (a.ref || '').toLowerCase() === v || (a.barcode && a.barcode.toLowerCase() === v) || a.designation.toLowerCase() === v); };
  const fillFromArt = (l, a) => { Object.assign(l, { articleId: a.id, designation: a.designation, pu: priceOf(a), tva: parties[partyOf(doc)]?.exonere ? 0 : num(a.tva), fodec: !!a.fodec, remise: num(l.remise) || partyRemise() }); };

  // En-tête
  const partySel = h('select', { class: 'inp', disabled: ro, autofocus: !ro && !partyOf(doc) },
    h('option', { value: '' }, '—'), Object.values(parties).filter(c => !c.archived || c.id === partyOf(doc)).sort((a, b) => a.name.localeCompare(b.name)).map(c => h('option', { value: c.id, selected: c.id === partyOf(doc) }, c.name)));
  const dateInp = h('input', { class: 'inp', type: 'date', value: doc.date, disabled: ro });
  const exo = h('input', { type: 'checkbox', checked: !!doc.exonere, disabled: ro });
  const retour = h('input', { type: 'checkbox', checked: !!doc.retour, disabled: ro });
  const refF = h('input', { class: 'inp', value: doc.refFournisseur || '', disabled: ro, placeholder: K.pay ? 'N° de sa facture' : 'N° de son document' });
  // échéance = date + délai du tiers, tant qu'elle n'a pas été saisie à la main
  const autoDue = () => { if (!doc.date) return ''; const x = new Date(doc.date + 'T12:00:00'); x.setDate(x.getDate() + num(parties[partyOf(doc)]?.delai)); return x.toISOString().slice(0, 10); };
  let echManual = !!doc.echeance && doc.echeance !== autoDue();
  if (K.pay && !ro && !doc.echeance && partyOf(doc)) doc.echeance = autoDue();
  const echInp = h('input', { class: 'inp', type: 'date', value: doc.echeance || '', disabled: ro });
  echInp.addEventListener('change', () => { doc.echeance = echInp.value; echManual = !!echInp.value; App.dirty = true; });
  const updDue = () => { if (K.pay && !echManual) { doc.echeance = autoDue(); echInp.value = doc.echeance; } };
  const refC = h('input', { class: 'inp', value: doc.refClient || '', disabled: ro, placeholder: 'Bon de commande du client…' });
  refC.addEventListener('input', () => { doc.refClient = refC.value; });
  partySel.addEventListener('change', () => {
    doc[P.key] = partySel.value; const pp = parties[doc[P.key]];
    if (pp?.exonere) { exo.checked = doc.exonere = true; }
    for (const l of doc.lines) if (!l.designation && !l.articleId) l.remise = partyRemise();
    redrawLines(); refreshTotals(); updDue();
  });
  dateInp.addEventListener('change', () => { doc.date = dateInp.value; updDue(); });
  exo.addEventListener('change', () => { doc.exonere = exo.checked; refreshTotals(); });
  retour.addEventListener('change', () => { doc.retour = retour.checked; App.dirty = true; });
  refF.addEventListener('input', () => { doc.refFournisseur = refF.value; });

  // Lignes
  const tbody = h('tbody');
  const rowEl = (l, i) => {
    const tot = h('td', { class: 'num c-tot' }, fmt(lineHT(l)));
    const inp = (k, cls, type = 'text') => {
      const el = h('input', { value: l[k], disabled: ro, class: type === 'num' ? 'num' : '', inputmode: type === 'num' ? 'decimal' : null });
      el.addEventListener('input', () => { l[k] = type === 'num' ? num(el.value) : el.value; tot.textContent = fmt(lineHT(l)); refreshTotals(); App.dirty = true; });
      return h('td', { class: cls }, el);
    };
    const art = h('input', { list: 'art-list', value: S.articles[l.articleId]?.ref || '', placeholder: 'Réf. ou nom', disabled: ro });
    art.addEventListener('change', () => { const a = findArt(art.value); if (a) { fillFromArt(l, a); art.value = a.ref; redrawLines(i, 2); refreshTotals(); } });
    const tva = h('select', { disabled: ro }, [...new Set([...S.settings.tvaRates, num(l.tva)])].map(r => h('option', { value: r, selected: num(r) === num(l.tva) }, r)));
    tva.addEventListener('change', () => { l.tva = num(tva.value); refreshTotals(); App.dirty = true; });
    const fod = h('input', { type: 'checkbox', checked: !!l.fodec, disabled: ro, style: 'width:auto' });
    fod.addEventListener('change', () => { l.fodec = fod.checked; refreshTotals(); App.dirty = true; });
    return h('tr', {}, h('td', { class: 'c-art' }, art), inp('designation', ''), inp('qty', 'c-q', 'num'), inp('pu', 'c-pu', 'num'), inp('remise', 'c-r', 'num'),
      h('td', { class: 'c-tva' }, tva), h('td', { class: 'c-f' }, fod), tot,
      h('td', {}, !ro && h('button', { class: 'btn sm', tabindex: -1, title: 'Supprimer la ligne', onclick: () => { doc.lines.splice(i, 1); if (!doc.lines.length) doc.lines.push(blank()); redrawLines(); refreshTotals(); } }, '×')));
  };
  const redrawLines = (focusRow, focusCol) => {
    tbody.replaceChildren(...doc.lines.map(rowEl));
    if (focusRow != null) { const tr = tbody.children[focusRow]; const el = tr && $$('input,select', tr)[focusCol || 0]; if (el) { el.focus(); el.select && el.select(); } }
  };
  redrawLines();
  const addLine = () => { doc.lines.push(blank()); redrawLines(doc.lines.length - 1, 0); };

  // Scan code-barres / référence
  const scan = h('input', { class: 'inp', placeholder: 'Scanner un code-barres ou taper une référence puis Entrée', disabled: ro, style: 'max-width:480px;margin:14px 0 8px' });
  scan.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return; e.preventDefault(); e.stopPropagation();
    const a = findArt(scan.value); if (!a) { toast('Article introuvable'); return; }
    const ex = doc.lines.find(l => l.articleId === a.id);
    if (ex) ex.qty = num(ex.qty) + 1;
    else { let l = doc.lines[doc.lines.length - 1]; if (!l || l.designation) { l = blank(); doc.lines.push(l); } fillFromArt(l, a); }
    scan.value = ''; redrawLines(); refreshTotals(); App.dirty = true;
  });

  // Pied
  const remG = h('input', { class: 'inp num', value: doc.remiseGlobale || 0, disabled: ro });
  remG.addEventListener('input', () => { doc.remiseGlobale = num(remG.value); refreshTotals(); });
  const timbre = h('input', { class: 'inp num', value: fmt(doc.timbre ?? 0).replace(/\s/g, ''), disabled: ro });
  timbre.addEventListener('input', () => { doc.timbre = num(timbre.value); refreshTotals(); });
  const notes = h('textarea', { class: 'inp', disabled: ro }, doc.notes || '');
  notes.addEventListener('input', () => { doc.notes = notes.value; App.dirty = true; });
  const totBox = h('div', { class: 'card totals' }), words = h('p', { class: 'muted' });
  const refreshTotals = () => {
    const T = ro ? doc.totals : computeTotals(doc, S.settings);
    totBox.replaceChildren(...[
      h('div', {}, h('span', {}, 'Total brut HT'), h('span', {}, fmt(T.brut))),
      T.remise ? h('div', {}, h('span', {}, 'Remise'), h('span', {}, '-' + fmt(T.remise))) : null,
      h('div', {}, h('span', {}, 'Total HT net'), h('span', {}, fmt(T.htNet))),
      T.fodec ? h('div', {}, h('span', {}, `FODEC ${S.settings.fodecRate} %`), h('span', {}, fmt(T.fodec))) : null,
      Object.entries(T.tva).filter(([r]) => num(r) > 0).map(([r, x]) => h('div', {}, h('span', {}, `TVA ${r} %`), h('span', {}, fmt(x.montant)))),
      T.timbre ? h('div', {}, h('span', {}, 'Droit de timbre'), h('span', {}, fmt(T.timbre))) : null,
      h('div', { class: 'big' }, h('span', {}, t('Total TTC')), h('span', {}, fmt(T.ttc)))].flat(Infinity).filter(Boolean));
    words.textContent = amountWords(T.ttc);
  };
  refreshTotals();

  // Actions
  const collect = () => { doc.lines = doc.lines.filter(l => l.designation || l.articleId); const { _new, totals, paid, ...rest } = doc; return rest; };
  const duplicate = async () => {
    if (!ro && App.dirty) await save(true);
    const src = App.S.docs[doc.id] || doc, nid = uid();
    await emit('doc.save', { id: nid, kind: src.kind, date: today(), [P.key]: partyOf(src), lines: structuredClone(src.lines || []), remiseGlobale: num(src.remiseGlobale),
      exonere: !!src.exonere, timbre: K.timbre ? S.settings.timbre : 0, notes: src.notes || '', refClient: '', refFournisseur: '' });
    App.dirty = false; toast('Copie créée (brouillon)'); location.hash = '#/doc/' + nid;
  };
  const cancelDoc = async () => {
    const cur = App.S.docs[doc.id];
    if (Object.values(App.S.payments).some(p => allocsOf(p).some(a => a.docId === doc.id))) return toast('Supprimez d\'abord les règlements de ce document.');
    if (Object.values(App.S.docs).some(a => a.fromDoc === doc.id && KINDS[a.kind].retour && isLive(a))) return toast('Un avoir validé est lié à ce document : annulez-le d\'abord.');
    const reason = prompt(`Annuler ${K.label.toLowerCase()} ${cur.number} ? Le numéro est conservé, le document est marqué « Annulé » et ses effets (stock, solde) sont retirés.\n\nMotif de l'annulation :`);
    if (reason == null) return;
    if (!reason.trim()) return toast('Indiquez un motif.');
    await emit('doc.cancel', { id: doc.id, number: cur.number, reason: reason.trim() });
    toast(cur.number + ' annulé'); render();
  };
  const check = (forValidate) => {
    if (!partyOf(doc) && (K.pay || forValidate)) { toast('Choisissez un ' + P.label.toLowerCase() + '.'); partySel.focus(); return false; }
    if (forValidate && !doc.lines.some(l => l.designation)) { toast('Ajoutez au moins une ligne.'); return false; }
    if (forValidate && S.settings.blockNegativeStock && K.stock < 0 && !doc.noStock && (!K.retour || doc.retour)) {
      for (const l of doc.lines) { const a = S.articles[l.articleId]; if (a && a.stocked && a.stock - num(l.qty) < 0) { toast(`Stock insuffisant : ${a.designation}`); return false; } }
    }
    return true;
  };
  const save = async (silent) => {
    if (ro || !check(false)) return false;
    await emit('doc.save', collect()); App.dirty = false;
    if (!silent) { toast('Enregistré'); if (doc._new) location.replace('#/doc/' + doc.id); }
    return true;
  };
  const doValidate = async () => {
    if (!(await save(true))) return false;
    const series = await ensureSeries();
    await emit('doc.validate', { id: doc.id, number: nextNumber(doc.kind, doc.date, series), totals: computeTotals(App.S.docs[doc.id], App.S.settings) });
    return true;
  };
  const validate = async () => {
    if (ro || !check(true)) return;
    if (!confirm(`Valider ce document (${K.label.toLowerCase()}) ? Il recevra son numéro définitif et ne pourra plus être modifié.`)) return;
    if (!(await doValidate())) return;
    toast('Validé : ' + App.S.docs[doc.id].number); location.hash = '#/doc/' + doc.id; render();
  };
  const convert = async (tk) => {
    if (!ro) { if (!check(true) || !(await doValidate())) return; }
    await convertDocs([doc.id], tk);
  };
  const print = async () => { if (!ro && App.dirty) await save(true); printDoc(App.S.docs[doc.id] || { ...doc, totals: computeTotals(doc, S.settings) }); };
  App.onSave = () => save(); App.onValidate = validate; App.onPrint = print;
  if (K.pay && isLive(doc)) App.onPay = () => partyPaymentModal(P.type, partyOf(doc), doc.id);

  const editor = h('div', {},
    h('div', { class: 'card' }, h('div', { class: 'form' },
      h('label', { class: 'w2' }, t(P.label) + (K.pay ? ' *' : ''), h('div', { style: 'display:flex;gap:6px' }, partySel, !ro && h('button', { class: 'btn', title: t(PT[P.type].newLabel), onclick: () => quickParty(P.type) }, '+'))),
      h('label', {}, t('Date'), dateInp),
      side === 'achat' ? h('label', {}, 'Référence fournisseur', refF) : h('label', {}, 'Référence client', refC),
      K.pay ? h('label', {}, t('Échéance'), echInp) : null,
      h('label', { class: 'chk' }, exo, side === 'achat' ? 'Achat en suspension de TVA' : 'Exonération / suspension de TVA'),
      K.retour && h('label', { class: 'chk' }, retour, side === 'vente' ? 'Retour de marchandise : remettre les articles en stock' : 'Retour au fournisseur : sortir les articles du stock'),
      doc.noStock && h('p', { class: 'muted w4', style: 'margin:0' }, 'Le stock a déjà été mouvementé par le document d\'origine.'),
      side === 'vente' && doc.exonere && parties[partyOf(doc)]?.exoRef && h('p', { class: 'muted w4', style: 'margin:0' }, 'Attestation d\'exonération : ' + parties[partyOf(doc)].exoRef))),
    scan,
    h('div', { class: 'card', style: 'padding:6px' }, h('table', { class: 't lines' },
      h('thead', {}, h('tr', {}, ['Article', t('Désignation'), 'Qté', 'P.U. HT', 'Remise %', 'TVA %', 'FODEC', t('Total HT'), ''].map((x, i) => h('th', { class: [2, 3, 4, 7].includes(i) ? 'num' : '' }, x)))), tbody),
      !ro && h('button', { class: 'btn sm', style: 'margin:6px', onclick: addLine }, '+ Ligne')),
    artList,
    h('div', { style: 'display:flex;gap:16px;margin-top:14px;align-items:flex-start;flex-wrap:wrap' },
      h('div', { style: 'flex:1;min-width:280px' },
        h('div', { class: 'form', style: 'grid-template-columns:1fr 1fr' },
          h('label', {}, 'Remise globale %', remG), K.timbre ? h('label', {}, 'Droit de timbre', timbre) : h('span'),
          h('label', { class: 'w4' }, 'Notes imprimées', notes)),
        words),
      totBox),
    K.pay && ro && doc.status !== 'cancelled' ? paymentsBlock(doc) : null);

  // Entrée = champ suivant ; dernière cellule => nouvelle ligne
  editor.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.target.tagName === 'TEXTAREA' || e.target === scan || e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    const fields = $$('input:not([disabled]):not([type=checkbox]),select:not([disabled])', editor).filter(x => x !== scan && x.offsetParent);
    const i = fields.indexOf(e.target);
    const inLines = tbody.contains(e.target);
    const lastOfLines = inLines && e.target.closest('tr') === tbody.lastElementChild && $$('input:not([type=checkbox]),select', e.target.closest('tr')).pop() === e.target;
    if (lastOfLines) return addLine();
    if (i >= 0 && fields[i + 1]) { fields[i + 1].focus(); fields[i + 1].select && fields[i + 1].select(); }
  });
  editor.addEventListener('input', () => { if (!ro) App.dirty = true; });

  const [sc, sl] = doc._new ? ['draft', t('Brouillon')] : docStatus(S.docs[doc.id]);
  const title = doc.number ? K.label + ' ' + doc.number : (doc._new ? K.label + ' · nouveau' : K.label + ' (brouillon)');
  const srcLinks = (doc.fromDocs || (doc.fromDoc ? [doc.fromDoc] : [])).map(i => S.docs[i]).filter(Boolean);
  const avoirs = Object.values(S.docs).filter(a => a.fromDoc === doc.id && KINDS[a.kind].retour);
  const convs = doc.status === 'cancelled' ? [] : (K.conv || []).filter(tk => KINDS[tk].retour ? ro && doc.status !== 'draft' : doc.status !== 'converted');
  const canCancel = doc.status === 'validated';
  return h('div', {}, head(title, h('span', { class: 'badge ' + sc }, sl),
    srcLinks.map(s => h('a', { class: 'btn sm', href: '#/doc/' + s.id }, '↩ ' + s.number)),
    doc.convertedTo && S.docs[doc.convertedTo] && h('a', { class: 'btn sm', href: '#/doc/' + doc.convertedTo }, '→ ' + (S.docs[doc.convertedTo].number || KINDS[S.docs[doc.convertedTo].kind].label)),
    avoirs.map(a => h('a', { class: 'btn sm', href: '#/doc/' + a.id }, '→ ' + (a.number || 'Avoir brouillon'))),
    !ro && !doc._new && h('button', { class: 'btn dan', onclick: async () => { if (confirm('Supprimer ce brouillon ?')) { await emit('doc.delete', { id: doc.id }); App.dirty = false; location.hash = '#/docs/' + doc.kind; } } }, t('Supprimer')),
    h('button', { class: 'btn', onclick: print }, t('Imprimer / PDF')),
    !doc._new && h('button', { class: 'btn', onclick: duplicate, title: 'Créer un brouillon identique' }, t('Dupliquer')),
    canCancel && h('button', { class: 'btn dan', onclick: cancelDoc }, t('Annuler le document')),
    convs.map(tk => h('button', { class: 'btn', onclick: () => convert(tk) }, (KINDS[tk].retour ? 'Créer un ' : '→ ') + KINDS[tk].label.toLowerCase())),
    !ro && h('button', { class: 'btn', onclick: () => save() }, t('Enregistrer')),
    !ro && h('button', { class: 'btn pri', onclick: validate }, t('Valider'))),
    doc.status === 'cancelled' && h('div', { class: 'warn' }, `Document annulé le ${fdt(doc.cancelledAt)}${App.S.users[doc.cancelledBy] ? ' par ' + App.S.users[doc.cancelledBy].name : ''} · motif : ${doc.cancelReason || '—'}. Il n'a plus d'effet sur le stock ni sur le solde.`),
    editor);
}
function quickParty(type) {
  const P = PT[type], f = buildForm(PARTY_FIELDS(type).slice(0, 6), {});
  const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, t(P.newLabel)), f.el,
    h('div', { style: 'display:flex;gap:8px;margin-top:14px' }, h('button', {
      class: 'btn pri', onclick: async () => {
        const v = f.values(); if (!v.name) return toast('Le nom est obligatoire.');
        const id = uid(); await emit(P.ev + '.upsert', { id, ...v, code: v.code || nextPartyCode(type) });
        const sel = $('.content select'); m.close();
        if (sel) { sel.append(h('option', { value: id }, v.name)); sel.value = id; sel.dispatchEvent(new Event('change')); }
      }
    }, t('Enregistrer')), h('button', { class: 'btn', onclick: () => m.close() }, 'Annuler'))));
  setTimeout(() => $('.modal input')?.focus(), 30);
}

/* ======================= Règlements et retenues à la source ======================= */
const MODES = ['Espèces', 'Chèque', 'Virement', 'Traite', 'Carte', 'Autre'];
const payDocs = p => allocsOf(p).map(a => App.S.docs[a.docId]?.number).filter(Boolean);
// Factures ouvertes d'un tiers, la plus ancienne d'abord
function openInvoices(type, partyId) {
  const side = PT[type].side;
  return Object.values(App.S.docs).filter(d => KINDS[d.kind].pay && KINDS[d.kind].side === side && partyOf(d) === partyId && isLive(d) && d.totals.ttc - d.paid > 0.0005)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.validatedAt || '').localeCompare(b.validatedAt || '') || (a.number || '').localeCompare(b.number || ''));
}
// Retenue proposée par défaut : seuil atteint, fournisseur soumis, pas encore de retenue sur cette facture
function autoRetenue(doc) {
  const rets = App.S.settings.retenues || [], sup = App.S.suppliers[partyOf(doc)];
  const already = Object.values(App.S.payments).some(p => allocsOf(p).some(a => a.docId === doc.id && num(a.retenue)));
  return !already && sup?.retenueDefaut !== false ? rets.findIndex(r => r.min > 0 && doc.totals.ttc >= r.min) : -1;
}
const retAlloc = (doc, r, amount) => r ? { retenue: r3(doc.totals.ttc * num(r.rate) / 100), retenueRate: num(r.rate), retenueLabel: r.label, retenueBase: doc.totals.ttc, retenueCode: guessTejCode(r) } : { retenue: 0, retenueRate: 0, retenueLabel: '', retenueBase: 0, retenueCode: '' };
async function nextReceiptNumber(date) {
  const s = await ensureSeries(), base = `REC-${s}-${(date || today()).slice(0, 4)}-`;
  let max = 0; for (const p of Object.values(App.S.payments)) if ((p.number || '').startsWith(base)) max = Math.max(max, parseInt(p.number.slice(base.length)) || 0);
  return base + String(max + 1).padStart(4, '0');
}
async function savePayment(type, partyId, v, allocs) {
  const retenue = r3(allocs.reduce((s, a) => s + num(a.retenue), 0));
  const p = { id: uid(), number: await nextReceiptNumber(v.date), party: type, partyId, ...(type === 'client' ? { clientId: partyId } : {}), ...v, amount: r3(v.amount), retenue, allocs };
  await emit('payment.add', p);
  return App.S.payments[p.id];
}
function paymentsBlock(doc) {
  const S = App.S, pays = Object.values(S.payments).filter(p => allocsOf(p).some(a => a.docId === doc.id));
  const avoirs = Object.values(S.docs).filter(a => a.fromDoc === doc.id && KINDS[a.kind].retour && isLive(a));
  const reste = r3(doc.totals.ttc - doc.paid), type = KINDS[doc.kind].side === 'achat' ? 'fournisseur' : 'client';
  return h('div', { class: 'card', style: 'margin-top:16px' },
    h('div', { class: 'hrow', style: 'margin:0 0 8px' }, h('b', {}, 'Règlements'), h('span', { class: 'sp' }), h('span', {}, 'Reste à payer : ', h('b', {}, fmt(reste))),
      reste > 0.0005 && h('button', { class: 'btn sm', onclick: () => partyPaymentModal(type, partyOf(doc), doc.id), title: 'Régler plusieurs factures de ce tiers (Alt+R)' }, 'Plusieurs factures'),
      reste > 0.0005 && h('button', { class: 'btn pri sm', onclick: () => paymentModal(doc) }, '+ Règlement')),
    pays.length || avoirs.length ? h('table', { class: 't' }, h('tbody', {},
      pays.map(p => {
        const a = allocsOf(p).find(x => x.docId === doc.id), multi = allocsOf(p).length > 1 || num(p.amount) > num(a.amount) + 0.0005;
        const ent = retPayments().find(x => x.payId === p.id && x.docId === doc.id);
        return h('tr', {}, h('td', {}, fdate(p.date)), h('td', {}, p.mode + (p.bank ? ' · ' + p.bank : '')), h('td', {}, p.ref || ''),
          h('td', {}, num(a.retenue) ? `Retenue ${a.retenueRate} % : ${fmt(a.retenue)}` : '', multi ? h('span', { class: 'muted' }, ` (règlement de ${fmt(p.amount)} réparti)`) : ''),
          h('td', { class: 'num' }, fmt(a.amount)),
          h('td', { class: 'num' }, h('button', { class: 'btn sm', onclick: () => printReceipt(p) }, t('Reçu')), ' ',
            ent ? h('button', { class: 'btn sm', onclick: () => printRetenue(ent) }, 'Certificat') : null, ' ',
            h('button', { class: 'btn sm dan', onclick: () => deletePayment(p) }, '×')));
      }),
      avoirs.map(a => h('tr', {}, h('td', {}, fdate(a.date)), h('td', {}, 'Avoir'), h('td', {}, h('a', { href: '#/doc/' + a.id }, a.number)), h('td', {}), h('td', { class: 'num' }, fmt(a.totals.ttc)), h('td', {}))))) : h('p', { class: 'muted' }, 'Aucun règlement.'));
}
async function deletePayment(p, after) {
  const n = allocsOf(p).length;
  if (!confirm(n > 1 ? `Ce règlement est réparti sur ${n} factures (${payDocs(p).join(', ')}). Le supprimer entièrement ?` : 'Supprimer ce règlement ?')) return;
  await emit('payment.delete', { id: p.id, number: p.number || '' }); after && after(); render();
}
const payFields = (amountDef) => [
  { k: 'amount', label: 'Montant payé', type: 'number', def: amountDef, autofocus: true }, { k: 'date', label: 'Date', type: 'date', def: today() },
  { k: 'mode', label: 'Mode', type: 'select', options: MODES.map(m => [m, m]) }, { k: 'bank', label: 'Banque émettrice (chèque, traite)' },
  { k: 'ref', label: 'N° chèque / référence' }, { k: 'echeance', label: 'Échéance (chèque, traite)', type: 'date' }, { k: 'notes', label: 'Note', w: 2 },
];
// Règlement d'une seule facture (depuis la facture)
function paymentModal(doc) {
  const S = App.S, side = KINDS[doc.kind].side, reste = r3(doc.totals.ttc - doc.paid), type = side === 'achat' ? 'fournisseur' : 'client';
  const rets = S.settings.retenues || [], auto = side === 'achat' ? autoRetenue(doc) : -1;
  const fields = payFields(reste);
  if (side === 'achat') fields.push({ k: 'ret', label: 'Retenue à la source', type: 'select', w: 2, def: auto >= 0 ? String(auto) : '', options: [['', 'Aucune'], ...rets.map((r, i) => [String(i), `${r.label} (${r.rate} %)`])] });
  const f = buildForm(fields, {});
  const info = h('p', { class: 'muted' });
  const upd = () => {
    const r = rets[f.inputs.ret.value], ret = r ? r3(doc.totals.ttc * num(r.rate) / 100) : 0;
    f.inputs.amount.value = fmt(Math.max(0, reste - ret)).replace(/\s/g, '');
    info.textContent = r ? `Retenue ${r.rate} % sur ${fmt(doc.totals.ttc)} TTC = ${fmt(ret)} · net à payer ${fmt(reste - ret)}` : '';
  };
  if (side === 'achat') { f.inputs.ret.addEventListener('change', upd); upd(); }
  const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, 'Règlement · ' + doc.number), f.el, info,
    h('div', { style: 'display:flex;gap:8px;margin-top:14px' }, h('button', {
      class: 'btn pri', onclick: async () => {
        const v = f.values(); const r = side === 'achat' ? rets[v.ret] : null; delete v.ret;
        const ra = retAlloc(doc, r);
        if (v.amount <= 0 && !ra.retenue) return toast('Montant invalide');
        if (v.amount + ra.retenue > reste + 0.0005 && !confirm(`Le montant dépasse le reste à payer (${fmt(reste)}). L'excédent restera en avance sur le compte du tiers. Continuer ?`)) return;
        const imput = r3(Math.min(v.amount, Math.max(0, reste - ra.retenue)));
        m.close(); const p = await savePayment(type, partyOf(doc), v, [{ docId: doc.id, amount: imput, ...ra }]);
        toast('Règlement enregistré · ' + p.number); render();
      }
    }, t('Enregistrer')), h('button', { class: 'btn', onclick: () => m.close() }, 'Annuler'))));
  setTimeout(() => $('.modal input')?.select(), 30);
}
// Règlement d'un tiers réparti sur plusieurs factures (la plus ancienne d'abord, modifiable par facture)
function partyPaymentModal(type, partyId, presetDocId) {
  const S = App.S, P = PT[type], rets = S.settings.retenues || [], parties = S[P.coll];
  const partySel = h('select', { class: 'inp' }, h('option', { value: '' }, '—'),
    Object.values(parties).filter(c => !c.archived || c.id === partyId).sort((a, b) => a.name.localeCompare(b.name)).map(c => h('option', { value: c.id, selected: c.id === partyId }, c.name)));
  const f = buildForm(payFields(0), {});
  const box = h('div'), sum = h('p', { class: 'muted', style: 'margin:8px 0 0' });
  let rows = [], touched = false;
  const needOf = r => r3(Math.max(0, r.reste - retAlloc(r.d, rets[r.ret]).retenue));
  const defAmount = () => r3(rows.filter(r => !presetDocId || r.d.id === presetDocId).reduce((s, r) => s + needOf(r), 0));
  const distribute = () => {
    let left = num(f.inputs.amount.value);
    for (const r of rows) { const a = r3(Math.min(needOf(r), Math.max(0, left))); r.alloc = a; left = r3(left - a); }
  };
  const summary = () => {
    const amount = num(f.inputs.amount.value), alloc = rows.reduce((s, r) => s + r.alloc, 0);
    const ret = rows.filter(r => r.alloc > 0).reduce((s, r) => s + retAlloc(r.d, rets[r.ret]).retenue, 0), due = rows.reduce((s, r) => s + r.reste, 0);
    const extra = r3(amount - alloc);
    sum.replaceChildren(`Total dû : ${fmt(due)} · imputé : ${fmt(alloc)}`, ret ? ` · retenues : ${fmt(ret)}` : '',
      extra > 0.0005 ? h('b', { style: 'color:var(--warn)' }, ` · non imputé : ${fmt(extra)} (avance sur le compte)`) : '', extra < -0.0005 ? h('b', { style: 'color:var(--err)' }, ' · les montants imputés dépassent le montant payé') : '');
  };
  const draw = () => {
    if (!rows.length) { box.replaceChildren(h('p', { class: 'muted' }, partySel.value ? 'Aucune facture ouverte pour ce tiers : le montant sera enregistré comme avance.' : 'Choisissez un tiers.')); summary(); return; }
    box.replaceChildren(h('div', { style: 'overflow:auto' }, h('table', { class: 't' },
      h('thead', {}, h('tr', {}, ['Facture', 'Date', t('Échéance'), 'Reste', ...(type === 'fournisseur' ? ['Retenue'] : []), 'Imputé'].map((x, i) => h('th', { class: i === 3 || x === 'Imputé' ? 'num' : '' }, x)))),
      h('tbody', {}, rows.map(r => {
        const inp = h('input', { class: 'num alloc', value: r.alloc ? fmt(r.alloc).replace(/\s/g, '') : '0', inputmode: 'decimal', style: 'max-width:120px' });
        inp.addEventListener('change', () => { r.alloc = r3(Math.max(0, num(inp.value))); if (r.alloc > needOf(r) + 0.0005) { toast('Montant supérieur au reste de ' + r.d.number); r.alloc = needOf(r); inp.value = fmt(r.alloc).replace(/\s/g, ''); } touched = true; f.inputs.amount.value = fmt(rows.reduce((s, x) => s + x.alloc, 0)).replace(/\s/g, ''); summary(); });
        const rs = type === 'fournisseur' ? h('select', {}, h('option', { value: '' }, 'Aucune'), rets.map((x, i) => h('option', { value: String(i), selected: String(i) === String(r.ret) }, `${x.rate} % · ${x.label}`))) : null;
        rs && rs.addEventListener('change', () => { r.ret = rs.value; if (!touched) f.inputs.amount.value = fmt(defAmount()).replace(/\s/g, ''); distribute(); draw(); });
        return h('tr', {}, h('td', {}, r.d.number), h('td', {}, fdate(r.d.date)), h('td', { style: dueDate(r.d) < today() ? 'color:var(--err)' : '' }, fdate(dueDate(r.d))),
          h('td', { class: 'num' }, fmt(r.reste)), rs ? h('td', { style: 'max-width:180px' }, rs) : null, h('td', { class: 'num' }, inp));
      }))))); summary();
  };
  const load = () => {
    let list = partySel.value ? openInvoices(type, partySel.value) : [];
    if (presetDocId) list = [...list.filter(d => d.id === presetDocId), ...list.filter(d => d.id !== presetDocId)];
    rows = list.map(d => { const a = type === 'fournisseur' ? autoRetenue(d) : -1; return { d, reste: r3(d.totals.ttc - d.paid), ret: a >= 0 ? String(a) : '', alloc: 0 }; });
    touched = false; f.inputs.amount.value = fmt(defAmount()).replace(/\s/g, ''); distribute(); draw();
  };
  partySel.addEventListener('change', () => { presetDocId = null; load(); });
  f.inputs.amount.addEventListener('input', () => { touched = true; distribute(); draw(); });
  const save = async () => {
    const pid = partySel.value; if (!pid) return toast('Choisissez un ' + P.label.toLowerCase() + '.');
    const v = f.values(), used = rows.filter(r => r.alloc > 0);
    const allocs = used.map(r => ({ docId: r.d.id, amount: r3(r.alloc), ...retAlloc(r.d, rets[r.ret]) }));
    const tot = allocs.reduce((s, a) => s + a.amount, 0);
    if (v.amount <= 0 && !allocs.some(a => a.retenue)) return toast('Montant invalide');
    if (tot > v.amount + 0.0005) return toast('Les montants imputés dépassent le montant payé.');
    if (v.amount - tot > 0.0005 && !confirm(`${fmt(v.amount - tot)} ne sont imputés à aucune facture et resteront en avance sur le compte. Continuer ?`)) return;
    m.close(); const p = await savePayment(type, pid, v, allocs);
    toast('Règlement enregistré · ' + p.number); render(); paymentDetail(p);
  };
  const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, t('Nouveau règlement') + ' · ' + t(P.label)),
    h('div', { class: 'form' }, h('label', { class: 'w4' }, t(P.label), partySel)), h('div', { style: 'margin-top:10px' }, f.el),
    h('h4', { style: 'margin:14px 0 6px' }, 'Factures ouvertes (la plus ancienne d\'abord)'), box, sum,
    h('div', { style: 'display:flex;gap:8px;margin-top:14px' }, h('button', { class: 'btn pri', onclick: save }, t('Enregistrer')), h('button', { class: 'btn', onclick: () => m.close() }, 'Annuler'))));
  m.querySelector('.modal').style.width = 'min(820px,96vw)';
  load();
  setTimeout(() => (partySel.value ? f.inputs.amount : partySel).focus(), 30);
}
function paymentDetail(p) {
  const S = App.S, type = p.party || 'client', P = PT[type], party = S[P.coll][p.partyId || p.clientId] || {};
  const ents = retPayments().filter(x => x.payId === p.id);
  const allocs = allocsOf(p), extra = r3(num(p.amount) - allocs.reduce((s, a) => s + num(a.amount), 0));
  const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, 'Règlement ' + (p.number || '') + ' · ' + (party.name || '')),
    h('p', {}, `${fdate(p.date)} · ${p.mode}${p.bank ? ' · ' + p.bank : ''}${p.ref ? ' · n° ' + p.ref : ''}${p.echeance ? ' · échéance ' + fdate(p.echeance) : ''}`),
    h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Facture'), h('th', { class: 'num' }, 'Imputé'), h('th', { class: 'num' }, 'Retenue'))),
      h('tbody', {}, allocs.map(a => h('tr', {}, h('td', {}, h('a', { href: '#/doc/' + a.docId, onclick: () => m.close() }, S.docs[a.docId]?.number || '?')), h('td', { class: 'num' }, fmt(a.amount)), h('td', { class: 'num' }, num(a.retenue) ? fmt(a.retenue) : ''))),
        extra > 0.0005 ? h('tr', {}, h('td', {}, 'Non imputé (avance)'), h('td', { class: 'num' }, fmt(extra)), h('td', {})) : null,
        h('tr', {}, h('th', {}, 'Total payé'), h('th', { class: 'num' }, fmt(p.amount)), h('th', { class: 'num' }, num(p.retenue) ? fmt(p.retenue) : '')))),
    p.notes ? h('p', { class: 'muted' }, p.notes) : null,
    h('div', { style: 'display:flex;gap:8px;margin-top:14px;flex-wrap:wrap' },
      h('button', { class: 'btn pri', onclick: () => printReceipt(p) }, 'Imprimer le ' + (type === 'client' ? 'reçu' : 'avis de règlement')),
      ents.map(x => h('button', { class: 'btn', onclick: () => printRetenue(x) }, 'Certificat ' + (S.docs[x.docId]?.number || ''))),
      h('button', { class: 'btn dan', onclick: () => deletePayment(p, () => m.close()) }, t('Supprimer')),
      h('button', { class: 'btn', onclick: () => m.close() }, 'Fermer'))));
}
function paymentsTable(rows, type) {
  const S = App.S, P = PT[type];
  rows = [...rows].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return listView({
    csvName: 'reglements-' + type, rows, onOpen: r => paymentDetail(r), cols: [
      { label: 'N°', get: r => r.number || '' }, { label: t('Date'), get: r => fdate(r.date) }, { label: t(P.label), get: r => S[P.coll][r.partyId || r.clientId]?.name || '' },
      { label: 'Factures', get: r => payDocs(r).join(', ') }, { label: 'Mode', get: r => r.mode }, { label: 'Banque', get: r => r.bank || '' }, { label: 'Référence', get: r => r.ref || '' },
      { label: 'Échéance', get: r => fdate(r.echeance) },
      ...(type === 'fournisseur' ? [{ label: 'Retenue', num: true, get: r => num(r.retenue) ? fmt(r.retenue) : '' }] : []),
      { label: 'Montant', num: true, get: r => fmt(r.amount) }]
  });
}
function viewPayments(party) {
  const S = App.S, side = party === 'fournisseur' ? 'achat' : 'vente';
  const rows = Object.values(S.payments).filter(p => (p.party || 'client') === party);
  const totRet = rows.reduce((s, p) => s + num(p.retenue), 0);
  App.onPay = () => partyPaymentModal(party);
  return h('div', {}, head(t(party === 'fournisseur' ? 'Règlements fournisseurs' : 'Règlements clients'),
    h('button', { class: 'btn pri', onclick: () => partyPaymentModal(party) }, '+ Règlement')),
    h('p', { class: 'muted' }, 'Un règlement peut couvrir plusieurs factures du même tiers (imputées de la plus ancienne à la plus récente, modifiable). Raccourci : Alt+R.',
      side === 'achat' && totRet ? ` Total des retenues à la source : ${fmt(totRet)}.` : ''),
    paymentsTable(rows, party));
}
function printReceipt(p) {
  const S = App.S, c = S.company || {}, type = p.party || 'client', P = PT[type], cl = S[P.coll][p.partyId || p.clientId] || {};
  const allocs = allocsOf(p), extra = r3(num(p.amount) - allocs.reduce((s, a) => s + num(a.amount), 0)), title = type === 'client' ? 'REÇU DE PAIEMENT' : 'AVIS DE RÈGLEMENT';
  printHtml(`<div class="doc-print">
  <div class="hd"><div>${companyBlock(c)}</div><div style="text-align:right"><h2>${title}</h2><b>N° ${esc(p.number || '—')}</b><br>Date : ${fdate(p.date)}</div></div>
  <div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="cl"><small>${type === 'client' ? 'Reçu de' : 'Bénéficiaire'}</small><br><b>${esc(cl.name || '')}</b><br>${esc(cl.address || '')} ${esc(cl.city || '')}${cl.mf ? '<br>MF : ' + esc(cl.mf) : ''}</div></div>
  <p style="margin-top:16px">${type === 'client' ? 'Nous reconnaissons avoir reçu' : 'Nous vous réglons'} la somme de <b>${fmt(p.amount)} DT</b> (${esc(amountWords(p.amount))}),
  par ${esc((p.mode || '').toLowerCase())}${p.bank ? ', ' + esc(p.bank) : ''}${p.ref ? ', n° ' + esc(p.ref) : ''}${p.echeance ? ', échéance du ' + fdate(p.echeance) : ''}.</p>
  <table><thead><tr><th>Facture</th><th>Date</th><th>Total TTC</th><th>Retenue à la source</th><th>Montant imputé</th></tr></thead><tbody>
  ${allocs.map(a => { const d = S.docs[a.docId] || {}; return `<tr><td>${esc(d.number || '')}${d.refFournisseur ? ' (' + esc(d.refFournisseur) + ')' : ''}</td><td>${fdate(d.date)}</td><td class="num">${fmt(d.totals?.ttc)}</td><td class="num">${num(a.retenue) ? fmt(a.retenue) : ''}</td><td class="num">${fmt(a.amount)}</td></tr>`; }).join('')}
  ${extra > 0.0005 ? `<tr><td colspan="4">Non imputé (avance sur compte)</td><td class="num">${fmt(extra)}</td></tr>` : ''}
  <tr><th colspan="4">Total</th><th class="num">${fmt(p.amount)}</th></tr></tbody></table>
  ${p.notes ? '<p>' + esc(p.notes) + '</p>' : ''}
  <div class="sig"><div>Cachet et signature</div><div>${type === 'client' ? 'Signature du client' : 'Signature du bénéficiaire'}</div></div>
  </div>`, (p.number || 'Reçu') + ' ' + (cl.name || ''));
}

/* ======================= Impression ======================= */
function printHtml(html, title) {
  $('#print-area').innerHTML = html;
  const old = document.title; document.title = title;
  window.print(); document.title = old;
}
function companyBlock(c) {
  return `<h2>${esc(c.name)}</h2>${esc(c.address || '')} ${esc(c.zip || '')} ${esc(c.city || '')}<br>
  ${c.phone ? 'Tél : ' + esc(c.phone) + '<br>' : ''}${c.email ? esc(c.email) + '<br>' : ''}${c.mf ? 'MF : ' + esc(c.mf) : ''} ${c.rc ? ' · RC : ' + esc(c.rc) : ''}`;
}
function printDoc(d) {
  const S = App.S, K = KINDS[d.kind], c = S.company || {}, pl = PARTY[K.side], cl = S[pl.coll][partyOf(d)] || {}, T = d.totals;
  const tvaRows = Object.entries(T.tva).map(([r, x]) => `<tr><td>${r} %</td><td class="num">${fmt(x.base)}</td><td class="num">${fmt(x.montant)}</td></tr>`).join('');
  const refs = (d.fromDocs || (d.fromDoc ? [d.fromDoc] : [])).map(i => S.docs[i]?.number).filter(Boolean);
  const isBL = d.kind === 'bl' || d.kind === 'recep';
  const sig = isBL ? ['Signature et cachet', 'Reçu par (nom, date, signature)'] : ['Cachet et signature', K.side === 'vente' ? 'Signature du client' : 'Signature du fournisseur'];
  printHtml(`<div class="doc-print">
  <div class="hd"><div>${companyBlock(c)}</div>
  <div style="text-align:right"><h2>${esc(K.label.toUpperCase())}</h2><b>N° ${esc(d.number || 'BROUILLON')}</b><br>Date : ${fdate(d.date)}
  ${refs.length ? '<br>Réf. : ' + esc(refs.join(', ')) : ''}${d.refFournisseur ? '<br>Réf. fournisseur : ' + esc(d.refFournisseur) : ''}${d.refClient ? '<br>Votre réf. : ' + esc(d.refClient) : ''}${K.pay ? '<br>Échéance : ' + fdate(dueDate(d)) : ''}</div></div>
  ${d.status === 'cancelled' ? `<div style="border:2px solid #c0392b;color:#c0392b;text-align:center;font-weight:700;font-size:16pt;margin:10px 0;padding:4px">ANNULÉ${d.cancelReason ? ' · ' + esc(d.cancelReason) : ''}</div>` : ''}
  <div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="cl"><small>${pl.label}</small><br><b>${esc(cl.name || '')}</b><br>${esc(cl.address || '')} ${esc(cl.city || '')}<br>${cl.mf ? 'MF : ' + esc(cl.mf) : ''}${cl.phone ? '<br>Tél : ' + esc(cl.phone) : ''}</div></div>
  <table><thead><tr><th>Réf.</th><th>Désignation</th><th>Qté</th><th>P.U. HT</th><th>Rem. %</th><th>TVA %</th><th>Total HT</th></tr></thead><tbody>
  ${d.lines.map(l => `<tr><td>${esc(S.articles[l.articleId]?.ref || '')}</td><td>${esc(l.designation)}</td><td class="num">${r3(l.qty)}</td><td class="num">${fmt(l.pu)}</td><td class="num">${num(l.remise) || ''}</td><td class="num">${d.exonere ? 0 : l.tva}</td><td class="num">${fmt(lineHT(l))}</td></tr>`).join('')}
  </tbody></table>
  <div class="tt"><div class="words">Arrêté${d.kind === 'facture' || d.kind === 'factf' ? 'e la présente facture' : ' le présent document'} à la somme de :<br><b>${amountWords(T.ttc)}</b>
  <table style="width:100%;margin-top:10px"><thead><tr><th>Taux TVA</th><th>Base</th><th>Montant</th></tr></thead><tbody>${tvaRows}</tbody></table>
  ${d.exonere ? '<p>Opération en exonération / suspension de TVA' + (K.side === 'vente' && cl.exoRef ? ' · attestation n° ' + esc(cl.exoRef) + (cl.exoFin ? ' valable jusqu\'au ' + fdate(cl.exoFin) : '') : '') + '.</p>' : ''}${d.notes ? '<p>' + esc(d.notes).replace(/\n/g, '<br>') + '</p>' : ''}</div>
  <table><tbody><tr><td>Total brut HT</td><td class="num">${fmt(T.brut)}</td></tr>${T.remise ? `<tr><td>Remise</td><td class="num">-${fmt(T.remise)}</td></tr>` : ''}
  <tr><td>Total HT net</td><td class="num">${fmt(T.htNet)}</td></tr>${T.fodec ? `<tr><td>FODEC</td><td class="num">${fmt(T.fodec)}</td></tr>` : ''}
  <tr><td>Total TVA</td><td class="num">${fmt(T.tvaTotal)}</td></tr>${T.timbre ? `<tr><td>Droit de timbre</td><td class="num">${fmt(T.timbre)}</td></tr>` : ''}
  <tr><th>Total TTC</th><th class="num">${fmt(T.ttc)}</th></tr></tbody></table></div>
  <div class="sig"><div>${sig[0]}</div><div>${sig[1]}</div></div>
  ${S.settings.footer ? `<p style="text-align:center;font-size:8.5pt;color:#555;border-top:1px solid #ddd;padding-top:4px">${esc(S.settings.footer)}</p>` : ''}
  </div>`, (d.number || K.label) + ' ' + (cl.name || ''));
}
function printRetenue(p) {
  const S = App.S, c = S.company || {}, sup = S.suppliers[p.partyId] || {}, d = S.docs[p.docId] || {};
  printHtml(`<div class="doc-print">
  <div class="hd"><div>${companyBlock(c)}</div><div style="text-align:right"><h2>CERTIFICAT DE RETENUE<br>D'IMPÔT À LA SOURCE</h2>N° ${esc(certRef(p))}<br>Date : ${fdate(p.date)}</div></div>
  <table style="margin-top:18px"><tbody>
  <tr><th style="width:40%">Payeur (organisme qui retient)</th><td>${esc(c.name || '')} · MF ${esc(c.mf || '')}<br>${esc(c.address || '')} ${esc(c.city || '')}</td></tr>
  <tr><th>Bénéficiaire</th><td>${esc(sup.name || '')} · MF ${esc(sup.mf || '')}<br>${esc(sup.address || '')} ${esc(sup.city || '')}</td></tr>
  <tr><th>Pièce</th><td>Facture ${esc(d.number || '')}${d.refFournisseur ? ' (réf. fournisseur ' + esc(d.refFournisseur) + ')' : ''} du ${fdate(d.date)}</td></tr>
  <tr><th>Nature</th><td>${esc(p.retenueLabel || '')}${retCode(p) ? ' · code ' + esc(retCode(p)) : ''}</td></tr>
  <tr><th>Montant brut (TTC)</th><td class="num">${fmt(p.retenueBase || d.totals?.ttc)}</td></tr>
  <tr><th>Taux</th><td class="num">${p.retenueRate} %</td></tr>
  <tr><th>Montant retenu</th><td class="num"><b>${fmt(p.retenue)}</b></td></tr>
  <tr><th>Montant net payé</th><td class="num">${fmt(p.amount)}</td></tr>
  </tbody></table>
  <p>Arrêté le montant retenu à la somme de : <b>${amountWords(p.retenue)}</b></p>
  <div class="sig"><div>Cachet et signature du payeur</div><div></div></div></div>`, 'Retenue ' + (sup.name || ''));
}

/* ======================= Déclaration TEJ (certificats de retenue, XML) ======================= */
const retCode = p => p.retenueCode || guessTejCode({ rate: p.retenueRate, label: p.retenueLabel });
// Une retenue par facture imputée : un enregistrement (et un certificat) par imputation avec retenue.
// Les règlements v0.3 (une seule facture) gardent leur identifiant, donc le même numéro de certificat.
const retPayments = () => Object.values(App.S.payments).filter(p => (p.party || 'client') === 'fournisseur')
  .flatMap(p => allocsOf(p).map((a, i) => ({ ...a, id: p.allocs ? p.id + '#' + i : p.id, payId: p.id, date: p.date, createdAt: p.createdAt, partyId: p.partyId, number: p.number })).filter(a => num(a.retenue)))
  .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id));
function certRef(p) {
  const y = (p.date || '').slice(0, 4), list = retPayments().filter(x => (x.date || '').slice(0, 4) === y);
  return String(list.findIndex(x => x.id === p.id) + 1).padStart(4, '0') + '/' + y;
}
const mil = x => Math.round(num(x) * 1000);
const mfKey = s => { const m = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').match(/^(\d{7})([A-Z])/); return m ? m[1] + m[2] : ''; };
const dmy = d => d ? d.slice(0, 10).split('-').reverse().join('/') : '';
const xe = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function tejCertificate(p) {
  const S = App.S, sup = S.suppliers[p.partyId] || {}, d = S.docs[p.docId] || {}, T = d.totals || {}, errs = [];
  const ttc = mil(p.retenueBase || T.ttc), tva = mil(T.tvaTotal), ht = ttc - tva, rs = mil(p.retenue), code = retCode(p);
  if (!TEJ_CODE_RE.test(code)) errs.push('code TEJ manquant (Paramètres > Retenues)');
  const idType = sup.idType || 'mf', cat = sup.categorie || (idType === 'mf' ? 'PM' : 'PP');
  let id = '';
  if (idType === 'mf') { const k = mfKey(sup.mf); if (!k) errs.push('matricule fiscal invalide (7 chiffres + 1 lettre)'); id = `<MatriculeFiscal><TypeIdentifiant>1</TypeIdentifiant><Identifiant>${k}</Identifiant><CategorieContribuable>${cat}</CategorieContribuable></MatriculeFiscal>`; }
  else {
    const n = String(sup.cin || '').trim(), dn = dmy(sup.dateNaissance);
    if (!n) errs.push('numéro d\'identité manquant'); if (!dn) errs.push('date de naissance manquante');
    if (idType === 'cin') { if (!/^\d{8}$/.test(n)) errs.push('CIN : 8 chiffres'); id = `<CIN><TypeIdentifiant>2</TypeIdentifiant><Identifiant>${xe(n)}</Identifiant><DateNaissance>${dn}</DateNaissance><CategorieContribuable>PP</CategorieContribuable></CIN>`; }
    else { const tag = idType === 'passeport' ? 'Passeport' : 'CarteSejour', ti = idType === 'passeport' ? 3 : 4, pays = (sup.pays || '').toUpperCase();
      if (!/^[A-Z]{2}$/.test(pays)) errs.push('code pays ISO à 2 lettres');
      id = `<${tag}><TypeIdentifiant>${ti}</TypeIdentifiant><Identifiant>${xe(n)}</Identifiant><DateNaissance>${dn}</DateNaissance><Pays>${pays}</Pays><CategorieContribuable>PP</CategorieContribuable></${tag}>`; }
  }
  const mail = String(sup.email || '').trim();
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(mail)) errs.push('e-mail du fournisseur manquant ou invalide');
  if (!String(sup.address || sup.city || '').trim()) errs.push('adresse du fournisseur manquante');
  const rates = Object.entries(T.tva || {}).filter(([r, x]) => num(r) > 0 && num(x.montant)).map(([r]) => num(r));
  const net = ttc - rs, year = (d.date || p.date || '').slice(0, 4);
  const xml = `
    <Certificat>
      <Beneficiaire>
        <IdTaxpayer>${id}</IdTaxpayer>
        <Resident>${sup.resident === false ? 0 : 1}</Resident>
        <NometprenonOuRaisonsociale>${xe(sup.name)}</NometprenonOuRaisonsociale>
        <Adresse>${xe([sup.address, sup.city].filter(Boolean).join(' '))}</Adresse>${sup.activite ? `
        <Activite>${xe(sup.activite)}</Activite>` : ''}
        <InfosContact><AdresseMail>${xe(mail)}</AdresseMail><NumTel>${xe(sup.phone || '')}</NumTel></InfosContact>
      </Beneficiaire>
      <DatePayement>${dmy(p.date)}</DatePayement>
      <Ref_certif_chez_declarant>${xe(certRef(p))}</Ref_certif_chez_declarant>
      <ListeOperations>
        <Operation IdTypeOperation="${code}">
          <AnneeFacturation>${year}</AnneeFacturation>
          <CNPC>0</CNPC>
          <P_Charge>0</P_Charge>
          <MontantHT>${ht}</MontantHT>
          <TauxRS>${num(p.retenueRate).toFixed(2)}</TauxRS>${rates.length === 1 ? `
          <TauxTVA>${rates[0].toFixed(2)}</TauxTVA>` : ''}
          <MontantTVA>${tva}</MontantTVA>
          <MontantTTC>${ttc}</MontantTTC>
          <MontantRS>${rs}</MontantRS>
          <MontantNetServi>${net}</MontantNetServi>
        </Operation>
      </ListeOperations>
      <TotalPayement>
        <TotalMontantHT>${ht}</TotalMontantHT>
        <TotalMontantTVA>${tva}</TotalMontantTVA>
        <TotalMontantTTC>${ttc}</TotalMontantTTC>
        <TotalMontantRS>${rs}</TotalMontantRS>
        <TotalMontantNetServi>${net}</TotalMontantNetServi>
      </TotalPayement>
    </Certificat>`;
  return { p, sup, d, xml, errs, ht, tva, ttc, rs, net, code };
}
function tejXml(month, acte) {
  const c = App.S.company || {}, [y, m] = month.split('-');
  const certs = retPayments().filter(p => (p.date || '').slice(0, 7) === month).map(tejCertificate);
  const errs = [];
  const mf = mfKey(c.mf); if (!mf) errs.push('Matricule fiscal de la société invalide (Paramètres > Société) : 7 chiffres + 1 lettre.');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<DeclarationsRS VersionSchema="1.0">
  <Declarant>
    <TypeIdentifiant>1</TypeIdentifiant>
    <Identifiant>${mf}</Identifiant>
    <CategorieContribuable>${c.categorie || 'PM'}</CategorieContribuable>
  </Declarant>
  <ReferenceDeclaration>
    <ActeDepot>${acte}</ActeDepot>
    <AnneeDepot>${y}</AnneeDepot>
    <MoisDepot>${m}</MoisDepot>
  </ReferenceDeclaration>${certs.length ? `
  <AjouterCertificats>${certs.map(x => x.xml).join('')}
  </AjouterCertificats>` : ''}
</DeclarationsRS>
`;
  return { xml, certs, errs, name: `${mf || 'MF'}-${y}-${m}-${acte}.xml` };
}
function viewTej() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const month = q.get('m') || today().slice(0, 7), acte = q.get('a') || '0';
  const go = (m, a) => location.hash = `#/tej?m=${m}&a=${a}`;
  const mIn = h('input', { class: 'inp', type: 'month', value: month, style: 'max-width:180px' }); mIn.onchange = () => go(mIn.value, acte);
  const aIn = h('select', { class: 'inp', style: 'max-width:200px' }, h('option', { value: '0', selected: acte === '0' }, 'Déclaration initiale'), h('option', { value: '1', selected: acte === '1' }, 'Déclaration rectificative'));
  aIn.onchange = () => go(month, aIn.value);
  const R = tejXml(month, acte), bad = R.certs.filter(x => x.errs.length);
  const tot = k => R.certs.reduce((s, x) => s + x[k], 0) / 1000;
  const blocked = R.errs.length || bad.length || !R.certs.length;
  return h('div', {}, head('Déclaration TEJ',
    h('button', { class: 'btn', disabled: !R.certs.length, onclick: () => R.certs.forEach((x, i) => setTimeout(() => printRetenue(x.p), i * 400)) }, 'Imprimer les certificats'),
    h('button', { class: 'btn pri', disabled: !!blocked, onclick: () => { download(R.name, R.xml, 'application/xml'); emit('tej.export', { month, acte, file: R.name, count: R.certs.length }); toast('Fichier ' + R.name + ' exporté'); } }, 'Exporter le XML')),
    h('p', { class: 'muted' }, 'Fichier des certificats de retenue à la source à déposer sur la plateforme TEJ (tej.finances.gov.tn), au format XML version 1.0. Un fichier par mois de paiement.'),
    h('div', { class: 'hrow' }, h('label', {}, 'Mois des paiements ', mIn), h('label', {}, ' Acte ', aIn), h('span', { class: 'muted' }, ' Fichier : ', h('b', {}, R.name))),
    R.errs.map(e => h('div', { class: 'warn' }, e)),
    bad.length ? h('div', { class: 'warn' }, `${bad.length} certificat(s) à compléter avant l'export : corrigez la fiche du fournisseur.`) : null,
    h('div', { class: 'kpis' }, kpi('Certificats', String(R.certs.length)), kpi('Montant TTC', fmt(tot('ttc'))), kpi('Retenues', fmt(tot('rs'))), kpi('Net servi', fmt(tot('net')))),
    R.certs.length ? h('div', { class: 'card' }, h('table', { class: 't' },
      h('thead', {}, h('tr', {}, ['N°', 'Date', 'Fournisseur', 'Facture', 'Code', 'TTC', 'Taux', 'Retenue', 'État'].map((x, i) => h('th', { class: i >= 5 && i <= 7 ? 'num' : '' }, x)))),
      h('tbody', {}, R.certs.map(x => h('tr', {},
        h('td', {}, certRef(x.p)), h('td', {}, fdate(x.p.date)), h('td', {}, h('a', { href: '#/fournisseur/' + x.p.partyId }, x.sup.name || '?')),
        h('td', {}, h('a', { href: '#/doc/' + x.p.docId }, x.d.number || '')), h('td', {}, x.code || '—'),
        h('td', { class: 'num' }, fmt(x.ttc / 1000)), h('td', { class: 'num' }, x.p.retenueRate + ' %'), h('td', { class: 'num' }, fmt(x.rs / 1000)),
        h('td', {}, x.errs.length ? h('span', { style: 'color:var(--err)' }, '⚠ ' + x.errs.join(' · ')) : h('span', { class: 'pill ok' }, 'Prêt'))))))) :
      h('p', { class: 'muted' }, 'Aucun règlement fournisseur avec retenue à la source ce mois-ci.'));
}

/* ======================= Paramètres ======================= */
function viewSettings() {
  const S = App.S, st = S.settings;
  const comp = buildForm([
    { k: 'name', label: 'Raison sociale', w: 2 }, { k: 'mf', label: 'Matricule fiscal' }, { k: 'rc', label: 'Registre de commerce' },
    { k: 'address', label: 'Adresse', w: 2 }, { k: 'city', label: 'Ville' }, { k: 'zip', label: 'Code postal' },
    { k: 'phone', label: 'Téléphone' }, { k: 'email', label: 'E-mail' }, { k: 'rib', label: 'RIB', w: 2 },
    { k: 'categorie', label: 'Catégorie (TEJ)', type: 'select', options: [['PM', 'Personne morale'], ['PP', 'Personne physique']] }], S.company);
  const tax = buildForm([
    { k: 'tvaRates', label: 'Taux de TVA (%)', def: st.tvaRates.join(', ') }, { k: 'timbre', label: 'Droit de timbre par facture', type: 'number' },
    { k: 'fodecRate', label: 'Taux FODEC (%)', type: 'number' }, { k: '_sp', label: '', type: 'hidden' },
    { k: 'fodecDefault', label: 'FODEC appliqué par défaut (nouveaux articles et lignes de vente)', type: 'checkbox' },
    { k: 'blockNegativeStock', label: 'Bloquer les ventes en stock négatif', type: 'checkbox' },
    { k: 'notes', label: 'Notes par défaut sur les documents', type: 'textarea', w: 4 }, { k: 'footer', label: 'Pied de page des documents', w: 4 }],
    { ...st, tvaRates: st.tvaRates.join(', ') });
  // numérotation par type de document
  const numb = Object.fromEntries(Object.keys(KINDS).map(k => [k, { prefix: (st.prefixes || {})[k] || KINDS[k].prefix, ...numCfg(k) }]));
  const numBody = h('tbody');
  const preview = k => { const c = numb[k], ser = mySeries() || freeSeries(), y = today();
    const old = App.S.settings; App.S.settings = { ...old, prefixes: { ...old.prefixes, [k]: c.prefix }, numbering: { ...old.numbering, [k]: c } };
    try { return nextNumber(k, y, ser); } finally { App.S.settings = old; } };
  const drawNum = () => numBody.replaceChildren(...Object.entries(KINDS).map(([k, K]) => {
    const c = numb[k], pv = h('td', { class: 'muted', style: 'white-space:nowrap' });
    const upd = () => { pv.textContent = c.format.includes('{N}') ? preview(k) : '⚠ {N} manquant'; pv.style.color = c.format.includes('{N}') && c.format.includes('{S}') ? '' : 'var(--warn)'; };
    const cell = (key, w, isNum) => { const el = h('input', { class: 'inp' + (isNum ? ' num' : ''), value: c[key], style: `min-width:${w}px` + (isNum ? ';max-width:80px' : '') }); el.addEventListener('input', () => { c[key] = isNum ? num(el.value) : el.value.trim(); App.dirty = true; upd(); }); return h('td', {}, el); };
    const rs = h('select', { class: 'inp', style: 'min-width:130px' }, [['year', 'Chaque année'], ['month', 'Chaque mois'], ['never', 'Jamais']].map(([v, l]) => h('option', { value: v, selected: c.reset === v }, l)));
    rs.addEventListener('change', () => { c.reset = rs.value; App.dirty = true; upd(); });
    upd();
    return h('tr', {}, h('td', {}, K.label), cell('prefix', 60), cell('format', 170), cell('digits', 40, true), h('td', {}, rs), cell('start', 60, true), pv);
  }));
  drawNum();
  const serInp = h('input', { class: 'inp', value: mySeries(), placeholder: freeSeries(), style: 'max-width:90px' });
  const saveSeries = async () => {
    const v = serInp.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,3}$/.test(v)) return toast('Série : 1 à 3 lettres ou chiffres.');
    const owner = App.S.seriesOwner[v]; if (owner && owner !== DEVICE) return toast('Cette série est déjà utilisée par le poste ' + (App.S.devices[owner]?.name || owner) + '.');
    await emit('device.series', { device: DEVICE, series: v, name: DEVICE_NAME() }); toast('Série ' + v + ' attribuée à ce poste'); render();
  };
  // retenues à la source
  let rets = structuredClone(st.retenues || DEFAULT_RETENUES);
  const retBody = h('tbody');
  const drawRets = () => retBody.replaceChildren(...rets.map((r, i) => {
    const cell = (k, cls) => { const el = h('input', { class: 'inp ' + (cls || ''), value: r[k] }); el.addEventListener('input', () => { r[k] = cls ? num(el.value) : el.value; App.dirty = true; }); return h('td', {}, el); };
    if (!r.code) r.code = guessTejCode(r);
    const code = h('select', { class: 'inp' }, h('option', { value: '' }, '—'), TEJ_CODES.map(([c, l]) => h('option', { value: c, selected: c === r.code }, c + ' · ' + l)));
    code.addEventListener('change', () => { r.code = code.value; App.dirty = true; });
    return h('tr', {}, cell('label'), cell('rate', 'num'), cell('min', 'num'), h('td', {}, code), h('td', {}, h('button', { class: 'btn sm', onclick: () => { rets.splice(i, 1); drawRets(); } }, '×')));
  }));
  drawRets();
  const saveAll = async () => {
    await emit('company.set', comp.values());
    const v = tax.values();
    const rates = v.tvaRates.split(/[,; ]+/).filter(Boolean).map(num).filter((x, i, a) => a.indexOf(x) === i);
    await emit('settings.set', {
      tvaRates: rates.length ? rates : [19, 13, 7, 0], timbre: v.timbre, fodecRate: v.fodecRate, fodecDefault: v.fodecDefault, blockNegativeStock: v.blockNegativeStock,
      notes: v.notes, footer: v.footer, prefixes: Object.fromEntries(Object.entries(numb).map(([k, c]) => [k, c.prefix || KINDS[k].prefix])),
      numbering: Object.fromEntries(Object.entries(numb).map(([k, c]) => [k, { format: c.format.includes('{N}') ? c.format : DEFAULT_NUMBERING.format, digits: Math.min(9, Math.max(1, Math.round(num(c.digits)) || 4)), reset: c.reset, start: Math.max(1, Math.round(num(c.start)) || 1) }])),
      retenues: rets.filter(r => r.label),
    });
    App.dirty = false; toast('Paramètres enregistrés'); render();
  };
  App.onSave = saveAll;
  const isAdmin = App.user.role === 'admin';
  const users = Object.values(S.users);
  const addUser = () => {
    const f = buildForm([{ k: 'name', label: 'Nom', autofocus: true }, { k: 'pin', label: 'Code PIN (4 à 8 chiffres)', type: 'password' }, { k: 'role', label: 'Rôle', type: 'select', options: [['user', 'Utilisateur'], ['admin', 'Administrateur']] }], {});
    const m = modal(h('div', {}, h('h3', { style: 'margin-top:0' }, 'Nouvel utilisateur'), f.el, h('button', {
      class: 'btn pri', style: 'margin-top:12px', onclick: async () => {
        const v = f.values(); if (!v.name || !/^\d{4,8}$/.test(v.pin)) return toast('Nom et PIN de 4 à 8 chiffres requis');
        const salt = uid(); await emit('user.upsert', { id: uid(), name: v.name, role: v.role, salt, pinHash: await sha256(salt + v.pin), active: true }); m.close(); render();
      }
    }, t('Enregistrer'))));
  };
  const exportBackup = () => download(`belloges-sauvegarde-${today()}.json`, JSON.stringify({ app: 'BelloGes', version: 1, exportedAt: new Date().toISOString(), events: App.events }), 'application/json');
  const importBackup = () => {
    const inp = h('input', { type: 'file', accept: '.json' });
    inp.onchange = async () => {
      try {
        const data = JSON.parse(await inp.files[0].text());
        const fresh = (data.events || []).filter(e => e && e.id && !App.ids.has(e.id));
        if (!fresh.length) return toast('Rien de nouveau dans cette sauvegarde.');
        if (!confirm(`Fusionner ${fresh.length} opérations de la sauvegarde ?`)) return;
        await App.store.append(fresh); ingest(fresh); toast('Sauvegarde fusionnée'); render();
      } catch (e) { alert('Fichier invalide : ' + e.message); }
    };
    inp.click();
  };
  const devName = h('input', { class: 'inp', value: DEVICE_NAME(), style: 'max-width:220px' });
  devName.addEventListener('change', () => { localStorage.setItem('bg-device-name', devName.value); toast('Nom du poste enregistré'); });
  return h('div', {}, head(t('Paramètres'), isAdmin && h('button', { class: 'btn pri', onclick: saveAll }, t('Enregistrer'))),
    !isAdmin && h('div', { class: 'warn' }, 'Seul un administrateur peut modifier les paramètres.'),
    h('h3', {}, 'Société'), h('div', { class: 'card' }, comp.el),
    h('h3', {}, 'Taxes et documents'), h('div', { class: 'card' }, tax.el,
      h('p', { class: 'muted' }, 'Droit de timbre : 1,000 DT en général. Vérifiez les taux avec votre comptable à chaque loi de finances.')),
    h('h3', {}, t('Numérotation')), h('div', { class: 'card' },
      h('div', { style: 'overflow:auto' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Document', 'Préfixe', 'Format', 'Chiffres', 'Remise à zéro', 'N° de départ', 'Prochain numéro (ce poste)'].map(x => h('th', {}, x)))), numBody)),
      h('p', { class: 'muted' }, 'Jetons : {P} préfixe · {S} série du poste · {AAAA} année · {AA} année sur 2 chiffres · {MM} mois · {N} compteur. ',
        'Avec {S}, chaque poste a son propre compteur : deux postes ne peuvent pas produire le même numéro. Sans {S} (en orange), deux postes qui valident en même temps peuvent obtenir le même numéro. ',
        'N° de départ : pour continuer la numérotation d\'un autre logiciel. Les documents déjà validés gardent leur numéro.')),
    h('h3', {}, 'Retenues à la source proposées au règlement fournisseur'), h('div', { class: 'card' },
      h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Libellé'), h('th', { class: 'num' }, 'Taux %'), h('th', { class: 'num' }, 'À partir de (TTC)'), h('th', {}, 'Code TEJ'), h('th', {}))), retBody),
      h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: () => { rets.push({ label: '', rate: 0, min: 0, code: '' }); drawRets(); } }, '+ Retenue')),
    h('h3', {}, 'Utilisateurs'), h('div', { class: 'card' },
      h('table', { class: 't' }, h('tbody', {}, users.map(u => h('tr', {}, h('td', {}, u.name), h('td', {}, u.role === 'admin' ? 'Administrateur' : 'Utilisateur'), h('td', {}, u.active === false ? 'Désactivé' : 'Actif'),
        h('td', { class: 'num' }, isAdmin && u.id !== App.user.id && h('button', { class: 'btn sm', onclick: async () => { await emit('user.upsert', { id: u.id, active: u.active === false }); render(); } }, u.active === false ? 'Activer' : 'Désactiver')))))),
      isAdmin && h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: addUser }, '+ Utilisateur')),
    h('h3', {}, 'Données, postes et sauvegarde'), h('div', { class: 'card' },
      h('p', {}, 'Emplacement : ', h('b', {}, App.store.label)),
      h('p', {}, 'Ce poste : ', devName, ' ', h('span', { class: 'muted' }, '(' + DEVICE + ')')),
      h('p', {}, t('Série du poste') + ' : ', serInp, ' ', isAdmin && h('button', { class: 'btn sm', onclick: saveSeries }, 'Attribuer'), ' ',
        h('span', { class: 'muted' }, mySeries() ? '' : '(attribuée automatiquement à la première validation)')),
      Object.keys(App.S.devices).length ? h('p', { class: 'muted' }, 'Séries : ' + Object.entries(App.S.devices).map(([d, x]) => `${x.series} = ${d === DEVICE ? 'ce poste' : (x.name || d)}${x.conflict ? ' (en conflit, sera réattribuée)' : ''}`).join(' · ')) : null,
      h('p', { class: 'muted' }, App.store.kind === 'folder'
        ? 'Pour travailler à plusieurs postes, ouvrez exactement le même dossier (par exemple synchronisé par Google Drive pour ordinateur) sur chaque poste.'
        : 'Les données sont dans ce navigateur uniquement. Faites des sauvegardes régulières, ou passez à un dossier.'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn', onclick: exportBackup }, 'Télécharger une sauvegarde'),
        isAdmin && h('button', { class: 'btn', onclick: importBackup }, 'Restaurer / fusionner une sauvegarde'),
        isAdmin && h('button', { class: 'btn', onclick: async () => { if (confirm('Changer d\'emplacement ? Pensez à télécharger une sauvegarde d\'abord pour la restaurer au nouvel endroit.')) { await IDB.del('store'); clearInterval(App.timer); App.S = null; screenStore(); } } }, 'Changer d\'emplacement'))));
}

/* ======================= Journal d'audit ======================= */
const EV_LABEL = {
  'company.set': 'Société', 'settings.set': 'Paramètres', 'user.upsert': 'Utilisateur', 'client.upsert': 'Client', 'client.delete': 'Client supprimé',
  'supplier.upsert': 'Fournisseur', 'supplier.delete': 'Fournisseur supprimé',
  'article.upsert': 'Article', 'article.delete': 'Article supprimé', 'doc.save': 'Document enregistré', 'doc.validate': 'Document validé',
  'doc.convert': 'Document transformé', 'doc.delete': 'Brouillon supprimé', 'payment.add': 'Règlement', 'payment.delete': 'Règlement supprimé', 'tej.export': 'Export TEJ',
  'doc.cancel': 'Document annulé', 'device.series': 'Série de numérotation du poste',
};
function viewAudit() {
  const S = App.S, rows = [...App.events].reverse();
  const label = e => {
    const p = e.p || {};
    if (e.type.startsWith('client')) return S.clients[p.id]?.name || p.name || '';
    if (e.type.startsWith('supplier')) return S.suppliers[p.id]?.name || p.name || '';
    if (e.type.startsWith('article')) return S.articles[p.id]?.designation || p.designation || '';
    if (e.type.startsWith('doc')) { const d = S.docs[p.id]; return p.number || d?.number || (d ? KINDS[d.kind].label + ' brouillon' : (KINDS[p.kind]?.label || '')); }
    if (e.type.startsWith('user')) return S.users[p.id]?.name || '';
    if (e.type.startsWith('payment')) return [p.number, p.amount ? fmt(p.amount) : ''].filter(Boolean).join(' · ');
    if (e.type === 'device.series') return `${p.name || p.device} → série ${p.series}`;
    return '';
  };
  return h('div', {}, head(t("Journal d'audit")),
    h('p', { class: 'muted' }, 'Chaque opération est enregistrée avec la date, le poste et l\'utilisateur. Le journal ne s\'efface pas depuis le logiciel.'),
    listView({
      csvName: 'journal-audit', rows, cols: [
        { label: 'Date et heure', get: e => fdt(e.t) }, { label: 'Utilisateur', get: e => S.users[e.u]?.name || '—' }, { label: 'Poste', get: e => e.d },
        { label: 'Action', get: e => EV_LABEL[e.type] || e.type }, { label: 'Élément', get: label },
        { label: 'Champs', get: e => e.type === 'doc.cancel' ? 'Motif : ' + (e.p?.reason || '') : Object.keys(e.p || {}).filter(k => !['id', 'salt', 'pinHash', 'lines', 'totals', 'allocs'].includes(k)).slice(0, 8).join(', ') }]
    }));
}

/* ======================= Recherche rapide & aide ======================= */
function palette() {
  if ($('.modal-bg')) return;
  const S = App.S;
  const items = [
    ...NAV.flatMap(([, it]) => it.map(([href, l]) => ({ l: t(l), s: 'Page', href }))),
    ...Object.entries(KINDS).map(([k, K]) => ({ l: 'Nouveau : ' + K.label, s: 'Action', href: '#/doc/new/' + k })),
    { l: t('Nouveau client'), s: 'Action', href: '#/client/new' }, { l: 'Nouveau fournisseur', s: 'Action', href: '#/fournisseur/new' }, { l: t('Nouvel article'), s: 'Action', href: '#/article/new' },
    ...Object.values(S.clients).map(c => ({ l: c.name, s: 'Client ' + (c.city || ''), href: '#/client/' + c.id })),
    ...Object.values(S.suppliers).map(c => ({ l: c.name, s: 'Fournisseur ' + (c.city || ''), href: '#/fournisseur/' + c.id })),
    ...Object.values(S.articles).map(a => ({ l: a.ref + ' — ' + a.designation, s: 'Article', href: '#/article/' + a.id })),
    ...Object.values(S.docs).filter(d => KINDS[d.kind]).map(d => ({ l: (d.number || KINDS[d.kind].label + ' brouillon') + ' · ' + partyName(d), s: KINDS[d.kind].label + ' ' + fmt(d.totals.ttc), href: '#/doc/' + d.id })),
  ];
  const inp = h('input', { class: 'inp', placeholder: 'Pages, clients, fournisseurs, articles, documents…' });
  const list = h('div', { style: 'margin-top:10px' });
  let sel = 0, found = [];
  const draw = () => {
    const q = inp.value.toLowerCase().trim();
    found = (q ? items.filter(i => (i.l + ' ' + i.s).toLowerCase().includes(q)) : items).slice(0, 12);
    sel = Math.min(sel, Math.max(0, found.length - 1));
    list.replaceChildren(...found.map((it, i) => h('div', { class: 'pal-item' + (i === sel ? ' sel' : ''), onclick: () => go(it) }, h('span', {}, it.l), h('span', { class: 'muted' }, it.s))));
  };
  const go = it => { m.close(); location.hash = it.href; };
  inp.addEventListener('input', () => { sel = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, found.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && found[sel]) go(found[sel]);
  });
  const m = modal(h('div', {}, inp, list)); draw(); inp.focus();
}
function helpModal() {
  if ($('.modal-bg')) return;
  modal(h('div', {}, h('h3', { style: 'margin-top:0' }, t('Raccourcis clavier')),
    h('table', { class: 't' }, h('tbody', {}, SHORTCUTS.map(([k, l]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, l)))))));
}
document.addEventListener('keydown', e => {
  if (!App.S || !App.user || !App.S.company) return;
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (k === 'Escape') { const m = $('.modal-bg'); if (m) { m.close(); e.preventDefault(); } document.body.classList.remove('nav-open'); return; }
  if (ctrl && k.toLowerCase() === 'k') { e.preventDefault(); return palette(); }
  if (ctrl && k.toLowerCase() === 's') { e.preventDefault(); if (App.onSave) App.onSave(); return; }
  if (ctrl && k === 'Enter') { e.preventDefault(); if (App.onValidate) App.onValidate(); return; }
  if (ctrl && k.toLowerCase() === 'p' && App.onPrint) { e.preventDefault(); App.onPrint(); return; }
  if ($('.modal-bg')) return;
  if (e.altKey && !ctrl && e.code === 'KeyR' && App.onPay) { e.preventDefault(); App.onPay(); return; }
  const go = href => { e.preventDefault(); location.hash = href; };
  if (k === 'F1') { e.preventDefault(); helpModal(); }
  else if (k === 'F2') go('#/doc/new/facture');
  else if (k === 'F3') go('#/doc/new/devis');
  else if (k === 'F4') go('#/doc/new/bl');
  else if (k === 'F6') go('#/doc/new/factf');
  else if (k === 'F8') go('#/client/new');
  else if (k === 'F9') go('#/article/new');
});
window.addEventListener('beforeunload', e => { if (App.dirty) { e.preventDefault(); e.returnValue = ''; } });

boot().catch(err => { console.error(err); $('#app').textContent = 'Erreur au démarrage : ' + err.message; });
