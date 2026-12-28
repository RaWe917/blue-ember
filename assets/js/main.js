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
  // Albumvorstellungen: 14 Tage ab Erscheinen unter „Neue Alben“ (mit rotem NEU), danach unter „Alben“
  const frisch = s => { const [y, m, d] = s.split('-').map(Number); return (heute - new Date(y, m - 1, d)) < 14 * 864e5; };
  const erschienen = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) <= heute; };
  document.querySelectorAll('.neu-frisch').forEach(n => { n.hidden = !(frisch(n.dataset.vo) && erschienen(n.dataset.vo)); });
  document.querySelectorAll('[data-wechsel]').forEach(li => { li.hidden = (li.dataset.wechsel === 'neu') !== frisch(li.dataset.vo); });
  // Vorankündigungen: „DEMNÄCHST“ bis zum Erscheinungstag
  document.querySelectorAll('.bald').forEach(n => { const [y, m, d] = n.dataset.vo.split('-').map(Number); n.hidden = new Date(y, m - 1, d) <= heute; });
  // Hörtipp: ab seinem Datum 12 Uhr bis zum folgenden Montag 0 Uhr ganz vorn auf der Startseite, dafür vierte Karte ausblenden
  document.querySelectorAll('[data-tipp]').forEach(li => {
    const [y, m, d] = li.dataset.tipp.split('-').map(Number);
    const ab = new Date(y, m - 1, d, 12), bis = new Date(y, m - 1, d);
    do { bis.setDate(bis.getDate() + 1); } while (bis.getDay() !== 1);
    const jetzt = new Date(), an = jetzt >= ab && jetzt < bis;
    li.hidden = !an;
    const p4 = document.querySelector('[data-platz4]'); if (p4) p4.hidden = an;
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
    const filtern = () => {
      const q = suche.value.trim(), r = region.value;
      let treffer = 0;
      const proMonat = {};
      document.querySelectorAll('#dates .date').forEach(li => {
        const passt = gefunden(li.dataset.suche, q);
        const ok = (r === 'alle' || li.dataset.region.split(' ').includes(r)) && passt;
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
        if (gesamt) eintrag('', 'Alle Monate', gesamt);
        document.querySelectorAll('#dates .monat').forEach(m => { if (proMonat[m.id]) eintrag(m.id, m.querySelector('.mk-name').textContent, proMonat[m.id]); });
        ml.hidden = !gesamt;
      }
      const anz = $('tf-anzahl');
      // Ohne Auswahl: Gesamtzahl aller kommenden Termine, sonst Trefferzahl
      anz.textContent = (q || r !== 'alle' || monat) ? (treffer === 1 ? '1 Termin gefunden' : treffer + ' Termine gefunden') : (treffer === 1 ? 'Insgesamt 1 Termin' : 'Insgesamt ' + treffer + ' Termine');
    };
    const mlk = $('monatsliste');
    if (mlk) mlk.addEventListener('click', ev => {
      const a = ev.target.closest('a[data-monat]'); if (!a) return;
      ev.preventDefault(); monat = a.dataset.monat; filtern();
      const top = $('dates').getBoundingClientRect().top + scrollY - 16; if (scrollY > top) scrollTo({ top, behavior: 'smooth' });
    });
    ['input', 'keyup', 'search', 'change'].forEach(ev => suche.addEventListener(ev, filtern));
    region.addEventListener('change', filtern);
    // Enter: Filter anwenden und Tastatur auf dem Handy schließen
    tf.addEventListener('submit', ev => { ev.preventDefault(); filtern(); suche.blur(); });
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
  const ta = $('termin-anzahl');
  if (ta) {
    const d = new Date(), tag = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    const n = ta.dataset.n - ta.dataset.tage.split(' ').filter(t => t && t < tag).length;
    ta.textContent = 'Derzeit: ' + String(n).replace(/\B(?=(\d{3})+$)/g, '.') + (n === 1 ? ' Termin' : ' Termine');
  }

  // Blues vor Ort: die nächsten Termine in OWL
  document.querySelectorAll('.owl-termine').forEach(box => {
    const n = +box.dataset.anzahl || 5;
    [...box.querySelectorAll('li[data-tag]')].filter(li => { const [y, m, d] = li.dataset.tag.split('-').map(Number); return new Date(y, m - 1, d) >= heute; }).slice(0, n).forEach(li => { li.hidden = false; });
  });

  // Startseite: die nächsten kommenden Termine anzeigen (PC: sechs in der hohen Kachel, sonst zwei), Rest am selben Tag als Hinweis
  const tk = $('tkarte');
  if (tk) {
    const alle = [...tk.querySelectorAll('.tnext')].filter(el => { const [y, m, d] = el.dataset.tag.split('-').map(Number); return new Date(y, m - 1, d) >= heute; })
      // Am selben Tag: vorgezogene Termine zuerst (Feld „Auf der Startseite vorziehen“)
      .sort((a, b) => a.dataset.tag.localeCompare(b.dataset.tag) || (b.dataset.vor ? 1 : 0) - (a.dataset.vor ? 1 : 0));
    if (alle.length) {
      const gross = window.matchMedia('(min-width:1001px)');
      const zeige = () => {
        const anzahl = gross.matches ? 6 : 2;
        const w = tk.querySelector('.tweitere');
        alle.forEach(el => { el.hidden = true; el.classList.remove('tzweit'); el.querySelectorAll('.tdatum').forEach(x => x.hidden = false); });
        w.hidden = true;
        const zeigen = alle.slice(0, anzahl);
        // In sortierter Reihenfolge vor den Hinweis stellen
        zeigen.forEach(el => tk.querySelector('.tbox').insertBefore(el, w));
        zeigen.forEach((el, i) => {
          el.hidden = false;
          if (i > 0) {
            el.classList.add('tzweit');
            // Gleicher Tag wie der Termin davor: Datum nicht wiederholen
            if (el.dataset.tag === zeigen[i - 1].dataset.tag) el.querySelectorAll('.tdatum').forEach(x => x.hidden = true);
          }
        });
        const letzter = zeigen[zeigen.length - 1];
        const n = alle.slice(anzahl).filter(el => el.dataset.tag === letzter.dataset.tag).length;
        if (n > 0) {
          w.textContent = `+ ${n} ${n === 1 ? 'weiteres Konzert' : 'weitere Konzerte'} am ${letzter.querySelector('.tdatum').textContent.slice(0, 6)}`;
          w.hidden = false;
        }
      };
      zeige();
      gross.addEventListener('change', zeige);
    } else tk.remove();
  }

  // Laufband: Konzerte von heute und Meldungen bis zum Ablaufdatum zeigen
  const tick = $('ticker');
  if (tick) {
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const h = iso(heute);
    const items = [...tick.querySelectorAll('.tk-item')];
    items.forEach(el => {
      if (el.dataset.heute) el.hidden = el.dataset.heute !== h;
      else if (el.dataset.bis && el.dataset.bis < h) el.remove();
    });
    const sicht = items.filter(el => el.isConnected && !el.hidden);
    items.forEach(el => { if (el.isConnected && el.hidden) el.remove(); });
    if (sicht.length) {
      tick.hidden = false;
      const inner = tick.querySelector('.tk-inner');
      if (sicht.length > 1 && tick.classList.contains('bewegt') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const kopie = inner.cloneNode(true); kopie.setAttribute('aria-hidden', 'true');
        kopie.querySelectorAll('a').forEach(a => a.tabIndex = -1);
        inner.parentNode.appendChild(kopie);
        const dauer = Math.max(20, inner.scrollWidth / 40);
        tick.style.setProperty('--dauer', dauer + 's');
        tick.classList.add('laeuft');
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
