#!/usr/bin/env python3
"""Koordinaten für die Umkreissuche im Terminkalender.

Zwei Aufgaben:
  python3 _werkzeuge/orte.py aufbereiten ORDNER
      Liest die Postleitzahl-Dateien von GeoNames (CC BY 4.0, www.geonames.org)
      aus ORDNER (DE/zipcodes.de.csv usw.) und schreibt
      _werkzeuge/geodaten/orte.tsv (alle sieben Länder, nur für dieses Skript) und
      assets/data/orte-de.txt (PLZ und Orte in Deutschland, für das Suchfeld).
  python3 _werkzeuge/orte.py
      Sucht für jede Stadt im Terminkalender die Koordinaten und schreibt
      _data/orte.yml. Läuft automatisch, wenn neue Termine dazukommen.
      Ausnahmen und deutsche Namen ausländischer Orte: _data/orte-zusatz.yml
"""
import csv, glob, os, re, sys, collections

WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEO = os.path.join(WURZEL, '_werkzeuge', 'geodaten', 'orte.tsv')
SUCHE = os.path.join(WURZEL, 'assets', 'data', 'orte-de.txt')
LAENDER = {'DE': 'Deutschland', 'AT': 'Österreich', 'CH': 'Schweiz', 'NL': 'Niederlande',
           'BE': 'Belgien', 'DK': 'Dänemark', 'LU': 'Luxemburg'}
BL = {'BW': 'Baden-Württemberg', 'BY': 'Bayern', 'BE': 'Berlin', 'BB': 'Brandenburg', 'HB': 'Bremen',
      'HH': 'Hamburg', 'HE': 'Hessen', 'MV': 'Mecklenburg-Vorpommern', 'NI': 'Niedersachsen',
      'NW': 'Nordrhein-Westfalen', 'RP': 'Rheinland-Pfalz', 'SL': 'Saarland', 'SN': 'Sachsen',
      'ST': 'Sachsen-Anhalt', 'SH': 'Schleswig-Holstein', 'TH': 'Thüringen'}


FIRMA = re.compile(r'\b(GmbH|KG|e\.V\.|Verwaltung|Tagblatt|Zeitung|Verlag|Bank|Versicherung|Sparkasse|'
                   r'Finanzamt|Universität|Klinik|Telekom|\w*GmbH|Rundfunk|AG|Kaserne|Zentrale|Filiale|Postfach)\b', re.I)


def norm(s):
    s = s.lower().replace('ß', 'ss').replace('’', "'").replace('st.', 'sankt')
    return re.sub(r'\s+', ' ', s).strip()


def mitte(punkte):
    """Mittelpunkt der größten Gruppe (gleichnamige Orte weit auseinander zählen nicht mit)."""
    if len(punkte) > 2:
        nah = lambda a, b: abs(a[0] - b[0]) < 0.15 and abs(a[1] - b[1]) < 0.22
        kern = max(punkte, key=lambda a: sum(nah(a, b) for b in punkte))
        punkte = [b for b in punkte if nah(kern, b)]
    return (round(sum(p[0] for p in punkte) / len(punkte), 3), round(sum(p[1] for p in punkte) / len(punkte), 3))


def aufbereiten(ordner):
    orte = collections.defaultdict(list)   # (Anzeigename, Region) -> Punkte
    plz = collections.defaultdict(list)
    for cc in LAENDER:
        for r in csv.DictReader(open(f'{ordner}/{cc}/zipcodes.{cc.lower()}.csv', encoding='utf-8')):
            try:
                p = (float(r['latitude']), float(r['longitude']))
            except ValueError:
                continue
            name = r['place'].strip()
            if cc == 'DE':
                plz[r['zipcode']].append(p)
            # Firmen und Behörden mit eigener Postleitzahl auslassen
            if not name or '"' in name or FIRMA.search(name):
                continue
            region = BL.get(r['state_code'], '') if cc == 'DE' else LAENDER[cc]
            if cc == 'DE' and not region:
                continue
            orte[(name, region)].append(p)
    os.makedirs(os.path.dirname(GEO), exist_ok=True)
    with open(GEO, 'w', encoding='utf-8') as f:
        f.write('# Quelle: GeoNames (www.geonames.org), CC BY 4.0. Ort, Region, Breite, Länge\n')
        for (name, region), pp in sorted(orte.items()):
            la, lo = mitte(pp)
            f.write(f'{name}\t{region}\t{la}\t{lo}\n')
    # Datei für das Suchfeld: nur Deutschland, Koordinaten auf zwei Stellen (gut 1 km genau)
    de = {k: v for k, v in orte.items() if k[1] in BL.values()}
    zahl = collections.Counter(n for n, _ in de)
    os.makedirs(os.path.dirname(SUCHE), exist_ok=True)
    with open(SUCHE, 'w', encoding='utf-8') as f:
        f.write('# Quelle: GeoNames (www.geonames.org), CC BY 4.0\n')
        for k in sorted(plz):
            la, lo = mitte(plz[k])
            f.write(f'{k}|{la:.2f}|{lo:.2f}\n')
        for (name, region), pp in sorted(de.items()):
            la, lo = mitte(pp)
            anzeige = f'{name} ({region})' if zahl[name] > 1 else name
            f.write(f'{anzeige}|{la:.2f}|{lo:.2f}\n')
    print(len(orte), 'Orte,', len(plz), 'Postleitzahlen')


def lies_yaml_einfach(pfad):
    """Nur das schlichte Format "Schlüssel: Wert" aus _data/orte-zusatz.yml."""
    d = {}
    if os.path.exists(pfad):
        for z in open(pfad, encoding='utf-8'):
            if ':' in z and not z.lstrip().startswith('#'):
                k, v = z.split(':', 1)
                d[k.strip().strip('"')] = v.strip().strip('"')
    return d


def kalender():
    index = collections.defaultdict(list)
    for z in open(GEO, encoding='utf-8'):
        if z.startswith('#'):
            continue
        name, region, la, lo = z.rstrip('\n').split('\t')
        p = (float(la), float(lo))
        index[(norm(name), region)].append(p)
        kurz = re.split(r'[,(/]', name)[0]
        if norm(kurz) != norm(name):
            index[(norm(kurz), region)].append(p)
    zusatz = lies_yaml_einfach(os.path.join(WURZEL, '_data', 'orte-zusatz.yml'))
    owl = set()
    owlpfad = os.path.join(WURZEL, '_data', 'owl.yml')
    if os.path.exists(owlpfad):
        owl = {z.strip().lstrip('-').strip().strip('"') for z in open(owlpfad, encoding='utf-8') if z.strip().startswith('-')}
    ergebnis, fehlt = {}, set()
    for datei in glob.glob(os.path.join(WURZEL, '_termine', '*.md')):
        text = open(datei, encoding='utf-8').read()
        feld = lambda n: (re.search(rf'^{n}:\s*(.*)$', text, re.M) or [None, ''])[1].strip().strip('"')
        stadt, bl, ort = feld('stadt'), feld('bundesland'), feld('ort')
        if not stadt:
            continue
        if not bl and stadt in owl:
            bl = 'Nordrhein-Westfalen'
        region = bl
        if bl == 'Ausland' or feld('ausland') == 'true':
            region = ort.rsplit('(', 1)[1].split(')')[0] if '(' in ort else ''
        schluessel = f'{stadt}|{region}'
        if schluessel in ergebnis:
            continue
        if schluessel in zusatz or stadt in zusatz:
            ergebnis[schluessel] = zusatz.get(schluessel) or zusatz[stadt]
            continue
        treffer = None
        for versuch in (stadt, re.split(r'[(/]', stadt)[0], stadt.split('(')[-1].rstrip(')')):
            n = norm(versuch)
            if region and (n, region) in index:
                treffer = index[(n, region)]
                break
            if not region:
                # ohne Bundesland nur, wenn der Name in Deutschland eindeutig ist
                gruppen = [pp for (k, r), pp in index.items() if k == n and r in BL.values()]
                alle = gruppen[0] if len(gruppen) == 1 else None
                if alle:
                    treffer = alle
                    break
        if not treffer and region:
            # z. B. Frankfurt -> Frankfurt am Main, Odense -> Odense C: der größte passende Ort
            n = norm(stadt)
            kand = [pp for (k, r), pp in index.items() if r == region and k.startswith(n + ' ')]
            if kand:
                treffer = max(kand, key=len)
        if treffer:
            la, lo = mitte(treffer)
            ergebnis[schluessel] = f'{la},{lo}'
        else:
            fehlt.add(schluessel)
    with open(os.path.join(WURZEL, '_data', 'orte.yml'), 'w', encoding='utf-8') as f:
        f.write('# Automatisch erzeugt von _werkzeuge/orte.py (Koordinaten: GeoNames, CC BY 4.0).\n')
        f.write('# Nicht von Hand ändern, Ausnahmen gehören in _data/orte-zusatz.yml.\n')
        for k in sorted(ergebnis):
            f.write(f'"{k}": "{ergebnis[k]}"\n')
    print(len(ergebnis), 'Orte mit Koordinaten')
    for k in sorted(fehlt):
        print('Ohne Koordinaten:', k)


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'aufbereiten':
        aufbereiten(sys.argv[2])
    else:
        kalender()
