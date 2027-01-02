{
  const $ = id => document.getElementById(id);
  const toggle = (btn, el, after) => btn.addEventListener('click', () => {
    const o = el.classList.toggle('open');
    btn.setAttribute('aria-expanded', o);
    if (o && after) after();
  });
  toggle($('mbtn'), $('menu'));
  toggle($('sbtn'), $('search'), () => $('sq').focus());
  document.querySelectorAll('#menu a').forEach(a => a.addEventListener('click', () => {
    $('menu').classList.remove('open'); $('mbtn').setAttribute('aria-expanded', false);
  }));

  // Suche über alle Empfehlungen und Beiträge (Liste wird von der eigenen Seite geladen)
  let index = null;
  const form = $('sform'), res = $('sres');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const q = $('sq').value.trim().toLowerCase();
    if (!q) { res.innerHTML = ''; return; }
    try { index = index || await (await fetch(form.dataset.index)).json(); } catch (e) { index = []; }
    const hits = index.filter(i => (i.t + ' ' + i.x).toLowerCase().includes(q));
    res.innerHTML = hits.length
      ? hits.map(h => `<li><a href="${esc(h.u)}">${esc(h.t)}</a></li>`).join('')
      : '<li class="none">Nichts gefunden.</li>';
  });

  // Vergangene Termine ausblenden (auch wenn die Seite länger nicht neu gebaut wurde)
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const dates = document.querySelectorAll('.date[data-tag]');
  dates.forEach(li => { const [y, m, d] = li.dataset.tag.split('-').map(Number); if (new Date(y, m - 1, d) < heute) li.remove(); });
  document.querySelectorAll('.monat').forEach(m => { if (!m.querySelector('.date')) m.remove(); });
  // Albumvorstellungen: 14 Tage ab Erscheinen mit rotem NEU
  const frisch = s => { const [y, m, d] = s.split('-').map(Number); return (heute - new Date(y, m - 1, d)) < 14 * 864e5; };
  const erschienen = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) <= heute; };
  document.querySelectorAll('.neu-frisch').forEach(n => { n.hidden = !(frisch(n.dataset.vo) && erschienen(n.dataset.vo)); });
  document.querySelectorAll('[data-wechsel]').forEach(li => { li.hidden = (li.dataset.wechsel === 'neu') !== frisch(li.dataset.vo); });
  // Vorankündigungen: „DEMNÄCHST“ bis zum Erscheinungstag
  document.querySelectorAll('.bald').forEach(n => { const [y, m, d] = n.dataset.vo.split('-').map(Number); n.hidden = new Date(y, m - 1, d) <= heute; });
  // Hörtipp: ab seinem Datum 12 Uhr bis zum folgenden Montag 0 Uhr als Erstes unter „Weitere Beiträge“
  document.querySelectorAll('[data-tipp]').forEach(li => {
    const [y, m, d] = li.dataset.tipp.split('-').map(Number);
    const ab = new Date(y, m - 1, d, 12), bis = new Date(y, m - 1, d);
    do { bis.setDate(bis.getDate() + 1); } while (bis.getDay() !== 1);
    const jetzt = new Date(), an = jetzt >= ab && jetzt < bis;
    li.hidden = !an;
  });
  const ka = $('keinealben');
  if (ka) ka.hidden = !!document.querySelector('[data-wechsel]:not([hidden])');
  const dl = $('dates');
  if (dl && !dl.querySelector('.date')) { dl.remove(); $('nodates').hidden = false; }

  // Suche in Terminliste und Veranstalterverzeichnis: jedes Suchwort muss am Anfang eines Wortes stehen
  // (so reagiert die Liste schon beim ersten Buchstaben sichtbar)
  const norm = t => t.toLowerCase().replace(/ß/g, 'ss').replace(/&amp;/g, '&').replace(/\./g, '');
  const woerter = t => norm(t).split(/[^0-9a-zäöüßéèáàçñ]+/).filter(Boolean);
  const gefunden = (text, frage) => { const w = woerter(text); return woerter(frage).every(f => w.some(x => x.startsWith(f))); };

  // Terminliste filtern: Suche (Stadt, Künstler, Ort) und Region (Alle, Deutschland, OWL, Bundesländer, Ausland)
  const tf = $('tfilter');
  if (tf && $('dates')) {
    tf.hidden = false;
    const suche = $('tf-suche'), region = $('tf-region');
    let monat = '';  // gewählter Monat aus der Monatsübersicht ('' = alle)
    // Umkreissuche: PLZ oder Ort -> Koordinaten, gerechnet wird nur hier im Browser, nichts wird gespeichert
    const ortFeld = $('tf-ort'), kmFeld = $('tf-km'), umkInfo = $('tf-umk-info');
    let punkt = null, orte = null, plzListe = null, mehrdeutig = null, ladeVersuch = null;
    const ortNorm = t => t.toLowerCase().replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
    const kalenderOrte = new Map();  // Städte aus der Liste (auch Ausland, z. B. Kopenhagen)
    document.querySelectorAll('#dates .date[data-geo]').forEach(li => {
      const b = li.querySelector('.stadt'); if (!b) return;
      const [la, lo] = li.dataset.geo.split(',').map(Number);
      const land = li.querySelector('.land'); const name = b.textContent.trim();
      const anzeige = land && land.textContent !== 'Deutschland' ? name + ' (' + land.textContent + ')' : name;
      if (!kalenderOrte.has(ortNorm(name))) kalenderOrte.set(ortNorm(name), [la, lo, anzeige]);
    });
    const laden = () => ladeVersuch || (ladeVersuch = fetch('/assets/data/orte-de.txt').then(a => a.text()).then(text => {
      orte = new Map(); plzListe = new Map(); mehrdeutig = new Map();
      text.split('\n').forEach(z => {
        if (!z || z[0] === '#') return;
        const [n, la, lo] = z.split('|'), p = [+la, +lo, n];
        if (/^\d{5}$/.test(n)) plzListe.set(n, p);
        else {
          const k = ortNorm(n); if (!orte.has(k)) orte.set(k, p);
          const kurz = ortNorm(n.replace(/ \(.*\)$/, ''));
          if (kurz !== k) { if (!mehrdeutig.has(kurz)) mehrdeutig.set(kurz, []); mehrdeutig.get(kurz).push(p); }
        }
      });
    }).catch(() => { ladeVersuch = null; }));
    const entfernung = (a, b) => {
      const r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
      const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
      return 12742 * Math.asin(Math.sqrt(h));
    };
    const ortSuchen = () => {
      const t = ortFeld.value.trim(), k = ortNorm(t);
      punkt = null;
      if (!t) { umkInfo.textContent = ''; return; }
      if (!orte) { umkInfo.textContent = 'Ortsliste wird geladen …'; laden().then(() => { ortSuchen(); filtern(); }); return; }
      const istPlz = /^\d{5}$/.test(t);
      let hinweis = '';
      if (istPlz) punkt = plzListe.get(t);
      else {
        // gleichnamige Orte (z. B. Mühlhausen): eine Variante aus der Vorschlagsliste gilt genau,
        // sonst der Ort aus unserem Kalender bzw. der erste, mit Hinweis
        const varianten = mehrdeutig.get(k);
        punkt = (!varianten && orte.get(k)) || kalenderOrte.get(k) || orte.get(k);
        if (varianten && punkt) {
          const nah = varianten.reduce((a, b) => entfernung(punkt, a) < entfernung(punkt, b) ? a : b);
          punkt = nah; hinweis = ' Andere Orte mit diesem Namen stehen in der Vorschlagsliste.';
        }
      }
      if (!punkt && /^\d{2,4}$/.test(t)) { umkInfo.textContent = 'Bitte die ganze Postleitzahl eingeben.'; return; }
      umkInfo.textContent = punkt ? 'Umkreis von ' + kmFeld.value + ' km um ' + (istPlz ? 'PLZ ' + t : punkt[2]) + '.' + hinweis : 'Diesen Ort kennen wir nicht. Versuch es mit der Postleitzahl oder dem Nachbarort.';
    };
    const vorschlaege = () => {
      const k = ortNorm(ortFeld.value), dl = $('tf-orte'); dl.replaceChildren();
      if (!orte || k.length < 2 || /^\d/.test(k)) return;
      const namen = new Set();
      for (const [, p] of kalenderOrte) if (p[2].includes('(') && ortNorm(p[2]).startsWith(k)) namen.add(p[2]);
      for (const [, p] of orte) if (ortNorm(p[2]).startsWith(k)) namen.add(p[2]);
      [...namen].sort((a, b) => a.length - b.length || a.localeCompare(b, 'de')).slice(0, 8).forEach(n => { const o = document.createElement('option'); o.value = n; dl.append(o); });
    };
    const filtern = () => {
      const q = suche.value.trim(), r = region.value;
      const km = +kmFeld.value;
      let treffer = 0;
      const proMonat = {};
      document.querySelectorAll('#dates .date').forEach(li => {
        const passt = gefunden(li.dataset.suche, q);
        let imUmkreis = true, abstand = null;
        if (punkt) {
          imUmkreis = false;
          if (li.dataset.geo) { abstand = entfernung(punkt, li.dataset.geo.split(',').map(Number)); imUmkreis = abstand <= km; }
        }
        let schild = li.querySelector('.km');
        if (abstand !== null && imUmkreis) {
          if (!schild) { schild = document.createElement('small'); schild.className = 'km'; li.querySelector('time').append(schild); }
          schild.textContent = abstand < 5 ? 'im Ort' : 'ca. ' + Math.round(abstand / 5) * 5 + ' km';
        } else if (schild) schild.remove();
        const ok = (r === 'alle' || li.dataset.region.split(' ').includes(r)) && passt && imUmkreis;
        const mid = li.closest('.monat').id;
        if (ok) proMonat[mid] = (proMonat[mid] || 0) + 1;
        const zeigen = ok && (!monat || mid === monat);
        li.hidden = !zeigen; if (zeigen) treffer++;
      });
      if (monat && !proMonat[monat]) { monat = ''; return filtern(); }
      document.querySelectorAll('#dates .monat').forEach(m => {
        m.hidden = !m.querySelector('.date:not([hidden])');
        const k = m.querySelector('.mk-anz'), n = proMonat[m.id] || 0; if (k) k.textContent = n === 1 ? '1 Termin' : n + ' Termine';
      });
      $('tf-leer').hidden = treffer > 0;
      // Monatsübersicht rechts: Filter nach Monat, Zahlen richten sich nach Suche und Region
      const ml = $('monatsliste');
      if (ml) {
        const ul = ml.querySelector('ul'); ul.replaceChildren();
        const eintrag = (id, text, n) => {
          const li = document.createElement('li'), a = document.createElement('a');
          a.href = '#'; a.dataset.monat = id; a.innerHTML = '<span></span><small></small>';
          a.firstChild.textContent = text; a.lastChild.textContent = n;
          if (id === monat) a.setAttribute('aria-current', 'true');
          li.append(a); ul.append(li);
        };
        const gesamt = Object.values(proMonat).reduce((x, y) => x + y, 0);
        if (gesamt) eintrag('', 'Alle Monate', gesamt.toLocaleString('de-DE'));
        document.querySelectorAll('#dates .monat').forEach(m => { if (proMonat[m.id]) eintrag(m.id, m.querySelector('.mk-name').textContent, proMonat[m.id]); });
        ml.hidden = !gesamt;
      }
      const anz = $('tf-anzahl');
      // Ohne Auswahl: Gesamtzahl aller kommenden Termine, sonst Trefferzahl
      anz.textContent = (q || r !== 'alle' || monat || punkt) ? (treffer === 1 ? '1 Termin gefunden' : treffer.toLocaleString('de-DE') + ' Termine gefunden') : (treffer === 1 ? 'Insgesamt 1 Termin' : 'Insgesamt ' + treffer.toLocaleString('de-DE') + ' Termine');
    };
    const mlk = $('monatsliste');
    if (mlk) mlk.addEventListener('click', ev => {
      const a = ev.target.closest('a[data-monat]'); if (!a) return;
      ev.preventDefault(); monat = a.dataset.monat; filtern();
      const top = $('dates').getBoundingClientRect().top + scrollY - 16; if (scrollY > top) scrollTo({ top, behavior: 'smooth' });
    });
    ['input', 'keyup', 'search', 'change'].forEach(ev => suche.addEventListener(ev, filtern));
    region.addEventListener('change', filtern);
    if (ortFeld) {
      ortFeld.addEventListener('focus', laden, { once: true });
      ortFeld.addEventListener('input', () => { vorschlaege(); ortSuchen(); filtern(); });
      ortFeld.addEventListener('search', () => { ortSuchen(); filtern(); });
      kmFeld.addEventListener('change', () => { ortSuchen(); filtern(); });
    }
    // Enter: Filter anwenden und Tastatur auf dem Handy schließen
    tf.addEventListener('submit', ev => { ev.preventDefault(); filtern(); suche.blur(); if (ortFeld) ortFeld.blur(); });
    // Link mit Vorauswahl, z. B. /termine/?region=owl
    const vorwahl = new URLSearchParams(location.search).get('region');
    if (vorwahl && [...region.options].some(o => o.value === vorwahl)) region.value = vorwahl;
    // Link mit Suchwort, z. B. /termine/?suche=Kaiserkeller
    const suchwort = new URLSearchParams(location.search).get('suche');
    if (suchwort) suche.value = suchwort;
    filtern();
  }

  // Veranstalterverzeichnis filtern: Suche (Name, Stadt) und Region (OWL, Bundesländer)
  const vf = $('vfilter');
  if (vf) {
    vf.hidden = false;
    // Städte nach deutschem Alphabet (Übach-Palenberg bei U, nicht hinter Z)
    if (!vf.dataset.wort) $('vliste').append(...[...$('vliste').children].sort((a, b) => a.querySelector('.vz-stadt').textContent.localeCompare(b.querySelector('.vz-stadt').textContent, 'de')));
    const suche = $('vf-suche'), region = $('vf-region');
    const filtern = () => {
      let treffer = 0;
      document.querySelectorAll('#vliste li').forEach(li => {
        const ok = (region.value === 'alle' || li.dataset.region.split(' ').includes(region.value)) && gefunden(li.dataset.suche, suche.value);
        li.hidden = !ok; if (ok) treffer++;
      });
      $('vf-leer').hidden = treffer > 0;
      $('vf-anzahl').textContent = treffer + ' ' + (treffer === 1 && vf.dataset.wort ? 'Band' : vf.dataset.wort || 'Veranstalter');
    };
    suche.addEventListener('input', filtern);
    region.addEventListener('change', filtern);
    vf.addEventListener('submit', ev => { ev.preventDefault(); filtern(); suche.blur(); });
    filtern();
  }

  // Startseite: Anzahl der Termine ohne die inzwischen vergangenen
  document.querySelectorAll('.termin-anzahl').forEach(ta => {
    const d = new Date(), tag = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    const n = ta.dataset.n - ta.dataset.tage.split(' ').filter(t => t && t < tag).length;
    ta.textContent = n.toLocaleString('de-DE');
  });

  // Aufmacher mit Cover: Hintergrund unter dem Text aus dem Cover. Helle Cover werden stärker abgedunkelt, damit der Text immer lesbar bleibt (--hell).
  // Darf das Cover nicht bearbeitet werden (.ton: BMG/Concord), gibt es nur einen Verlauf in seinem mittleren Farbton (--ton)
  document.querySelectorAll('.hg img').forEach(bild => {
    const messen = () => {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const x = c.getContext('2d'); x.drawImage(bild, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data, s = [0, 0, 0]; let g = 0, l = 0;
      for (let i = 0; i < d.length; i += 4) {
        const hell = Math.max(d[i], d[i + 1], d[i + 2]), w = hell > 40 ? hell - Math.min(d[i], d[i + 1], d[i + 2]) + 1 : 1;
        l += (.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]) / 576;
        g += w; for (let k = 0; k < 3; k++) s[k] += d[i + k] * w;
      }
      const f = 84 / Math.max(...s.map(v => v / g), 1), st = bild.parentNode.style;
      st.setProperty('--ton', 'rgb(' + s.map(v => Math.round(v / g * f)) + ')');
      st.setProperty('--hell', Math.min(1, 95 / Math.max(l, 1)).toFixed(2));
    };
    if (bild.closest('.ton')) bild.loading = 'eager';
    if (bild.complete && bild.naturalWidth) messen(); else bild.addEventListener('load', messen);
  });

  // Blues vor Ort: die nächsten Termine in OWL
  document.querySelectorAll('.owl-termine').forEach(box => {
    const n = +box.dataset.anzahl || 5;
    [...box.querySelectorAll('li[data-tag]')].filter(li => { const [y, m, d] = li.dataset.tag.split('-').map(Number); return new Date(y, m - 1, d) >= heute; }).slice(0, n).forEach(li => { li.hidden = false; });
  });

  // Startseite: Punkte im Aufmacher schalten zwischen den Beiträgen um (kein automatischer Wechsel)
  const buehne = $('buehne');
  if (buehne) {
    const punkte = [...buehne.querySelectorAll('.pu')], folien = [...buehne.querySelectorAll('.fo')];
    let aktiv = 0;
    const zeige = (i, r) => {
      aktiv = (i + folien.length) % folien.length;
      folien.forEach((f, j) => { f.hidden = j !== aktiv; f.classList.remove('von-rechts', 'von-links'); });
      folien[aktiv].classList.add(r < 0 ? 'von-links' : 'von-rechts');
      punkte.forEach((q, j) => { if (j === aktiv) q.setAttribute('aria-current', 'true'); else q.removeAttribute('aria-current'); });
    };
    punkte.forEach((p, i) => p.addEventListener('click', () => { if (i !== aktiv) zeige(i, i - aktiv); }));
    buehne.querySelectorAll('.pfl').forEach(p => p.addEventListener('click', () => zeige(aktiv + Number(p.dataset.schritt), Number(p.dataset.schritt))));
    // Am Handy: Aufmacher mit dem Finger wechseln, senkrechtes Scrollen bleibt möglich
    if (folien.length > 1) {
      let x0 = null, y0 = 0;
      buehne.addEventListener('touchstart', e => {
        x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY;
        buehne.querySelectorAll('img[loading]').forEach(b => { b.loading = 'eager'; });
      }, { passive: true });
      buehne.addEventListener('touchend', e => {
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) zeige(aktiv + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      }, { passive: true });
    }
  }

  // Startseite: die nächsten fünf Termine unter „Nächste Termine“
  const tk = $('tkarte');
  if (tk) {
    const alle = [...tk.querySelectorAll('.tnext')].filter(el => { const [y, m, d] = el.dataset.tag.split('-').map(Number); return new Date(y, m - 1, d) >= heute; })
      // Am selben Tag: vorgezogene Termine zuerst (Feld „Auf der Startseite vorziehen“)
      .sort((a, b) => a.dataset.tag.localeCompare(b.dataset.tag) || (b.dataset.vor ? 1 : 0) - (a.dataset.vor ? 1 : 0)).slice(0, 5);
    alle.forEach(el => {
      tk.appendChild(el);
      el.hidden = false;
    });
  }

  // Laufband: Konzerte von heute und Meldungen bis zum Ablaufdatum zeigen
  const tick = $('ticker');
  if (tick) {
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const h = iso(heute);
    const items = [...tick.querySelectorAll('.tk-item')];
    items.forEach(el => {
      if (el.dataset.heute) el.hidden = el.dataset.heute !== h;
      else if (el.dataset.wtag) el.hidden = +el.dataset.wtag !== heute.getDay();
      else if (el.dataset.bis && el.dataset.bis < h) el.remove();
    });
    const sicht = items.filter(el => el.isConnected && !el.hidden);
    items.forEach(el => { if (el.isConnected && el.hidden) el.remove(); });
    if (sicht.length) {
      tick.hidden = false;
      const inner = tick.querySelector('.tk-inner');
      if (sicht.length > 1) tick.classList.add('mehrere');
      if ((sicht.length > 1 || 'laufen' in sicht[0].dataset) && tick.classList.contains('bewegt') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const kopie = inner.cloneNode(true); kopie.setAttribute('aria-hidden', 'true');
        kopie.querySelectorAll('a').forEach(a => a.tabIndex = -1);
        inner.parentNode.appendChild(kopie);
        if (sicht.length === 1) tick.classList.add('einzeln');
        tick.classList.add('laeuft');
        const dauer = Math.max(20, inner.offsetWidth / 40);
        tick.style.setProperty('--dauer', dauer + 's');
      }
    }
  }

  // YouTube-Zwei-Klick: Video wird erst nach Klick von youtube-nocookie.com geladen
  const ytId = v => {
    const m = String(v).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
    return m ? m[1] : (/^[\w-]{11}$/.test(v) ? v : null);
  };
  document.querySelectorAll('.yt').forEach(box => {
    const id = ytId(box.dataset.yt);
    if (!id) { box.remove(); return; }
    box.querySelector('button').addEventListener('click', ev => {
      if (ev.target.closest('a')) return;
      const f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1';
      f.title = 'YouTube-Video';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      box.replaceChildren(f);
    });
  });

  // Links zu anderen Seiten im neuen Tab öffnen, ohne Herkunftsangabe
  document.querySelectorAll('a[href^="http"]').forEach(a => {
    if (a.host !== location.host) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  });
}

/* Albumseite (neues Design): fette Absatzzeilen als Zwischenüberschriften, Sprungzeile „Im Artikel“, „Kurz gesagt“ abgesetzt, Anspieltipp-Titel */
(function () {
  document.querySelectorAll('.albumseite .al-text, .wissensseite .al-text').forEach(function (at) {
    var nav = at.querySelector('.im-artikel'), n = 0;
    at.querySelectorAll(':scope > p, :scope > .quellen > p').forEach(function (p) {
      var st = p.firstElementChild, t = p.textContent.trim();
      if (!st || p.children.length !== 1 || st.tagName !== 'STRONG' || st.textContent.trim() !== t || t.indexOf(' – ') > -1) return;
      var h = document.createElement('h2');
      h.className = 'zw'; h.textContent = t;
      h.id = t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      p.replaceWith(h);
      if (t === 'Kurz gesagt') {
        var box = document.createElement('div'); box.className = 'kurz';
        h.before(box); box.appendChild(h);
        while (box.nextElementSibling && box.nextElementSibling.tagName === 'P' && !box.nextElementSibling.matches('.zw')) {
          var nx = box.nextElementSibling;
          if (nx.firstElementChild && nx.firstElementChild.tagName === 'STRONG' && nx.children.length === 1 && nx.firstElementChild.textContent.trim() === nx.textContent.trim()) break;
          box.appendChild(nx);
        }
        return;
      }
      if (nav) {
        var a = document.createElement('a');
        a.href = '#' + h.id; a.textContent = t.split(':')[0];
        nav.appendChild(a); n++;
      }
    });
    if (nav && n > 1) nav.hidden = false;
    var ap = at.querySelector('.anspiel > p');
    if (ap) {
      var m = ap.innerHTML.match(/^\s*(„[^“]+“)\s*[–-]\s*([\s\S]*)$/);
      if (m) {
        var s = document.createElement('p'); s.className = 'an-song'; s.textContent = m[1];
        ap.before(s);
        ap.innerHTML = m[2].charAt(0).toUpperCase() + m[2].slice(1);
      }
    }
  });
})();
