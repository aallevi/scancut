# il ponte fra la libreria e lo studio di oggi: import della cartella delle scansioni (originali
# referenziati dove sono, fogli e testo dallo stato dello studio) e "Modifica in…" (Affinity o altro):
# una copia di lavoro senza perdita si apre nell'app; ogni volta che la si salva, la libreria la
# prende come nuova versione legata all'originale. L'originale non si tocca mai.

import os, re, json, time, shutil, threading, subprocess, glob
import numpy as np, cv2

from .. import core
from .db import Library, now, sha256

COLORS = ['#3399ff', '#ff8c1a', '#2fb84f', '#c84ad0', '#e0b600', '#14b8c4', '#ff4d5e', '#7a6cff']

_lib = None
_lib_lock = threading.Lock()


def series_of(rel):
    # la serie e' la cartella dentro originals/; un file sciolto non ha serie (niente nomi indovinati)
    parts = rel.split('/')
    return parts[1] if len(parts) == 3 and parts[0] == 'originals' else None


def library_path():
    p = core.settings(local=True).get('library') or os.path.join(core.ROOT, core.sc.PACKAGE)
    return os.path.expanduser(p)


def library(create=True):
    # la libreria della radice aperta (una per finestra dell'app)
    global _lib
    with _lib_lock:
        p = library_path()
        if _lib is None or _lib.path != p:
            if os.path.exists(os.path.join(p, 'library.sqlite')):
                _lib = Library(p)
            elif create:
                _lib = Library(p, create=True, name=os.path.basename(core.ROOT.rstrip('/')))
            else:
                return None
        return _lib


# ---------------------------------------------------------------- impostazioni della libreria
# (core.LIBRARY_KEYS: lettore, lettura a ogni taglio, cosa viaggia, cestino, archivio, formato dei tagli) in una riga
# 'studio' della tabella setting. La prima volta ci passano quelle che questo Mac aveva (si spostano, una volta)
def _own_settings(mac):
    lib = library(create=False)
    if not lib:
        return None
    r = lib.db.execute("SELECT value FROM setting WHERE key = 'studio'").fetchone()
    if r:
        return json.loads(r[0])
    with lib.db:
        lib.db.execute("INSERT OR IGNORE INTO setting (key, value) VALUES ('studio', ?)", (json.dumps(mac),))
    lib.log('settings', 'library', lib.meta('uuid'), moved_in=sorted(mac))
    return json.loads(lib.db.execute("SELECT value FROM setting WHERE key = 'studio'").fetchone()[0])


def _put_own_settings(new):
    lib = library(create=False)
    if not lib:
        return False
    with lib.db:
        r = lib.db.execute("SELECT value FROM setting WHERE key = 'studio'").fetchone()
        cur = json.loads(r[0]) if r else {}
        cur.update(new)
        lib.db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('studio', ?)", (json.dumps(cur),))
    lib.log('settings', 'library', lib.meta('uuid'), **{k: (v if not isinstance(v, (dict, list)) else '…') for k, v in new.items()})
    return True


core.LIBRARY_HOOK = (_own_settings, _put_own_settings)


def rel_of(lib, asset):
    # il percorso dentro la radice (per anteprime e studio), se c'e'
    p = os.path.realpath(lib.asset_path(asset))
    return core.relpath(p) if p.startswith(core.ROOT + os.sep) else None


# ---------------------------------------------------------------- import della cartella di oggi

def import_root(lib, progress=None, log=print):
    files = []
    for base, dirs, fs in os.walk(core.abspath('originals')):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        files += [os.path.join(base, f) for f in sorted(fs) if core.is_image(f)]
    added = 0
    for i, path in enumerate(files):
        rel = core.relpath(path)
        aid, new = lib.add_asset(path, managed=False)
        row = lib.db.execute('SELECT item_id FROM item_asset WHERE asset_id = ? ORDER BY position LIMIT 1', (aid,)).fetchone()
        if row:
            iid = row[0]
            sid = lib.series(series_of(rel))                 # la serie segue dove sta il file (niente nomi indovinati)
            if lib.db.execute('SELECT series_id FROM item WHERE id = ?', (iid,)).fetchone()[0] != sid:
                lib.db.execute('UPDATE item SET series_id = ? WHERE id = ?', (sid, iid)); lib.db.commit()
        else:
            stem = os.path.splitext(os.path.basename(path))[0]
            date = time.strftime('%Y-%m-%d', time.localtime(os.path.getmtime(path)))
            iid = lib.new_item(stem, kind='scan', batch=series_of(rel), date=date, assets=[aid])
            added += 1
        import_cutouts(lib, rel)
        if progress:
            progress(i + 1, len(files), os.path.basename(path))
    for (u, name) in lib.db.execute('SELECT uuid, name FROM series s WHERE NOT EXISTS (SELECT 1 FROM item WHERE series_id = s.id)').fetchall():
        lib.db.execute('DELETE FROM series WHERE uuid = ?', (u,)); lib.log('remove', 'series', u, name=name, why='no objects')
    lib.db.commit()
    log(f'{len(files)} originals, {added} new item(s)')
    return {'files': len(files), 'new_items': added}


# ---------------------------------------------------------------- arrivi: scanner, file trascinati
# Regola: ogni file fra le fonti e' nella libreria (registrato appena c'e'), e chi l'ha portato lo dice
# (lo scanner con le sue impostazioni, o un file aggiunto). Non serve "aggiornare" a mano.

def record_capture(lib, path, how, name=None, series=None, device=None, settings=None):
    from .db import new_uuid
    u = new_uuid()
    lib.db.execute('INSERT INTO capture (uuid, sha256, how, name, series, device, settings, captured_at) VALUES (?,?,?,?,?,?,?,?)',
                   (u, sha256(path), how, name or os.path.basename(path), series, device,
                    json.dumps(settings) if settings else None, now()))
    lib.db.commit()
    return u


def captured(lib, uuids, after_id):
    # le fonti nate da queste scansioni (per checksum, anche se l'agente le ha rinumerate o un'altra
    # archiviazione le ha prese prima); una scansione legata a un file che c'era gia' e' una copia identica
    rows = lib.db.execute(f'SELECT c.uuid, a.* FROM capture c LEFT JOIN asset a ON a.id = c.asset_id WHERE c.uuid IN ({",".join("?" * len(uuids))})',
                          list(uuids)).fetchall() if uuids else []
    return [rel_of(lib, r) for r in rows if r['id'] and r['id'] > after_id]


_reg_last = [0.0]


_reg_lock = threading.RLock()     # una registrazione alla volta: due thread non creano lo stesso oggetto due volte


def register_new(lib, force=True):
    # le fonti nuove (arrivate nell'inbox e messe fra le fonti dall'agente) entrano nella libreria; le loro
    # registrazioni d'arrivo si legano al file per checksum. Veloce: solo i percorsi che il catalogo non ha.
    if not force and time.time() - _reg_last[0] < 3:
        return []
    with _reg_lock:
        return _register_new(lib)


def _register_new(lib):
    _reg_last[0] = time.time()
    _heal_packed(lib)
    known = {r[0] for r in lib.db.execute("SELECT path FROM asset WHERE storage = 'referenced'")}
    new = []
    for base, dirs, fs in os.walk(core.abspath('originals')):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        for f in sorted(fs):
            p = os.path.realpath(os.path.join(base, f))
            if core.is_image(f) and p not in known:
                iid, aid = item_for(lib, core.relpath(os.path.join(base, f)))
                new.append((iid, aid))
    # gli arrivi registrati prima, ora con il loro file (un file passato in JPEG XL ha un checksum nuovo: packed.tsv)
    led = os.path.join(core.ROOT, '.scancut', 'packed.tsv')
    if os.path.exists(led):
        with open(led) as f:
            lines = f.read().splitlines()
        for line in lines:
            p = line.split('\t')
            if len(p) >= 2:
                lib.db.execute('UPDATE capture SET sha256 = ? WHERE sha256 = ? AND asset_id IS NULL', (p[1], p[0]))
        lib.db.commit()
    for c in lib.db.execute('SELECT * FROM capture WHERE asset_id IS NULL').fetchall():
        a = lib.db.execute("SELECT a.id, a.uuid, a.dpi FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE a.sha256 = ? AND a.path NOT LIKE '%/studio-data/replaced/%' AND a.path NOT LIKE '%/studio-data/trash/%' "
                           "ORDER BY a.id DESC LIMIT 1", (c['sha256'],)).fetchone()
        if not a:
            continue
        st = json.loads(c['settings'] or '{}')
        lib.db.execute('UPDATE capture SET asset_id = ? WHERE id = ?', (a['id'], c['id']))
        if st.get('res') and not a['dpi']:
            lib.db.execute('UPDATE asset SET dpi = ? WHERE id = ?', (float(st['res']), a['id']))
        lib.db.commit()
        lib.log('capture', 'asset', a['uuid'], how=c['how'], device=c['device'], **{k: v for k, v in st.items() if k in ('res', 'mode', 'area', 'frames')})
    if new:
        lib.log('register', 'library', lib.meta('uuid'), sources=len(new))
    return new


def _heal_packed(lib):
    # un file passato in JPEG XL (registro packed.tsv: checksum di prima, di dopo, percorso): la sua riga segue il file.
    # Se il TIFF era gia' stato registrato e il JPEG XL anche (due oggetti per una scansione), le registrazioni
    # d'arrivo passano al JPEG XL e il doppione vuoto (niente parti, ritocchi, altri file) si toglie
    led = os.path.join(core.ROOT, '.scancut', 'packed.tsv')
    if not os.path.exists(led):
        return
    st = os.stat(led)
    key = (lib.path, st.st_size, st.st_mtime)
    if _healed.get('key') == key:
        return                                         # il registro non e' cambiato: niente di nuovo da riparare
    with open(led) as f:
        lines = f.read().splitlines()
    for line in lines:
        p = line.split('\t')
        if len(p) < 3:
            continue
        old = lib.db.execute("SELECT * FROM asset WHERE sha256 = ? AND storage = 'referenced'", (p[0],)).fetchone()
        if not old or os.path.exists(old['path']):
            continue
        path = os.path.realpath(core.abspath(os.path.join('originals', p[2])))
        if not os.path.exists(path):
            continue
        new = lib.db.execute('SELECT * FROM asset WHERE path = ?', (path,)).fetchone()
        if not new:
            lib.db.execute("UPDATE asset SET path = ?, sha256 = ?, size = ?, mime = 'image/jxl', original_name = ? WHERE id = ?",
                           (path, p[1], os.path.getsize(path), os.path.basename(path), old['id']))
            lib.db.commit()
            lib.log('move', 'asset', old['uuid'], new_path=path, why='lossless JPEG XL, same pixels')
            continue
        busy = lib.db.execute('SELECT 1 FROM region WHERE asset_id = ? UNION SELECT 1 FROM editstate WHERE asset_id = ?', (old['id'], old['id'])).fetchone()
        items = [r[0] for r in lib.db.execute('SELECT item_id FROM item_asset WHERE asset_id = ?', (old['id'],))]
        alone = all(lib.db.execute('SELECT COUNT(*) FROM item_asset WHERE item_id = ?', (i,)).fetchone()[0] == 1 and
                    not lib.db.execute('SELECT trashed_at FROM item WHERE id = ?', (i,)).fetchone()[0] for i in items)   # nel cestino: ci pensa il cestino
        if busy or not alone:
            continue                                   # c'e' lavoro sopra: non si tocca, lo dice il controllo
        lib.db.execute('UPDATE capture SET asset_id = ? WHERE asset_id = ?', (new['id'], old['id']))
        for i in items:
            u = lib.db.execute('SELECT uuid FROM item WHERE id = ?', (i,)).fetchone()[0]
            lib.db.execute('DELETE FROM search WHERE item_uuid = ?', (u,))
            lib.db.execute('DELETE FROM item_asset WHERE item_id = ?', (i,))
            lib.db.execute('DELETE FROM item WHERE id = ?', (i,))
            lib.log('merge', 'item', u, into_asset=new['uuid'], why='the same scan registered before and after JPEG XL')
        lib.db.execute('DELETE FROM asset WHERE id = ?', (old['id'],))
        lib.db.commit()
    _healed['key'] = key


_healed = {}


def new_rels(lib, new):
    # i percorsi nella radice delle fonti appena registrate
    return [rel_of(lib, lib.db.execute('SELECT * FROM asset WHERE id = ?', (aid,)).fetchone()) for _, aid in new]


def add_cut_file(lib, path):
    # un taglio portato da fuori (trascinato su Tagli): un oggetto suo, con il file come taglio
    aid, _ = lib.add_asset(path, managed=False)
    if not lib.db.execute('SELECT 1 FROM item_asset WHERE asset_id = ?', (aid,)).fetchone():
        iid = lib.new_item(os.path.splitext(os.path.basename(path))[0], kind='cut', date=time.strftime('%Y-%m-%d'), assets=[])
        lib.link_asset(iid, aid, role='cutout')
    return aid


def capture_of(lib, asset_id):
    r = lib.db.execute('SELECT how, name, series, device, settings, captured_at FROM capture WHERE asset_id = ? ORDER BY id DESC LIMIT 1', (asset_id,)).fetchone()
    return dict(r, settings=json.loads(r['settings'] or '{}')) if r else None


# ---------------------------------------------------------------- dove sono le cose: posti, numeri, categorie
# Come l'archivio del sito: un posto tiene cose (e altri posti); ogni cosa e' in un posto solo, con un numero
# li'; l'indirizzo sono i numeri dall'esterno ("1 · 24 · 5", "?" se manca). Un foglio senza posto suo ha
# quello della sua fonte; lo stesso per la categoria. Le regole (numeri liberi, niente giri) le tiene il
# database; qui si scrive e si registra ogni spostamento.

def _place_chain(lib, pid):
    out = []
    while pid:
        r = lib.db.execute('SELECT id, uuid, name, number, parent_id FROM place WHERE id = ?', (pid,)).fetchone()
        if not r:
            break
        out.insert(0, r); pid = r['parent_id']
    return out


def address(lib, place_id, number=None):
    # "1 · 24 · 5" (i numeri dall'esterno), e il nome per esteso "Cassettiera › Box 24 › Folder 5"
    ch = _place_chain(lib, place_id)
    nums = [str(r['number']) if r['number'] else '?' for r in ch] + ([str(number)] if number else ['?'] if ch else [])
    return {'address': ' · '.join(nums), 'path': ' › '.join(r['name'] for r in ch)} if ch else None


def places(lib):
    # tutti i posti, con indirizzo e quante cose tengono (parti che ci stanno, anche per la loro fonte)
    out, count = [], {}
    for rid, pid, kind in lib.db.execute("SELECT g.id, COALESCE(p.place_id, i.place_id), i.kind FROM region g JOIN item i ON i.id = g.item_id "
                                         "LEFT JOIN item p ON p.region_id = g.id WHERE g.removed_at IS NULL AND g.parent_id IS NULL "
                                         "AND g.kind = 'sheet' AND i.trashed_at IS NULL").fetchall():
        if not pid and kind == 'piece':
            pid = effective_place(lib, rid)[0]           # un pezzo di un taglio senza posto suo: quello della parte d'origine
        if pid:
            count[pid] = count.get(pid, 0) + 1
    for r in lib.db.execute('SELECT p.*, 0 AS things, (SELECT uuid FROM place q WHERE q.id = p.parent_id) AS parent FROM place p ORDER BY p.parent_id IS NOT NULL, p.number, p.name'):
        r = dict(r); r['things'] = count.get(r['id'], 0)
        a = address(lib, r['id'])
        out.append({'uuid': r['uuid'], 'name': r['name'], 'kind': r['kind'], 'number': r['number'], 'parent': r['parent'],
                    'things': r['things'], 'notes': r['notes'], 'archive_id': r['archive_id'], **(a or {})})
    return sorted(out, key=lambda x: ([int(n) if n.isdigit() else 10 ** 9 for n in x['address'].split(' · ')[:-1]], x['name'].lower()))


def _pid(lib, uuid):
    if not uuid:
        return None
    r = lib.db.execute('SELECT id FROM place WHERE uuid = ?', (uuid,)).fetchone()
    if not r:
        raise ValueError('no such place')
    return r[0]


def save_place(lib, uuid=None, name=None, parent=None, number=None, kind='storage', notes=None, delete=False):
    from .db import new_uuid
    if delete:
        lib.db.execute('DELETE FROM place WHERE uuid = ?', (uuid,)); lib.db.commit()
        lib.log('remove', 'place', uuid); return None
    num = int(number) if number not in (None, '') else None
    if uuid:
        lib.db.execute('UPDATE place SET name = COALESCE(?, name), parent_id = ?, number = ?, kind = ?, notes = ?, modified_at = ? WHERE uuid = ?',
                       (name, _pid(lib, parent), num, kind, notes, now(), uuid))
    else:
        uuid = new_uuid()
        lib.db.execute('INSERT INTO place (uuid, name, kind, parent_id, number, notes, created_at, modified_at) VALUES (?,?,?,?,?,?,?,?)',
                       (uuid, (name or '').strip() or 'Place', kind, _pid(lib, parent), num, notes, now(), now()))
    lib.db.commit()
    lib.log('place', 'place', uuid, name=name, number=num)
    return uuid


def resolve_address(lib, text):
    # "24-05", "24 5", "1 · 24 · 5": i numeri dall'esterno. Con due numeri e un posto di partenza scelto
    # (impostazione places_in, come positions_in dell'archivio) si parte da li'; se no dal piu' esterno.
    nums = [int(n) for n in re.findall(r'\d+', text or '')]
    if not nums:
        return None
    start = lib.db.execute("SELECT value FROM setting WHERE key = 'places_in'").fetchone()
    pid = _pid(lib, json.loads(start[0])) if start and len(nums) <= 2 else None
    for n in nums:
        r = lib.db.execute('SELECT id, uuid FROM place WHERE COALESCE(parent_id, 0) = ? AND number = ?', (pid or 0, n)).fetchone()
        if not r:
            return None
        pid = r['id']
    return lib.db.execute('SELECT uuid FROM place WHERE id = ?', (pid,)).fetchone()[0]


def put(lib, items=(), regions=(), place=..., number=..., category=...):
    # mettere in un posto (con un numero) e/o dare una categoria: a oggetti (fonti intere: le loro parti senza posto
    # proprio le seguono; o parti, per il loro uuid) o a parti per l'uuid della loro zona. Tutto scrive sugli item:
    # una parte E' un item. ... = non cambia. Ogni spostamento e' registrato.
    changed = 0
    ids = []
    for u in items:
        r = lib.db.execute('SELECT id FROM item WHERE uuid = ?', (u,)).fetchone()
        if r:
            ids.append(r[0])
    for u in regions:
        r = lib.db.execute('SELECT id FROM region WHERE uuid = ?', (u,)).fetchone()
        pid = lib.part_of(r[0]) if r else None
        if pid:
            ids.append(pid)
    with lib.db:
        for iid in ids:
            it = lib.db.execute('SELECT id, uuid, place_id, place_number, category FROM item WHERE id = ?', (iid,)).fetchone()
            new = _pid(lib, place) if place is not ... else it['place_id']
            num = (int(number) if number not in (None, '') else None) if number is not ... else it['place_number']
            if new is None or (new != it['place_id'] and number is ...):
                num = None                                   # in un altro posto il numero di prima non vale: lo da' l'archivio
            if (new, num) != (it['place_id'], it['place_number']):
                lib.db.execute('UPDATE item SET place_id = ?, place_number = ?, modified_at = ? WHERE id = ?', (new, num, now(), it['id']))
                lib.log('move', 'item', it['uuid'], **{'from': (address(lib, it['place_id'], it['place_number']) or {}).get('address'),
                                                       'to': (address(lib, new, num) or {}).get('address')})
            if category is not ... and (category or None) != it['category']:
                lib.db.execute('UPDATE item SET category = ?, modified_at = ? WHERE id = ?', (category or None, now(), it['id']))
                lib.log('categorize', 'item', it['uuid'], category=category or None)
            changed += 1
    return changed


def _origin_region(lib, region_id):
    # un pezzo di un taglio ritagliato: la parte da cui viene quel taglio (per posto e categoria)
    r = lib.db.execute("SELECT x.region_id FROM region g JOIN asset a ON a.id = g.asset_id JOIN cut x ON x.path = a.path "
                       "WHERE g.id = ? AND x.region_id IS NOT NULL AND x.region_id != g.id ORDER BY x.id DESC LIMIT 1", (region_id,)).fetchone()
    return r[0] if r else None


def effective_place(lib, region_id, depth=0):
    # (posto, categoria) che valgono per un foglio: il suo, se no quello della sua fonte, se no quello della parte d'origine
    r = lib.db.execute('SELECT p.place_id, p.category, i.place_id AS ip, i.category AS ic, o.place_id AS op, o.category AS oc '
                       'FROM region g JOIN item i ON i.id = g.item_id LEFT JOIN item p ON p.region_id = g.id LEFT JOIN item o ON o.id = p.object_id '
                       'WHERE g.id = ?', (region_id,)).fetchone()
    if not r:
        return None, None
    # il suo; se no quello dell'oggetto di cui e' un lato (lo stesso pezzo di carta sta in un posto solo); se no la fonte
    pid, cat = r['place_id'] or r['op'] or r['ip'], r['category'] or r['oc'] or r['ic']
    if (pid is None or cat is None) and depth < 5:
        o = _origin_region(lib, region_id)
        if o:
            op, oc = effective_place(lib, o, depth + 1)
            pid, cat = pid or op, cat or oc
    return pid, cat


def where_kept(lib, region_id):
    # il posto, il numero, la categoria di un foglio, con quel che eredita (dalla sua fonte, o dalla parte d'origine)
    r = lib.db.execute('SELECT p.uuid AS part, p.place_id, p.place_number, p.category FROM region g LEFT JOIN item p ON p.region_id = g.id '
                       'WHERE g.id = ?', (region_id,)).fetchone()
    if not r:
        return None
    pid, cat = effective_place(lib, region_id)
    a = address(lib, pid, r['place_number']) or {}
    return {'part': r['part'], 'place': lib.db.execute('SELECT uuid FROM place WHERE id = ?', (pid,)).fetchone()[0] if pid else None,
            'own_place': bool(r['place_id']), 'number': r['place_number'], 'category': cat, 'own_category': bool(r['category']), **a}


# ---------------------------------------------------------------- oggetti: parti che sono lo stesso pezzo di carta
# Fronte e retro di un foglio, le due pagine di una doppia, un disegno scandito in due volte: parti diverse (anche di
# scansioni diverse) che sono una cosa sola. L'unione e' un item 'object' e un legame sulle parti (item.object_id,
# ordine, lato): niente file, niente copie. Ogni vista le mostra insieme; il posto dell'oggetto vale per i suoi lati.

SIDES = ['front', 'back', 'left', 'right', 'top', 'bottom', 'inside', 'outside']


def _part_ref(lib, ref):
    # una parte indicata come uuid di zona, uuid di parte (item), uuid del taglio, o {rel, id} dello studio -> id della zona
    if isinstance(ref, dict):
        p = os.path.realpath(core.abspath(ref['rel']))
        r = lib.db.execute("SELECT g.id FROM region g JOIN asset a ON a.id = g.asset_id WHERE a.path = ? AND json_extract(g.source, '$.studio_id') = ? "
                           "AND g.removed_at IS NULL ORDER BY g.id DESC LIMIT 1", (p, ref['id'])).fetchone()
        return r[0] if r else None
    r = lib.db.execute('SELECT id FROM region WHERE uuid = ?', (ref,)).fetchone()
    if r:
        return r[0]
    r = lib.db.execute('SELECT region_id FROM item WHERE uuid = ? AND region_id IS NOT NULL', (ref,)).fetchone()
    if r:
        return r[0]
    r = lib.db.execute('SELECT x.region_id FROM cut x JOIN asset a ON a.path = x.path WHERE a.uuid = ? AND x.region_id IS NOT NULL ORDER BY x.id DESC LIMIT 1', (ref,)).fetchone()
    return r[0] if r else None


def object_of(lib, region_id):
    # l'oggetto di cui questa parte e' un lato, con tutti i suoi lati (vivi), o None
    p = lib.db.execute('SELECT object_id, side, object_position FROM item WHERE region_id = ?', (region_id,)).fetchone()
    o = object_detail(lib, p['object_id']) if p and p['object_id'] else None
    return dict(o, side=p['side'], position=p['object_position']) if o else None      # il lato che e' questa parte


def object_detail(lib, object_id):
    o = lib.db.execute("SELECT * FROM item WHERE id = ? AND kind = 'object'", (object_id,)).fetchone() if isinstance(object_id, int) else \
        lib.db.execute("SELECT * FROM item WHERE uuid = ? AND kind = 'object'", (object_id,)).fetchone()
    if not o:
        return None
    parts = []
    for p in lib.db.execute("SELECT p.uuid, p.side, p.object_position, p.trashed_at, g.uuid AS region, g.id AS rid, g.label, g.kind, g.position, g.color, "
                            "json_extract(g.source, '$.studio_rel') AS srel, json_extract(g.source, '$.studio_id') AS sid, s.uuid AS source, s.title "
                            "FROM item p JOIN region g ON g.id = p.region_id JOIN item s ON s.id = p.parent_id WHERE p.object_id = ? "
                            "ORDER BY p.object_position, p.id", (o['id'],)).fetchall():
        if p['trashed_at']:
            continue
        c = lib.db.execute("SELECT a.* FROM cut x JOIN asset a ON a.path = x.path WHERE x.region_id = ? AND " + LIVE +
                           " ORDER BY x.id DESC LIMIT 1", (p['rid'],)).fetchone()
        parts.append({'part': p['uuid'], 'region': p['region'], 'side': p['side'], 'position': p['object_position'],
                      'label': p['label'] or f'{p["kind"]} {p["position"] + 1}', 'color': p['color'], 'source': p['source'], 'title': p['title'],
                      'studio_rel': p['srel'], 'studio_id': p['sid'],
                      'cut': {'uuid': c['uuid'], 'name': c['original_name'], 'rel': rel_of(lib, c)} if c and os.path.exists(c['path']) else None})
    pl = lib.db.execute('SELECT uuid FROM place WHERE id = ?', (o['place_id'],)).fetchone() if o['place_id'] else None
    return {'uuid': o['uuid'], 'title': o['title'], 'notes': o['notes'], 'n': len(parts), 'parts': parts,
            'place': pl[0] if pl else None, 'kept': address(lib, o['place_id'], o['place_number']), 'category': o['category']}


def join_parts(lib, refs, title=None, sides=None, object_uuid=None):
    # unisce parti in un oggetto: uno gia' dato (object_uuid), o quello di una delle parti, o uno nuovo. Le parti nuove
    # vanno in coda, nell'ordine dato, col lato detto (sides: lista parallela, o dizionario per riferimento). Ritorna l'uuid
    from .db import new_uuid
    rids = []
    for ref in refs:
        rid = _part_ref(lib, ref)
        if rid is None:
            raise ValueError('one of these cuts has no part behind it (an old cut, linked by name only): open its source, find its parts and cut it first')
        rids.append(rid)
    if len(set(rids)) < 2 and not object_uuid:
        raise ValueError('an object needs at least two parts')
    pids = [lib.part_of(r) for r in rids]
    side_of = {}
    if isinstance(sides, dict):
        side_of = {rid: sides.get(ref if not isinstance(ref, dict) else ref['id']) for ref, rid in zip(refs, rids)}
    elif sides:
        side_of = {rid: s for rid, s in zip(rids, sides)}
    with lib.db:
        oid = lib.db.execute("SELECT id FROM item WHERE uuid = ? AND kind = 'object'", (object_uuid,)).fetchone() if object_uuid else None
        oid = oid[0] if oid else None
        if oid is None:
            have = [r[0] for r in lib.db.execute(f"SELECT DISTINCT object_id FROM item WHERE id IN ({','.join('?' * len(pids))}) AND object_id IS NOT NULL", pids)]
            if len(have) > 1:
                raise ValueError('these parts already belong to two different objects: separate first')
            oid = have[0] if have else None
        if oid is None:
            first = lib.db.execute('SELECT s.title, s.date, s.series_id FROM item p JOIN item s ON s.id = p.parent_id WHERE p.id = ?', (pids[0],)).fetchone()
            u, t = new_uuid(), now()
            oid = lib.db.execute('INSERT INTO item (uuid, kind, title, date, series_id, created_at, modified_at) VALUES (?,?,?,?,?,?,?)',
                                 (u, 'object', (title or '').strip() or first['title'], first['date'], first['series_id'], t, t)).lastrowid
        elif title is not None and title.strip():
            lib.db.execute('UPDATE item SET title = ?, modified_at = ? WHERE id = ?', (title.strip(), now(), oid))
        pos = lib.db.execute('SELECT COALESCE(MAX(object_position), -1) + 1 FROM item WHERE object_id = ?', (oid,)).fetchone()[0]
        for rid, pid in zip(rids, pids):
            cur = lib.db.execute('SELECT object_id, object_position FROM item WHERE id = ?', (pid,)).fetchone()
            side = (side_of.get(rid) or '').strip() or None
            if cur['object_id'] == oid:
                lib.db.execute('UPDATE item SET side = COALESCE(?, side), modified_at = ? WHERE id = ?', (side, now(), pid))
                continue
            lib.db.execute('UPDATE item SET object_id = ?, object_position = ?, side = ?, modified_at = ? WHERE id = ?', (oid, pos, side, now(), pid))
            pos += 1
        ou = lib.db.execute('SELECT uuid FROM item WHERE id = ?', (oid,)).fetchone()[0]
        lib.log('join', 'item', ou, parts=[lib.db.execute('SELECT uuid FROM item WHERE id = ?', (p,)).fetchone()[0] for p in pids])
    lib.touched(oid)
    for pid in pids:
        lib.touched(lib.db.execute('SELECT parent_id FROM item WHERE id = ?', (pid,)).fetchone()[0])
    schedule_journal()
    return ou


def separate(lib, refs=(), object_uuid=None):
    # toglie parti da un oggetto (refs), o scioglie l'oggetto intero (object_uuid). Un oggetto rimasto con meno di due
    # parti si scioglie: le parti restano come sono, con il loro posto se ne avevano uno proprio
    pids = []
    if object_uuid:
        pids = [r[0] for r in lib.db.execute("SELECT p.id FROM item p JOIN item o ON o.id = p.object_id WHERE o.uuid = ?", (object_uuid,))]
    for ref in refs:
        rid = _part_ref(lib, ref)
        pid = lib.part_of(rid) if rid else None
        if pid:
            pids.append(pid)
    if not pids:
        return 0
    objs = set()
    with lib.db:
        for pid in pids:
            r = lib.db.execute('SELECT object_id, uuid FROM item WHERE id = ?', (pid,)).fetchone()
            if r['object_id']:
                objs.add(r['object_id'])
                lib.db.execute('UPDATE item SET object_id = NULL, object_position = NULL, side = NULL, modified_at = ? WHERE id = ?', (now(), pid))
                lib.log('separate', 'item', r['uuid'])
        for oid in objs:
            left = lib.db.execute('SELECT id FROM item WHERE object_id = ?', (oid,)).fetchall()
            if len(left) < 2:
                for (lid,) in left:
                    lib.db.execute('UPDATE item SET object_id = NULL, object_position = NULL, side = NULL, modified_at = ? WHERE id = ?', (now(), lid))
                ou = lib.db.execute('SELECT uuid FROM item WHERE id = ?', (oid,)).fetchone()[0]
                lib.db.execute('DELETE FROM search WHERE item_uuid = ?', (ou,))
                lib.db.execute('DELETE FROM item WHERE id = ?', (oid,))
                lib.log('dissolve', 'item', ou)
    for pid in pids:
        lib.touched(lib.db.execute('SELECT parent_id FROM item WHERE id = ?', (pid,)).fetchone()[0])
    schedule_journal()
    return len(pids)


def objects_list(lib):
    return [object_detail(lib, r[0]) for r in lib.db.execute("SELECT id FROM item WHERE kind = 'object' AND trashed_at IS NULL ORDER BY modified_at DESC")]


def categories(lib):
    return [dict(r) for r in lib.db.execute('SELECT key, label FROM category ORDER BY position, label')]


# ---------------------------------------------------------------- cestino della libreria
# Una fonte (con i suoi tagli) o un taglio vanno nel cestino: i file si spostano in studio-data/trash/
# (mai cancellati subito), la libreria ricorda da dove venivano. Si rimettono a posto con un clic.
# Il cestino si svuota da solo dopo i giorni scelti (trash_days, di base 91: ogni tre mesi): allora si
# cancella davvero, file e righe.

LIVE = "a.path NOT LIKE '%/studio-data/trash/%' AND a.path NOT LIKE '%/studio-data/replaced/%'"   # i file al loro posto


def _in_history(path):
    return '/studio-data/trash/' in path or '/studio-data/replaced/' in path


def _to_trash(lib, path, stamp):
    dst = core.sc.unique(os.path.join(core.DATA, 'trash', stamp, core.relpath(path) if path.startswith(core.ROOT + os.sep) else os.path.basename(path)))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    os.rename(path, dst)
    lib.db.execute('UPDATE asset SET path = ? WHERE path = ?', (dst, path))
    lib.db.execute('UPDATE cut SET path = ? WHERE path = ?', (dst, path))
    return dst


def _editors_reload(lib, asset_ids):
    # lo studio rilegge lo stato di quei file (parti incluse o no)
    from . import store
    for aid in asset_ids:
        lib.db.execute('UPDATE editstate SET version = version + 1 WHERE asset_id = ?', (aid,))
    store._cache.clear()


def trash(lib, items=(), cuts=()):
    from .db import new_uuid
    stamp = time.strftime('%Y%m%d-%H%M%S')
    n = 0
    with files_lock:
        for u in items:
            it = lib.db.execute('SELECT id, title FROM item WHERE uuid = ? AND trashed_at IS NULL', (u,)).fetchone()
            if not it:
                continue
            files = []
            ids = [it['id']] + [r[0] for r in lib.db.execute('SELECT id FROM item WHERE parent_id = ?', (it['id'],))]
            for a in lib.db.execute(f"SELECT DISTINCT a.* FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id IN ({','.join('?' * len(ids))})", ids).fetchall():
                p = lib.asset_path(a)
                if a['storage'] == 'referenced' and os.path.exists(p) and '/studio-data/' not in p:
                    files.append({'asset': a['uuid'], 'from': p, 'to': _to_trash(lib, p, stamp)})
            lib.db.execute(f"UPDATE item SET trashed_at = ? WHERE id IN ({','.join('?' * len(ids))})", [now()] + ids)
            lib.db.execute('INSERT INTO trash (uuid, what, ref, title, files, trashed_at) VALUES (?,?,?,?,?,?)', (new_uuid(), 'item', u, it['title'], json.dumps(files), now()))
            lib.log('trash', 'item', u, files=len(files)); n += 1
        for u in cuts:
            a = lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (u,)).fetchone()
            if not a or not os.path.exists(lib.asset_path(a)) or _in_history(lib.asset_path(a)):
                continue                                  # gia' nel cestino (o nella storia): niente
            p = lib.asset_path(a)
            # le parti di cui era il taglio non si ritagliano piu' (escluse dal taglio), finche' non torna
            regs = [r[0] for r in lib.db.execute('SELECT DISTINCT region_id FROM cut WHERE path = ? AND region_id IS NOT NULL', (p,))]
            regs = [r for r in regs if lib.db.execute('SELECT export_on FROM region WHERE id = ?', (r,)).fetchone()[0]]
            for r in regs:
                lib.db.execute('UPDATE region SET export_on = 0 WHERE id = ?', (r,))
            _editors_reload(lib, [x[0] for x in lib.db.execute(f"SELECT DISTINCT asset_id FROM region WHERE id IN ({','.join(map(str, regs)) or '-1'})")])
            dst = _to_trash(lib, p, stamp)
            files = [{'asset': u, 'from': p, 'to': dst}]
            # una parte ha un taglio solo: se ne aveva altri al loro posto (doppioni di prima), vanno con lui
            for o in lib.db.execute(f"SELECT DISTINCT x.path, a.uuid FROM cut x JOIN asset a ON a.path = x.path WHERE x.region_id IN ({','.join(map(str, regs)) or '-1'})").fetchall():
                if o['path'] != p and os.path.exists(o['path']) and not _in_history(o['path']):
                    files.append({'asset': o['uuid'], 'from': o['path'], 'to': _to_trash(lib, o['path'], stamp)})
            it = lib.db.execute("SELECT i.id, i.uuid FROM item i JOIN item_asset ia ON ia.item_id = i.id WHERE ia.asset_id = ? AND i.kind = 'cut'", (a['id'],)).fetchone()
            if it:                                        # un taglio portato da fuori: e' un oggetto suo
                lib.db.execute('UPDATE item SET trashed_at = ? WHERE id = ?', (now(), it['id']))
            lib.db.execute('INSERT INTO trash (uuid, what, ref, title, files, regions_off, trashed_at) VALUES (?,?,?,?,?,?,?)',
                           (new_uuid(), 'cut', u, a['original_name'], json.dumps(files), json.dumps(regs), now()))
            lib.log('trash', 'asset', u); n += 1
        lib.db.commit()
    schedule_journal()
    return n


def stray_items(lib):
    # voci fra le fonti che sono solo un taglio: ogni loro file e' nella storia o e' gia' il taglio di un'altra fonte
    # (nate al primo avvio, quando i tagli di prima furono registrati anche come fonti)
    out = []
    for it in lib.db.execute("SELECT id, uuid, title FROM item WHERE kind = 'file' AND trashed_at IS NULL").fetchall():
        if lib.db.execute('SELECT 1 FROM item WHERE parent_id = ? AND trashed_at IS NULL', (it['id'],)).fetchone():
            continue
        assets = lib.db.execute('SELECT a.id, a.path FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = ?', (it['id'],)).fetchall()
        if assets and all(_in_history(a['path']) or lib.db.execute(
                "SELECT 1 FROM item_asset ia JOIN item i ON i.id = ia.item_id WHERE ia.asset_id = ? AND ia.role = 'cutout' AND i.id != ? AND i.trashed_at IS NULL",
                (a['id'], it['id'])).fetchone() for a in assets):
            out.append(dict(it))
    return out


def retire_strays(lib, uuids=None):
    # nel cestino solo la voce, i file restano dove sono (sono tagli di altre fonti, o storia); si puo' rimettere
    from .db import new_uuid
    n = 0
    with files_lock:
        for it in stray_items(lib):
            if uuids is not None and it['uuid'] not in uuids:
                continue
            lib.db.execute('UPDATE item SET trashed_at = ? WHERE id = ?', (now(), it['id']))
            lib.db.execute('INSERT INTO trash (uuid, what, ref, title, files, trashed_at) VALUES (?,?,?,?,?,?)',
                           (new_uuid(), 'item', it['uuid'], it['title'], '[]', now()))
            lib.log('trash', 'item', it['uuid'], why='only a cut, listed as a source')
            n += 1
        lib.db.commit()
    return n


def trash_list(lib):
    days = int(core.settings().get('trash_days') or 91)
    out = []
    for t in lib.db.execute('SELECT * FROM trash ORDER BY trashed_at DESC'):
        files = json.loads(t['files'])
        f0 = files[0]['to'] if files else None
        out.append({'uuid': t['uuid'], 'what': t['what'], 'title': t['title'], 'at': t['trashed_at'], 'files': len(files),
                    'rel': core.relpath(f0) if f0 and f0.startswith(core.ROOT + os.sep) and os.path.exists(f0) else None,
                    'empties': time.strftime('%Y-%m-%d', time.localtime(time.mktime(time.strptime(t['trashed_at'][:19], '%Y-%m-%dT%H:%M:%S')) + days * 86400))})
    return out


def restore(lib, uuid):
    t = lib.db.execute('SELECT * FROM trash WHERE uuid = ?', (uuid,)).fetchone()
    if not t:
        return False
    with files_lock:
        for f in json.loads(t['files']):
            if not os.path.exists(f['to']):
                continue
            back = core.sc.unique(f['from'])                 # mai sopra un file che intanto e' arrivato li'
            os.makedirs(os.path.dirname(back), exist_ok=True)
            os.rename(f['to'], back)
            lib.db.execute('UPDATE asset SET path = ? WHERE path = ?', (back, f['to']))
            lib.db.execute('UPDATE cut SET path = ? WHERE path = ?', (back, f['to']))
        if t['what'] == 'item':
            iid = lib.db.execute('SELECT id FROM item WHERE uuid = ?', (t['ref'],)).fetchone()[0]
            lib.db.execute('UPDATE item SET trashed_at = NULL WHERE id = ? OR (parent_id = ? AND (region_id IS NULL OR region_id IN (SELECT id FROM region WHERE removed_at IS NULL)))', (iid, iid))
        else:
            regs = json.loads(t['regions_off'] or '[]')
            for r in regs:
                lib.db.execute('UPDATE region SET export_on = 1 WHERE id = ?', (r,))
            _editors_reload(lib, [x[0] for x in lib.db.execute(f"SELECT DISTINCT asset_id FROM region WHERE id IN ({','.join(map(str, regs)) or '-1'})")])
            lib.db.execute("UPDATE item SET trashed_at = NULL WHERE kind = 'cut' AND id IN (SELECT item_id FROM item_asset WHERE asset_id = (SELECT id FROM asset WHERE uuid = ?))", (t['ref'],))
        lib.db.execute('DELETE FROM trash WHERE id = ?', (t['id'],))
        lib.db.commit()
    lib.log('restore', t['what'], t['ref'])
    schedule_journal()
    return True


def empty_trash(lib, older_than_days=None, only=None):
    # cancella davvero: i file nel cestino e le righe di cio' che era loro. older_than_days=None: tutto
    gone = 0
    with files_lock:
        for t in lib.db.execute('SELECT * FROM trash ORDER BY id').fetchall():
            if only and t['uuid'] not in only:
                continue
            if older_than_days is not None and time.time() - time.mktime(time.strptime(t['trashed_at'][:19], '%Y-%m-%dT%H:%M:%S')) < older_than_days * 86400:
                continue
            files = json.loads(t['files'])
            for f in files:
                if os.path.exists(f['to']) and '/studio-data/trash/' in f['to']:
                    os.remove(f['to'])
                lib.db.execute('DELETE FROM cut WHERE path = ?', (f['to'],))
            assets = [r[0] for r in lib.db.execute(f"SELECT id FROM asset WHERE uuid IN ({','.join('?' * len(files)) or 'NULL'})", [f['asset'] for f in files])]
            if t['what'] == 'item':
                it = lib.db.execute('SELECT id, uuid FROM item WHERE uuid = ?', (t['ref'],)).fetchone()
                if it:
                    lib.db.execute('DELETE FROM search WHERE item_uuid IN (SELECT uuid FROM item WHERE id = ? OR parent_id = ?)', (it['id'], it['id']))
                    lib.db.execute('DELETE FROM item WHERE parent_id = ?', (it['id'],))
                    lib.db.execute('DELETE FROM item WHERE id = ?', (it['id'],))
            else:
                lib.db.execute("DELETE FROM item WHERE kind = 'cut' AND trashed_at IS NOT NULL AND id IN (SELECT item_id FROM item_asset WHERE asset_id IN (%s))" % (','.join(map(str, assets)) or '-1'))
            for aid in assets:
                lib.db.execute("DELETE FROM item_asset WHERE asset_id = ? AND role = 'cutout'", (aid,))      # un taglio: non e' piu' di nessuno
                if not lib.db.execute('SELECT 1 FROM item_asset WHERE asset_id = ? UNION SELECT 1 FROM region WHERE asset_id = ?', (aid, aid)).fetchone():
                    lib.db.execute('DELETE FROM reading WHERE asset_id = ? AND region_id IS NULL', (aid,))
                    lib.db.execute('DELETE FROM asset WHERE id = ?', (aid,))
            lib.db.execute('DELETE FROM trash WHERE id = ?', (t['id'],))
            lib.log('emptied', t['what'], t['ref'], title=t['title'], files=len(files))
            gone += 1
        lib.db.commit()
        d = os.path.join(core.DATA, 'trash')
        for base, dirs, fs in os.walk(d, topdown=False):         # cartelle rimaste vuote
            if base != d and not os.listdir(base):
                os.rmdir(base)
    return gone


# ---------------------------------------------------------------- tagli fuori, in cartelle (come l'esportazione di Eagle)
# Una copia dei tagli in una cartella scelta, ordinata come si vuole: per posto (Cassettiera / Box 24 /
# Folder 5), per serie, o tutti insieme. I file sono gli stessi byte; mai sopra un altro (identico: resta).

def pages_for_cuts(lib, uuids):
    # le pagine di un file a piu' pagine fatto di tagli scelti uno per uno, nell'ordine dato
    out = []
    for u in uuids:
        a = lib.db.execute("SELECT a.*, i.title FROM asset a JOIN item_asset ia ON ia.asset_id = a.id JOIN item i ON i.id = ia.item_id WHERE a.uuid = ? AND ia.role = 'cutout'", (u,)).fetchone()
        rel = rel_of(lib, a) if a else None
        if rel and os.path.exists(core.abspath(rel)):
            out.append((rel, a['title'], a['original_name']))
    return out


def pages_for(lib, uuids, use='sources'):
    # le pagine di un file a piu' pagine: per ogni fonte scelta, nell'ordine dato, i suoi file (la scansione)
    # o i suoi tagli (uno per parte, nell'ordine dei nomi). Ritorna [(rel, titolo, nome del file)]
    out = []
    for u in uuids:
        it = lib.db.execute('SELECT id, title FROM item WHERE uuid = ?', (u,)).fetchone()
        if not it:
            continue
        if use == 'cuts':
            rows = lib.db.execute(f"SELECT a.* FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = ? AND ia.role = 'cutout' AND {LIVE} ORDER BY a.original_name", (it['id'],)).fetchall()
        else:
            rows = lib.db.execute("SELECT a.* FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = ? AND ia.role NOT IN ('cutout', 'edit') ORDER BY ia.position, a.id", (it['id'],)).fetchall()
        for a in rows:
            rel = rel_of(lib, a)
            if rel and os.path.exists(core.abspath(rel)):
                out.append((rel, it['title'], a['original_name']))
    return out


def _safe_dir(name):
    return re.sub(r'[/:\\]+', '-', (name or '').strip()) or 'untitled'


# Cosa viaggia con i tagli: per ogni destinazione (Eagle, archivio, cartella) i campi scelti. Il taglio della
# libreria non cambia: la copia porta quei campi nei suoi metadati (mai nei pixel) e, se si vuole, un .json accanto.
TRAVEL_FIELDS = [
    ('text', 'Transcription (description)'),
    ('title', 'Title and part label'),
    ('date', 'Date'),
    ('series', 'Series (as a keyword)'),
    ('place', 'Where it is kept (private: box, folder, number)'),
    ('size', 'Size: dpi, pixels, centimetres'),
    ('ids', 'Scan Studio IDs and the source scan (to find it again)'),
    ('scan', 'The scan’s own metadata (scanner, date, colour profile)'),
    ('sidecar', 'A .json beside each file with all of the above'),
]
TRAVEL_PRESETS = {
    'eagle': ['text', 'title', 'date', 'series', 'size', 'ids', 'scan'],
    'archive': ['text', 'title', 'date', 'series', 'place', 'size', 'ids', 'scan', 'sidecar'],
    'folder': ['text', 'title', 'date', 'size', 'ids', 'scan'],
}


def travel_choice(dest_kind):
    mine = (core.settings().get('travel') or {}).get(dest_kind)
    return list(mine) if mine is not None else list(TRAVEL_PRESETS.get(dest_kind, TRAVEL_PRESETS['folder']))


def cut_facts(lib, c):
    # tutto quel che la libreria sa di un taglio, dalla sua parte e dalla sua fonte
    f = {'uuid': c['uuid'], 'file': c['name'], 'width': c['width'], 'height': c['height'], 'dpi': c['dpi'], 'sha256': c['sha256']}
    r = lib.db.execute('SELECT r.uuid, r.label, r.kind, r.position, i.uuid AS item, i.title, i.date, s.name AS series, a.original_name AS source '
                       'FROM cut x JOIN region r ON r.id = x.region_id JOIN item i ON i.id = r.item_id LEFT JOIN series s ON s.id = i.series_id '
                       'LEFT JOIN asset a ON a.id = r.asset_id WHERE x.path = (SELECT path FROM asset WHERE uuid = ?) ORDER BY x.id DESC LIMIT 1',
                       (c['uuid'],)).fetchone()
    own = lib.db.execute('SELECT i.title, i.date, s.name AS series FROM item i LEFT JOIN series s ON s.id = i.series_id WHERE i.uuid = ?', (c['item'],)).fetchone()
    f['title'] = (r['title'] if r else None) or (own['title'] if own else None) or os.path.splitext(c['name'])[0]
    f['label'] = (r['label'] or '') if r else ''
    f['date'] = (r['date'] if r else None) or (own['date'] if own else None) or ''
    f['series'] = (r['series'] if r else None) or (own['series'] if own else None) or ''
    f['source'] = r['source'] if r else ''
    f['source_item'] = r['item'] if r else c['item']
    f['region'] = r['uuid'] if r else None
    k = c.get('kept') or {}
    f['place'] = k.get('path') or ''
    f['number'] = k.get('number')
    f['text'] = '\n\n'.join(t['plain'] for t in reversed(c.get('texts') or []) if (t.get('plain') or '').strip())
    if c['dpi']:
        f['cm'] = [round(c['width'] / c['dpi'] * 2.54, 1), round(c['height'] / c['dpi'] * 2.54, 1)]
    return f


def _travel_tags(f, fields):
    # gli argomenti di exiftool per la copia: si aggiunge quel che e' scelto, si toglie quel che non lo e'
    a = []
    if 'scan' not in fields:
        a += ['-all=', '-tagsFromFile', '@', '-icc_profile', '-XMP-tiff:all', '-XMP-exif:PixelXDimension', '-XMP-exif:PixelYDimension',
              '-XMP-dc:Description', '-IPTC:Caption-Abstract', '-IFD0:ImageDescription', '-XMP-dc:Identifier', '-XMP-dc:Relation', '-XMP-dc:Source']
    if 'text' not in fields:
        a += ['-XMP-dc:Description=', '-IPTC:Caption-Abstract=', '-IFD0:ImageDescription=']
    if 'ids' not in fields:
        a += ['-XMP-dc:Identifier=', '-XMP-dc:Relation=', '-XMP-dc:Source=']
    if 'size' not in fields:
        a += ['-XMP-tiff:XResolution=', '-XMP-tiff:YResolution=', '-XMP-tiff:ResolutionUnit=']
    if 'title' in fields:
        t = f['title'] + (f' · {f["label"]}' if f['label'] else '')
        a += [f'-XMP-dc:Title={t}', f'-IPTC:ObjectName={t[:64]}']
    if 'date' in fields and f['date']:
        a += [f'-XMP-photoshop:DateCreated={f["date"]}']
    kw = []
    if 'series' in fields and f['series']:
        kw.append(f'series: {f["series"]}')
    if 'place' in fields and f['place']:
        kw.append(f'place: {f["place"]}' + (f' #{f["number"]}' if f['number'] else ''))
    for k in kw:
        a += [f'-XMP-dc:Subject+={k}', f'-IPTC:Keywords+={k}']
    if 'ids' in fields and f['source']:
        a += [f'-XMP-dc:Source={f["source"]}']
    return a


def _sidecar(f, fields):
    keep = {'uuid', 'file', 'sha256'}
    keep |= {'text'} if 'text' in fields else set()
    keep |= {'title', 'label'} if 'title' in fields else set()
    keep |= {'date'} if 'date' in fields else set()
    keep |= {'series'} if 'series' in fields else set()
    keep |= {'place', 'number'} if 'place' in fields else set()
    keep |= {'width', 'height', 'dpi', 'cm'} if 'size' in fields else set()
    keep |= {'source', 'source_item', 'region'} if 'ids' in fields else set()
    d = {k: v for k, v in f.items() if k in keep and v not in (None, '', [])}
    d['source_system'] = 'scanstudio'             # come lo legge l'importatore dell'archivio: source / source_id
    d['source_id'] = f['uuid']
    return d


def export_cuts(lib, dest, structure='place', series=None, place=None, cuts=None, fields=None, kind='folder'):
    import filecmp
    dest = os.path.abspath(os.path.expanduser(dest))
    fields = travel_choice(kind) if fields is None else list(fields)
    rows = cutout_list(lib, limit=100000, series=series, place=place)
    if cuts:
        rows = [c for c in rows if c['uuid'] in set(cuts)]
    done = {'copied': 0, 'same': 0, 'dir': dest}
    tool = core.tool('exiftool')
    for c in rows:
        a = lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (c['uuid'],)).fetchone()
        src = lib.asset_path(a)
        if not os.path.exists(src) or '/studio-data/' in src:
            continue
        if structure == 'place':
            k = c.get('kept') or {}
            sub = [_safe_dir(x) for x in k['path'].split(' › ')] if k.get('path') else ['Not placed']
            name = (f'{k["number"]:02d} ' if k.get('number') else '') + os.path.basename(src)
        elif structure == 'series':
            sr = lib.db.execute('SELECT s.name FROM item i JOIN series s ON s.id = i.series_id WHERE i.uuid = ?', (c['item'],)).fetchone()
            sub, name = [_safe_dir(sr[0]) if sr else 'No series'], os.path.basename(src)
        else:
            sub, name = [], os.path.basename(src)
        d = os.path.join(dest, *sub)
        os.makedirs(d, exist_ok=True)
        out = os.path.join(d, name)
        f = cut_facts(lib, c)
        tmp = os.path.join(d, f'.travel-{os.getpid()}-{c["uuid"]}{os.path.splitext(src)[1]}')   # nascosto finche' non e' pronto
        shutil.copy2(src, tmp)
        tags = _travel_tags(f, fields)
        txt = None
        if 'text' in fields and f['text']:                # il testo dalla libreria (la fonte), non da quel che il file aveva
            txt = tmp + '.txt'
            with open(txt, 'w', encoding='utf-8') as fh:
                fh.write(f['text'])
            tags += [f'-XMP-dc:Description<={txt}', f'-IPTC:Caption-Abstract<={txt}', f'-IFD0:ImageDescription<={txt}']
        if tool and tags:
            r = subprocess.run([tool, '-q', '-q', '-m', '-overwrite_original', *tags, tmp], capture_output=True, text=True, timeout=120)
            if txt:
                os.remove(txt)
            if r.returncode != 0:
                os.remove(tmp)
                raise ValueError(f'metadata for {name}: {r.stderr.strip()[-200:]}')
        if os.path.exists(out) and filecmp.cmp(tmp, out, shallow=False):
            os.remove(tmp)
            done['same'] += 1
        else:
            out = core.sc.unique(out)
            os.replace(tmp, out)
            done['copied'] += 1
        if 'sidecar' in fields:
            side = os.path.splitext(out)[0] + '.json'
            body = json.dumps(_sidecar(f, fields), ensure_ascii=False, indent=1)
            if not (os.path.exists(side) and open(side, encoding='utf-8').read() == body):
                with open(side + '.part', 'w', encoding='utf-8') as fh:
                    fh.write(body)
                os.replace(side + '.part', side)
    lib.log('export', 'library', lib.meta('uuid'), dir=dest, structure=structure, copied=done['copied'], fields=fields, kind=kind)
    return done


# ---------------------------------------------------------------- Modifica in…

EDITORS = ['Affinity', 'Affinity Photo 2', 'Affinity Photo', 'Adobe Photoshop 2026', 'Adobe Photoshop 2025', 'Pixelmator Pro',
           'Photomator', 'Acorn', 'GIMP', 'Krita', 'Preview']


def editors():
    out = []
    for name in EDITORS:
        for d in ('/Applications', os.path.expanduser('~/Applications'), '/System/Applications'):
            if os.path.exists(os.path.join(d, name + '.app')):
                out.append(name); break
    extra = core.settings().get('edit_app')
    if extra and extra not in out:
        out.insert(0, extra)
    return out


_watch = {}            # copia di lavoro -> {asset, item, app, mtime}
_watch_started = False


def edit_in(lib, asset_uuid, app):
    a = lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (asset_uuid,)).fetchone()
    if not a:
        raise ValueError('no such file in the library')
    item = lib.db.execute('SELECT i.* FROM item i JOIN item_asset ia ON ia.item_id = i.id WHERE ia.asset_id = ? LIMIT 1', (a['id'],)).fetchone()
    src = lib.asset_path(a)
    d = os.path.join(lib.path, 'edits', item['uuid'] if item else 'loose')
    os.makedirs(d, exist_ok=True)
    stem, ext = os.path.splitext(a['original_name'])
    work = os.path.join(d, f'{stem} edit {time.strftime("%Y%m%d-%H%M%S")}{ext.lower()}')
    shutil.copy2(src, work)                              # una copia: l'originale resta com'e'
    _watch[work] = {'asset': a['id'], 'item': item['id'] if item else None, 'app': app, 'mtime': os.path.getmtime(work),
                    'sha': a['sha256']}
    _save_watch(lib)
    start_watch(lib)
    subprocess.run(['open', '-a', app, work], check=True)
    lib.log('edit_open', 'asset', a['uuid'], app=app, work=work)
    return work


def _save_watch(lib):
    with lib.db:
        lib.db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('edit_watches', ?)", (json.dumps(_watch),))


def start_watch(lib):
    # ogni 2 s: una copia di lavoro salvata (e ferma da 2 s) entra nella libreria come nuova versione
    global _watch_started
    if _watch_started:
        return
    _watch_started = True
    row = lib.db.execute("SELECT value FROM setting WHERE key = 'edit_watches'").fetchone()
    if row:
        _watch.update({k: v for k, v in json.loads(row[0]).items() if os.path.exists(k)})

    def loop():
        while True:
            time.sleep(2)
            for work, w in list(_watch.items()):
                try:
                    m = os.path.getmtime(work)
                except OSError:
                    _watch.pop(work, None); continue
                if m != w['mtime'] and time.time() - m > 2:
                    w['mtime'] = m
                    try:
                        take_edit(library(), work, w)
                    except Exception as e:
                        print('edit import failed:', e)
                    _save_watch(library())
    threading.Thread(target=loop, daemon=True).start()


def take_edit(lib, work, w):
    from .db import sha256
    if sha256(work) == w.get('sha'):
        return None                                      # salvato senza cambiare niente
    aid, new = lib.add_asset(work, managed=True, derived_from=w['asset'], made_with=w['app'])
    w['sha'] = sha256(work)
    if w.get('item'):
        lib.link_asset(w['item'], aid, role='edit')
    return aid


# ---------------------------------------------------------------- per l'interfaccia

def reader_of():
    eng = core.reader()
    return (eng.split(':', 1)[0], eng.split(':', 1)[1]) if ':' in eng else (eng, eng)


def place_subtree(lib, uuid):
    # un posto e tutti quelli dentro (id interi: si possono mettere in una query)
    return [r[0] for r in lib.db.execute('WITH RECURSIVE sub(id) AS (SELECT id FROM place WHERE uuid = ? UNION SELECT p.id FROM place p JOIN sub ON p.parent_id = sub.id) '
                                          'SELECT id FROM sub', (uuid,))] or [-1]


def regions_in(lib, ids):
    # i fogli vivi il cui posto (con l'eredita') e' fra questi
    ids = set(ids)
    return [rid for (rid,) in lib.db.execute("SELECT id FROM region WHERE removed_at IS NULL AND parent_id IS NULL AND kind = 'sheet'")
            if effective_place(lib, rid)[0] in ids]


def _in_place_sql(lib, ids, item_col='i.id'):
    # le fonti con almeno un foglio (o loro stesse) in quei posti; i pezzi contano anche per l'oggetto da cui vengono
    rs = ','.join(str(x) for x in regions_in(lib, ids)) or '-1'
    s = ','.join(str(int(x)) for x in ids)
    return (f" AND ({item_col} IN (SELECT item_id FROM region WHERE id IN ({rs})) OR {item_col} IN (SELECT parent_id FROM item WHERE id IN (SELECT item_id FROM region WHERE id IN ({rs}))) "
            f"OR {item_col} IN (SELECT id FROM item WHERE place_id IN ({s})))")


# una fonte ancora da tagliare: nessun taglio al suo posto (quelli nel cestino o nella storia non contano)
_UNCUT = f"NOT EXISTS (SELECT 1 FROM item_asset ia JOIN asset a ON a.id = ia.asset_id WHERE ia.item_id = i.id AND ia.role = 'cutout' AND {LIVE})"


def to_cut(lib):
    # la coda di lavoro: le fonti senza tagli, dalla prima arrivata, con il file da aprire nell'editor
    out = []
    for it in lib.db.execute("SELECT i.id, i.uuid, i.title FROM item i WHERE trashed_at IS NULL AND parent_id IS NULL AND kind NOT IN ('cut', 'object', 'part') AND "
                             + _UNCUT + " ORDER BY created_at, id").fetchall():
        a = lib.db.execute(f"SELECT a.* FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = ? AND ia.role NOT IN ('cutout', 'edit') AND {LIVE} "
                           "ORDER BY ia.position LIMIT 1", (it['id'],)).fetchone()
        rel = rel_of(lib, a) if a and os.path.exists(lib.asset_path(a)) else None
        if rel:
            out.append({'uuid': it['uuid'], 'title': it['title'], 'rel': rel})
    return out


def item_list(lib, q=None, limit=500, offset=0, series=None, place=None, uncut=False):
    if q:
        uu = [r['uuid'] for r in lib.search(q, limit=limit)]
        if not uu:
            return []
        rows = lib.db.execute(f"SELECT * FROM item WHERE uuid IN ({','.join('?' * len(uu))}) AND kind NOT IN ('part', 'object')", uu).fetchall()
        rank = {u: i for i, u in enumerate(uu)}
        rows.sort(key=lambda r: rank[r['uuid']])
    else:
        rows = lib.db.execute("SELECT * FROM item i WHERE trashed_at IS NULL AND parent_id IS NULL AND kind NOT IN ('cut', 'object')"
                              + (' AND series_id IS NULL' if series == 'none' else ' AND series_id = (SELECT id FROM series WHERE uuid = ?)' if series else '')
                              + (_in_place_sql(lib, place_subtree(lib, place)) if place else '')
                              + (f' AND {_UNCUT}' if uncut else '')
                              + ' ORDER BY date DESC, id DESC LIMIT ? OFFSET ?',
                              ((series,) if series and series != 'none' else ()) + (limit, offset)).fetchall()
    if not rows:
        return []
    ids = [it['id'] for it in rows]
    ph = ','.join('?' * len(ids))
    # i conteggi e la miniatura di ogni oggetto in una query sola (prima: sei per riga)
    facts = {r['id']: r for r in lib.db.execute(f'''
        SELECT i.id, s.name AS series_name,
          (SELECT a.id FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = i.id ORDER BY ia.role = 'edit', ia.position LIMIT 1) AS thumb_id,
          (SELECT COUNT(*) FROM item_asset WHERE item_id = i.id) AS files,
          (SELECT COUNT(*) FROM region WHERE item_id = i.id) AS regions,
          (SELECT COUNT(*) FROM reading r JOIN region g ON g.id = r.region_id WHERE g.item_id = i.id) AS texts,
          (SELECT COUNT(*) FROM item_asset ia JOIN asset a ON a.id = ia.asset_id WHERE ia.item_id = i.id AND ia.role = 'cutout' AND {LIVE}) AS cuts
        FROM item i LEFT JOIN series s ON s.id = i.series_id WHERE i.id IN ({ph})''', ids)}
    thumbs = {a['id']: a for a in lib.db.execute(f"SELECT * FROM asset WHERE id IN ({ph})", [facts[i]['thumb_id'] for i in ids if facts[i]['thumb_id']] or [-1])}
    cut_thumbs = {}
    for r in lib.db.execute(f"SELECT ia.item_id, a.* FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id IN ({ph}) AND ia.role = 'cutout' AND {LIVE} "
                            "ORDER BY ia.item_id, a.original_name", ids):
        if len(cut_thumbs.setdefault(r['item_id'], [])) < 4:
            cut_thumbs[r['item_id']].append(r)
    out = []
    for it in rows:
        f = facts[it['id']]
        a = thumbs.get(f['thumb_id'])
        out.append({'uuid': it['uuid'], 'title': it['title'], 'kind': it['kind'], 'date': it['date'], 'batch': f['series_name'],
                    'files': f['files'], 'regions': f['regions'], 'texts': f['texts'], 'thumb': rel_of(lib, a) if a else None,
                    'thumb_v': a['sha256'][:12] if a else None,
                    'cut_thumbs': [c for c in (rel_of(lib, x) for x in cut_thumbs.get(it['id'], [])) if c],
                    'cut_thumbs_v': [x['sha256'][:12] for x in cut_thumbs.get(it['id'], []) if rel_of(lib, x)],
                    'cuts': f['cuts'], 'dpi': a['dpi'] if a else None, 'width': a['width'] if a else None, 'height': a['height'] if a else None,
                    'added': it['created_at'], 'category': it['category']})
    return [x for x in out if not x['cuts']] if uncut else out


def item_detail(lib, uuid):
    it = lib.db.execute('SELECT * FROM item WHERE uuid = ?', (uuid,)).fetchone()
    if not it:
        return None
    assets = [dict(r) | {'rel': rel_of(lib, r), 'capture': capture_of(lib, r['id'])} for r in lib.db.execute(
        'SELECT a.*, ia.role FROM asset a JOIN item_asset ia ON ia.asset_id = a.id WHERE ia.item_id = ? ORDER BY ia.position', (it['id'],))]
    regions = [dict(r) for r in lib.db.execute("SELECT * FROM region WHERE item_id = ? AND removed_at IS NULL AND parent_id IS NULL AND kind = 'sheet' "
                                                "AND asset_id IN (SELECT asset_id FROM item_asset WHERE item_id = ? AND role != 'cutout') ORDER BY position", (it['id'], it['id']))]
    for g in regions:
        t = lib.db.execute('SELECT plain, engine, model, corrected_version FROM current_text WHERE region_id = ? ORDER BY created_at DESC, reading_id DESC LIMIT 1', (g['id'],)).fetchone()
        g['text'] = dict(t) if t else None
        g['geometry'] = json.loads(g['geometry'])
        e = lib.db.execute('SELECT path, created_at FROM cut WHERE region_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', (g['id'],)).fetchone()
        g['kept'] = where_kept(lib, g['id'])
        p = lib.db.execute('SELECT uuid, title, date, notes FROM item WHERE region_id = ?', (g['id'],)).fetchone()
        g['part'] = dict(p) if p else None                 # la parte come oggetto: il suo uuid e' quello dell'archivio
        g['object'] = object_of(lib, g['id'])
        g['cutout'] = None
        if e and os.path.exists(e['path']):
            p = os.path.realpath(e['path'])
            g['cutout'] = {'rel': core.relpath(p) if p.startswith(core.ROOT + os.sep) else None,
                           'name': os.path.basename(p), 'at': e['created_at']}
    events = [dict(r) for r in lib.db.execute(
        "SELECT at, type, outcome, detail FROM event WHERE entity_uuid IN (SELECT uuid FROM asset WHERE id IN (SELECT asset_id FROM item_asset WHERE item_id = ?)) OR entity_uuid = ? ORDER BY at DESC LIMIT 30",
        (it['id'], it['uuid']))]
    parts = [dict(r) for r in lib.db.execute("SELECT uuid, title, kind FROM item WHERE parent_id = ? AND kind != 'part' AND trashed_at IS NULL ORDER BY id", (it['id'],))]
    sr = lib.db.execute('SELECT uuid, name FROM series WHERE id = ?', (it['series_id'],)).fetchone() if it['series_id'] else None
    pl = lib.db.execute('SELECT uuid FROM place WHERE id = ?', (it['place_id'],)).fetchone() if it['place_id'] else None
    return {'item': dict(it, batch=sr['name'] if sr else None, series_uuid=sr['uuid'] if sr else None, place=pl[0] if pl else None,
                         kept=address(lib, it['place_id'])), 'assets': assets, 'regions': regions,
            'events': events, 'parts': parts}


def info(lib):
    q = lambda s: lib.db.execute(s).fetchone()[0]
    return {'path': lib.path, 'name': lib.meta('name'), 'uuid': lib.meta('uuid'),
            'items': q("SELECT COUNT(*) FROM item WHERE trashed_at IS NULL AND kind NOT IN ('part', 'object')"), 'objects': q("SELECT COUNT(*) FROM item WHERE trashed_at IS NULL AND kind = 'object'"), 'parts': q("SELECT COUNT(*) FROM item WHERE trashed_at IS NULL AND kind = 'part'"),
            'files': q('SELECT COUNT(*) FROM asset'),
            'texts': q('SELECT COUNT(*) FROM reading'), 'cutouts': q("SELECT COUNT(*) FROM item_asset ia JOIN asset a ON a.id = ia.asset_id WHERE ia.role = 'cutout' AND " + LIVE),
            'edits': q("SELECT COUNT(*) FROM item_asset WHERE role = 'edit'"), 'packed': core.sc.PACKED}


# ---------------------------------------------------------------- sincronia con lo studio (dal vivo)
# Ogni salvataggio dello studio (Detect, ritocchi, testo, export) aggiorna l'oggetto nella libreria.

def item_for(lib, rel):
    # l'oggetto di una scansione degli originali (lo crea se non c'e')
    path = core.abspath(rel)
    aid, _ = lib.add_asset(path, managed=False)
    row = lib.db.execute("SELECT item_id FROM item_asset WHERE asset_id = ? ORDER BY position LIMIT 1", (aid,)).fetchone()
    if row:
        return row[0], aid
    stem = os.path.splitext(os.path.basename(path))[0]
    date = time.strftime('%Y-%m-%d', time.localtime(os.path.getmtime(path)))
    return lib.new_item(stem, kind='scan', batch=series_of(rel), date=date, assets=[aid]), aid


def sync_rel(rel):
    # (prima: copiava lo stato JSON nella libreria. Ora lo stato E' la libreria: non c'e' niente da copiare)
    return None


def apply_state(lib, rel, st, iid, aid):
    # uno stato salvato dallo studio diventa righe: parti, ritocchi, rotazione, inclusione, nome, colore,
    # testo, aree secondarie, aree sciolte. Poi le conseguenze: tagli rifatti o girati, metadati, diario.
    # le parti di questo file per id dello studio; a parita' di id vince quella viva (le tolte sono storia)
    have = {r['studio_id']: r for r in lib.db.execute(
        "SELECT id, json_extract(source, '$.studio_id') AS studio_id, geometry, ops, rotation, export_on, label, position, removed_at, "
        "json_extract(source, '$.holes') AS holes, json_extract(source, '$.src') AS src, json_extract(source, '$.poly0') AS poly0 "
        "FROM region WHERE asset_id = ? AND parent_id IS NULL AND kind = 'sheet' ORDER BY (removed_at IS NULL), id", (aid,))}
    seen, recut_needed = set(), False
    only = set()                 # parti cambiate solo nella sagoma (contorno, ritocchi, buchi): si rifa' solo il loro taglio
    has_cut = bool(lib.db.execute('SELECT 1 FROM cut WHERE region_id IN (SELECT id FROM region WHERE asset_id = ?) LIMIT 1', (aid,)).fetchone())
    for i, sh in enumerate(st.get('sheets') or []):
        seen.add(sh['id'])
        geom, ops = json.dumps({'poly': sh['poly']}), json.dumps(sh.get('ops') or [])
        color = sh.get('color') or COLORS[i % len(COLORS)]
        rot, on, label = int(sh.get('rot') or 0), 0 if sh.get('on') is False else 1, sh.get('label') or None
        r = have.get(sh['id'])
        if r is not None and (json.loads(r['src'] or 'null') != sh.get('src') or json.loads(r['poly0'] or 'null') != sh.get('poly0')):
            # stesso id ma un'altra origine (un nuovo rilevamento ha ridato "s1", o una parte nuova ha preso l'id di
            # una tolta): non e' la stessa parte. Quella di prima va nella storia con l'id ritirato (con i suoi testi
            # e tagli); la nuova ha il suo record e non eredita niente
            lib.db.execute("UPDATE region SET source = json_set(source, '$.studio_id', ?), removed_at = COALESCE(removed_at, ?) WHERE id = ?",
                           (f'{sh["id"]}~{r["id"]}', now(), r['id']))
            lib.db.execute('UPDATE region SET removed_at = COALESCE(removed_at, ?) WHERE parent_id = ?', (now(), r['id']))
            lib.db.commit()
            if not r['removed_at']:
                recut_needed = recut_needed or has_cut
                lib.log('replace', 'region', None, studio_id=sh['id'], why='same id, new origin')
            have.pop(sh['id'])
            r = None
        if r is None:
            src = {'studio_id': sh['id'], 'studio_rel': rel, 'engine': sh.get('engine'), 'src': sh.get('src'),
                   'poly0': sh.get('poly0'), 'holes': sh.get('holes'), 'base': sh.get('base')}
            rid = lib.add_region(iid, aid, 'sheet', {'poly': sh['poly']}, label=label, source=src, color=color)
            recut_needed = recut_needed or has_cut
        else:
            rid = r['id']
            if r['removed_at']:                                   # tornata (annulla): di nuovo viva
                lib.db.execute('UPDATE region SET removed_at = NULL WHERE id = ?', (rid,))
                recut_needed = recut_needed or has_cut
            if r['rotation'] != rot:
                # girata: i tagli gia' fatti girano anche loro (senza perdita)
                lib.db.execute('UPDATE region SET rotation = ? WHERE id = ?', (rot, rid)); lib.db.commit()
                rotate_region_cutouts(lib, rid, (rot - int(r['rotation'] or 0)) % 360)
            if (r['export_on'], r['label'], r['position']) != (on, label, i):
                recut_needed = recut_needed or has_cut           # nome, ordine, inclusione: cambiano i nomi, si rifanno tutti
                lib.log('edit', 'region', None, studio_id=sh['id'])
            elif (r['geometry'], r['ops']) != (geom, ops) or json.loads(r['holes'] or 'null') != sh.get('holes'):
                if has_cut:
                    only.add(sh['id'])                           # solo la sagoma: solo il suo taglio
                lib.log('edit', 'region', None, studio_id=sh['id'])
        lib.db.execute("UPDATE region SET geometry = ?, ops = ?, rotation = ?, export_on = ?, label = ?, position = ?, color = ?, modified_at = ?, "
                       "source = json_set(COALESCE(source, '{}'), '$.holes', json(?), '$.poly0', json(?), '$.src', json(?), '$.engine', ?, '$.studio_rel', ?) "
                       "WHERE id = ?", (geom, ops, rot, on, label, i, color, now(), json.dumps(sh.get('holes')), json.dumps(sh.get('poly0')),
                                        json.dumps(sh.get('src')), sh.get('engine'), rel, rid))
        lib.db.commit()
        sync_text(lib, aid, rid, sh.get('ocr'))
        # aree secondarie: zone figlie, ognuna con il suo testo
        sub = {r['sid']: (r['id'], r['removed_at']) for r in lib.db.execute(
            "SELECT id, json_extract(source, '$.studio_area') AS sid, removed_at FROM region WHERE parent_id = ?", (rid,))}
        for k, ar in enumerate(sh.get('areas') or []):
            key = f'{sh["id"]}/{ar["id"]}'
            if key in sub:
                cid, gone = sub.pop(key)
                lib.db.execute('UPDATE region SET geometry = ?, position = ?, removed_at = NULL, color = ? WHERE id = ?',
                               (json.dumps({'box': ar['box']}), k, color, cid))
                lib.db.commit()
            else:
                cid = _adopt_area(lib, aid, ar.get('from'), rid, key, rel, ar['box'], color) or \
                    lib.add_region(iid, aid, 'text', {'box': ar['box']}, parent_id=rid, source={'studio_area': key, 'studio_rel': rel}, color=color)
            sync_text(lib, aid, cid, ar.get('text'), reader=ar.get('reader'), reread=bool(ar.get('reread')))
        for key, (cid, gone) in sub.items():                # area tolta: non si vede piu', resta nella storia
            if not gone:
                lib.db.execute('UPDATE region SET removed_at = ? WHERE id = ?', (now(), cid))
        lib.db.commit()
    # parti tolte: non si vedono piu', restano nella storia; il loro taglio esce
    for sid, r in have.items():
        if sid not in seen and not r['removed_at']:
            lib.db.execute('UPDATE region SET removed_at = ? WHERE id = ?', (now(), r['id']))
            lib.db.execute("UPDATE region SET removed_at = ? WHERE parent_id = ? AND removed_at IS NULL", (now(), r['id']))
            recut_needed = recut_needed or has_cut
            lib.log('remove', 'region', None, studio_id=sid)
    # aree sciolte (lette fuori da ogni parte)
    loose = {r['lid']: (r['id'], r['removed_at']) for r in lib.db.execute(
        "SELECT id, json_extract(source, '$.studio_loose') AS lid, removed_at FROM region WHERE asset_id = ? AND parent_id IS NULL AND kind = 'text'", (aid,))}
    for k, ar in enumerate(st.get('loose') or []):
        if ar['id'] in loose:
            cid, _ = loose.pop(ar['id'])
            lib.db.execute('UPDATE region SET geometry = ?, position = ?, removed_at = NULL WHERE id = ?', (json.dumps({'box': ar['box']}), 1000 + k, cid))
            lib.db.commit()
        else:
            cid = _adopt_area(lib, aid, ar.get('from'), None, ar['id'], rel, ar['box'], '#888888') or \
                lib.add_region(iid, aid, 'text', {'box': ar['box']}, source={'studio_loose': ar['id'], 'studio_rel': rel}, color='#888888')
        sync_text(lib, aid, cid, ar.get('text'), reader=ar.get('reader'), reread=bool(ar.get('reread')))
    for lid, (cid, gone) in loose.items():
        if not gone:
            lib.db.execute('UPDATE region SET removed_at = ? WHERE id = ?', (now(), cid))
    lib.db.commit()
    parts_follow(lib, aid)
    # il testo nei metadati dei tagli: dopo il salvataggio, fuori dal suo lucchetto (store.save lo chiama)
    pending = [r[0] for r in lib.db.execute('SELECT DISTINCT region_id FROM cut WHERE region_id IN (SELECT id FROM region WHERE asset_id = ?)', (aid,))]
    if recut_needed:
        schedule_recut(rel)
    elif only:
        schedule_recut(rel, only=only)
    schedule_journal()
    if iid:
        lib.touched(iid)
    return pending


def _adopt_area(lib, aid, frm, parent_id, key, rel, box, color):
    # un'area che ha cambiato parte (o e' diventata sciolta, o il contrario): la stessa riga, con le sue letture
    if not frm or ':' not in frm:
        return None
    kind, old = frm.split(':', 1)
    r = lib.db.execute("SELECT id FROM region WHERE asset_id = ? AND kind = 'text' AND json_extract(source, ?) = ? ORDER BY id DESC LIMIT 1",
                       (aid, '$.studio_loose' if kind == 'loose' else '$.studio_area', old)).fetchone()
    if not r:
        return None
    keys = ("json_remove(json_set(COALESCE(source, '{}'), '$.studio_area', ?, '$.studio_rel', ?), '$.studio_loose')" if parent_id else
            "json_remove(json_set(COALESCE(source, '{}'), '$.studio_loose', ?, '$.studio_rel', ?), '$.studio_area')")
    lib.db.execute(f'UPDATE region SET parent_id = ?, geometry = ?, color = ?, removed_at = NULL, source = {keys} WHERE id = ?',
                   (parent_id, json.dumps({'box': box}), color, key, rel, r['id']))
    lib.db.commit()
    lib.log('move', 'region', None, studio_from=frm, studio_to=key)
    return r['id']


def parts_follow(lib, aid):
    # gli item delle parti di un file seguono le loro zone: una zona viva ha il suo item (creato se manca), una tolta
    # ha l'item nel cestino, e il titolo e' l'etichetta. Un numero nel posto preso intanto da un'altra cosa non torna
    # (la regola del posto vince). Le parti di una fonte nel cestino restano nel cestino.
    for (rid,) in lib.db.execute("SELECT g.id FROM region g WHERE g.asset_id = ? AND g.kind = 'sheet' AND g.parent_id IS NULL "
                                 "AND NOT EXISTS (SELECT 1 FROM item p WHERE p.region_id = g.id)", (aid,)).fetchall():
        lib.ensure_part(rid)
    with lib.db:
        lib.db.execute("UPDATE item SET place_number = NULL WHERE region_id IN (SELECT id FROM region WHERE asset_id = ? AND removed_at IS NULL) "
                       "AND trashed_at IS NOT NULL AND place_number IS NOT NULL AND (EXISTS (SELECT 1 FROM item o WHERE o.id != item.id AND o.place_id = item.place_id "
                       "AND o.place_number = item.place_number AND o.trashed_at IS NULL) OR EXISTS (SELECT 1 FROM place p WHERE p.parent_id = item.place_id "
                       "AND p.number = item.place_number))", (aid,))
        lib.db.execute("UPDATE item SET trashed_at = (SELECT removed_at FROM region g WHERE g.id = item.region_id), "
                       "title = (SELECT label FROM region g WHERE g.id = item.region_id), modified_at = ? "
                       "WHERE region_id IN (SELECT id FROM region WHERE asset_id = ?) AND (SELECT trashed_at FROM item s WHERE s.id = item.parent_id) IS NULL "
                       "AND (trashed_at IS NOT (SELECT removed_at FROM region g WHERE g.id = item.region_id) OR title IS NOT (SELECT label FROM region g WHERE g.id = item.region_id))",
                       (now(), aid))


def sync_text(lib, aid, rid, text, reader=None, reread=False):
    # testo nuovo: la prima lettura, una correzione a mano, o (reread) una lettura in piu' che lascia le altre
    if text is None:
        return
    cur = lib.db.execute('SELECT reading_id, plain FROM current_text WHERE region_id = ? ORDER BY created_at DESC, reading_id DESC LIMIT 1', (rid,)).fetchone()
    if cur is None or (reread and cur['plain'] != text):
        e_, m_ = reader_of()
        lib.add_reading(aid, e_, text, region_id=rid, model=m_)
    elif cur['plain'] != text:
        lib.correct(cur['reading_id'], text)


def _region_of(lib, rel, sid):
    from . import store
    a = store.asset_for(lib, rel, create=False)
    if not a:
        return None, None
    # una parte (s1), un'area di una parte (s1/a2) o un'area sciolta (loose:l1)
    path = '$.studio_loose' if sid.startswith('loose:') else '$.studio_area' if '/' in sid else '$.studio_id'
    r = lib.db.execute("SELECT id FROM region WHERE asset_id = ? AND json_extract(source, ?) = ? AND removed_at IS NULL",
                       (a['id'], path, sid.split(':', 1)[1] if sid.startswith('loose:') else sid)).fetchone()
    return a['id'], (r[0] if r else None)


def _text_changed(lib, rid):
    # il testo di una parte e' cambiato: segue il taglio (metadati) e il diario; lo studio che l'ha chiesto rilegge da se'
    from . import store
    # il taglio e' della parte: un'area dentro di lei cambia il taglio della parte
    par = lib.db.execute('SELECT parent_id FROM region WHERE id = ?', (rid,)).fetchone()
    refresh_cutout_text(lib, par['parent_id'] if par and par['parent_id'] else rid)
    store._cache.clear()                              # lo stato si ricompone dalla libreria alla prossima richiesta
    schedule_journal()


def on_read_sheet(rel, sid, text):
    # una lettura del lettore di adesso: una lettura sua (con il suo nome), mai una correzione di quella di prima;
    # le letture di prima restano, si possono riprendere
    lib = library(create=False)
    if not lib or not text:
        return
    aid, rid = _region_of(lib, rel, sid)
    if not rid:
        return                                        # parte nuova: la registra il salvataggio dello stato
    cur = lib.db.execute('SELECT reading_id, plain, engine, model FROM current_text WHERE region_id = ? ORDER BY created_at DESC, reading_id DESC LIMIT 1', (rid,)).fetchone()
    e_, m_ = reader_of()
    if cur and cur['plain'] == text and (cur['engine'], cur['model']) == (e_, m_):
        _keep_raw(lib, cur['reading_id'], text)
        return
    lib.add_reading(aid, e_, text, region_id=rid, model=m_)
    _text_changed(lib, rid)


def readings(lib, rel, sid):
    # tutte le letture di una parte, la piu' nuova (quella in uso) prima; le copie di "usa questa" contano una volta
    aid, rid = _region_of(lib, rel, sid)
    if not rid:
        return []
    out, seen = [], set()
    for k, t in enumerate(lib.db.execute('SELECT t.*, r.params, (SELECT COUNT(*) FROM correction c WHERE c.reading_id = t.reading_id) AS versions '
                                         'FROM current_text t JOIN reading r ON r.id = t.reading_id WHERE t.region_id = ? '
                                         'ORDER BY t.created_at DESC, t.reading_id DESC', (rid,))):
        key = (t['engine'], t['model'], t['plain'])
        if k and key in seen:
            continue
        seen.add(key)
        out.append({'uuid': t['uuid'], 'engine': t['engine'], 'model': t['model'], 'at': t['created_at'], 'plain': t['plain'],
                    'corrections': t['versions'], 'current': k == 0,
                    'chosen_again': bool(t['params'] and 'chosen_from' in json.loads(t['params']))})
    return out


def use_reading(lib, uuid):
    # riprendere una lettura di prima: diventa quella in uso come lettura nuova ("scelta di nuovo adesso"),
    # con il suo testo corretto; nessuna si perde
    t = lib.db.execute('SELECT t.*, r.doc AS rdoc, r.raw, r.languages, r.model_digest FROM current_text t JOIN reading r ON r.id = t.reading_id WHERE t.uuid = ?', (uuid,)).fetchone()
    if not t or not t['region_id']:
        raise ValueError('no such reading')
    lib.add_reading(t['asset_id'], t['engine'], t['plain'], region_id=t['region_id'], model=t['model'], doc=json.loads(t['doc']) if t['doc'] else None,
                    raw=t['raw'], languages=t['languages'], model_digest=t['model_digest'], params={'chosen_from': uuid})
    _text_changed(lib, t['region_id'])
    return t['plain']


def on_export(rel, written, superseded=None):
    # i tagli scritti diventano file dell'oggetto: ruolo "cutout", legati alla fonte e alla parte
    lib = library(create=False)
    if not lib:
        return
    from . import store
    a = store.asset_for(lib, rel, create=True)
    aid = a['id']
    iid = lib.db.execute('SELECT item_id FROM item_asset WHERE asset_id = ? ORDER BY position LIMIT 1', (aid,)).fetchone()[0]
    for w in written:
        if w.get('status') not in ('written', 'identical') or not os.path.exists(w['path']):
            continue
        if w.get('moved_old'):
            # il taglio di prima con questo nome e' andato nella storia: il suo record lo segue
            old = lib.db.execute('SELECT id, uuid FROM asset WHERE path = ?', (w['path'],)).fetchone()
            if old:
                lib.db.execute('UPDATE asset SET path = ? WHERE id = ?', (w['moved_old'], old['id']))
                lib.db.execute("DELETE FROM item_asset WHERE asset_id = ? AND role = 'cutout'", (old['id'],))
                lib.db.execute('UPDATE cut SET path = ? WHERE path = ? AND sha256 != ?', (w['moved_old'], w['path'], sha256(w['path'])))
                lib.db.commit()
                lib.log('superseded', 'asset', old['uuid'], old_path=w['path'], kept_at=w['moved_old'], why='re-cut: its part changed')
        cid, _ = lib.add_asset(w['path'], managed=False, derived_from=aid, made_with='Scan Studio')
        lib.db.execute("INSERT OR IGNORE INTO item_asset (item_id, asset_id, role, position) VALUES (?, ?, 'cutout', 100 + ?)", (iid, cid, cid))
        reg = lib.db.execute("SELECT id FROM region WHERE asset_id = ? AND json_extract(source, '$.studio_id') = ? AND removed_at IS NULL", (aid, w.get('id'))).fetchone()
        if reg:
            link_cutout_texts(lib, reg[0], cid)
        a = lib.db.execute('SELECT sha256 FROM asset WHERE id = ?', (cid,)).fetchone()
        if reg:
            # un percorso e' il taglio di UNA parte: se prima era di un'altra, quel record si ritira (resta nel registro)
            for o in lib.db.execute('SELECT id, region_id FROM cut WHERE path = ? AND (region_id IS NULL OR region_id != ?)', (w['path'], reg[0])).fetchall():
                lib.db.execute('DELETE FROM cut WHERE id = ?', (o['id'],))
                lib.log('reassigned', 'cut', None, path=w['path'], from_region=o['region_id'], to_region=reg[0])
        if not lib.db.execute('SELECT 1 FROM cut WHERE path = ? AND sha256 = ? AND region_id IS ?', (w['path'], a['sha256'], reg[0] if reg else None)).fetchone():
            from .db import new_uuid
            lib.db.execute('INSERT INTO cut (uuid, item_id, region_id, format, path, sha256, settings, created_at) VALUES (?,?,?,?,?,?,?,?)',
                           (new_uuid(), iid, reg[0] if reg else None, os.path.splitext(w['path'])[1][1:].lower(), w['path'], a['sha256'],
                            json.dumps({'tilt': w.get('tilt'), 'size': w.get('size')}), now()))
        lib.db.commit()
    if superseded:
        now_paths = {os.path.realpath(w['path']) for w in written if w.get('status') in ('written', 'identical')}
        for rid, olds in superseded.items():
            for old in ([olds] if isinstance(olds, str) else olds):
                if os.path.realpath(old) not in now_paths:
                    _supersede(lib, old, 'its part changed (name, order or excluded from the cut)')
    lib.log('recut' if superseded else 'cut', 'item', lib.db.execute('SELECT uuid FROM item WHERE id = ?', (iid,)).fetchone()[0], files=len(written))
    for rid in [r[0] for r in lib.db.execute('SELECT DISTINCT region_id FROM cut WHERE item_id = ? AND region_id IS NOT NULL', (iid,))]:
        refresh_cutout_text(lib, rid)
    lib.touched(iid)


def import_cutouts(lib, rel):
    # ritagli gia' fatti prima della libreria: quelli col nome che lo studio darebbe adesso
    try:
        names = core.out_names(rel)
    except Exception:
        return
    found = [{'id': sid, 'path': p, 'status': 'identical'} for sid, p in names if os.path.exists(p)]
    stem = os.path.splitext(os.path.basename(rel))[0]
    d = core.abspath(os.path.join('cut', core.batch_of(rel)))
    if os.path.isdir(d):
        import re
        # anche i ritagli dell'agente con un nome che oggi non c'e' ("<nome>.png" di quando era un foglio solo):
        # solo "<nome>.png" o "<nome> a.png", "<nome> b.png"…: "quaderno 6" non e' un pezzo di "quaderno"
        pat = re.compile(re.escape(stem) + r'( [a-z])?')
        have = {os.path.realpath(f['path']) for f in found}
        found += [{'id': None, 'path': os.path.join(d, f), 'status': 'identical'} for f in sorted(os.listdir(d))
                  if core.is_image(f) and pat.fullmatch(os.path.splitext(f)[0]) and os.path.realpath(os.path.join(d, f)) not in have]
    found = [f for f in found if not lib.db.execute('SELECT 1 FROM cut WHERE path = ?', (os.path.realpath(f['path']),)).fetchone()]
    if found:
        _match_by_pixels(lib, rel, found)
        on_export(rel, found)


def _file_rgba(path):
    # i pixel di un taglio come li rende cut_sheet (RGB/RGBA, 8 o 16 bit)
    a = core.sc.pixels(path)
    if a is None:
        return None
    if a.ndim == 2 or (a.ndim == 3 and a.shape[2] == 2):        # grigio (+ alfa): come RGBA
        g, al = (a, None) if a.ndim == 2 else (a[..., 0], a[..., 1])
        return np.dstack([g, g, g] + ([al] if al is not None else []))
    if a.ndim == 3:
        a = cv2.cvtColor(a, cv2.COLOR_BGRA2RGBA if a.shape[2] == 4 else cv2.COLOR_BGR2RGB)
    return a


def _match_by_pixels(lib, rel, found):
    # un taglio di prima della libreria, legato alla parte che oggi ha il suo nome: se ne contiene i pixel girati
    # (in master girare un taglio girava solo il file), la parte prende quella rotazione: e' l'ultima scelta fatta.
    # Se non li contiene (la parte e' cambiata dopo, o le lettere si sono spostate) resta legato e il controllo
    # lo segna come vecchio, da rifare
    st = core.load_state(rel, create=False)
    sheets = [x for x in (st or {}).get('sheets', [])]
    if not sheets:
        return
    fresh, rotate = {}, {}
    def cut(sh, deep):
        k = (sh['id'], deep)
        if k not in fresh:
            try:
                r = core.cut_sheet(rel, sh, deep=deep)
                fresh[k] = r[0] if r is not None else None
            except Exception:
                fresh[k] = None
        return fresh[k]
    taken = set()
    for f in found:
        img = _file_rgba(f['path'])
        if img is None:
            continue
        deep = img.dtype == np.uint16
        # solo la parte che ha oggi questo nome: il nome di un taglio viene dalla sua parte (un file con i pixel di
        # un'altra parte e' solo vecchio, e Ricontrolla lo propone da rifare). Qui si cerca la rotazione
        # un file senza nome di oggi: la parte di cui ha i pixel (si ritirera' al prossimo taglio della parte)
        for sh in [x for x in sheets if x['id'] == f.get('id')] if f.get('id') else sheets:
            if sh['id'] in taken and f.get('id'):
                continue
            c = cut(sh, deep)
            if c is None or c.dtype != img.dtype:
                continue
            k = next((k for k in range(4) if np.rot90(c, -k).shape == img.shape and np.array_equal(np.rot90(c, -k), img)), None)
            if k is not None:
                if f.get('id'):
                    taken.add(sh['id'])
                f['id'] = sh['id']
                if k:
                    rotate[sh['id']] = k
                break
    if not rotate:
        return
    a = lib.db.execute('SELECT id FROM asset WHERE path = ?', (os.path.realpath(core.abspath(rel)),)).fetchone()
    for sid, k in rotate.items():
        r = lib.db.execute("SELECT id, uuid, rotation FROM region WHERE asset_id = ? AND json_extract(source, '$.studio_id') = ? AND removed_at IS NULL",
                           (a['id'], sid)).fetchone()
        if r:
            new = (int(r['rotation'] or 0) + 90 * k) % 360
            lib.db.execute('UPDATE region SET rotation = ? WHERE id = ?', (new, r['id']))
            lib.log('edit', 'region', r['uuid'], rotation=new, why='its cut file was turned before the library: the part takes that turn')
    lib.db.commit()
    from . import store
    store._cache.clear()


def sync_async(fn, *a):
    threading.Thread(target=lambda: _safe(fn, *a), daemon=True).start()


def _safe(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except Exception as e:
        print('library sync:', type(e).__name__, e)


# ---------------------------------------------------------------- il testo segue i ritagli
# Il testo di una zona cambia dopo l'export (riletto, corretto): il ritaglio esportato si aggiorna.
# Solo i metadati (XMP/IPTC/EXIF), mai i pixel; nel file anche i riferimenti alla libreria
# (oggetto, zona, lettura e versione), cosi' il file "punta" al suo testo. Il nuovo checksum del
# file entra nel catalogo con l'evento che spiega perche' e' cambiato.

def region_texts(lib, region_id):
    # i testi attuali della zona e delle zone dentro di lei, in ordine
    ids = [region_id] + [r[0] for r in lib.db.execute(
        'WITH RECURSIVE sub(id) AS (SELECT id FROM region WHERE parent_id = ? AND removed_at IS NULL UNION ALL SELECT r.id FROM region r JOIN sub ON r.parent_id = sub.id '
        'WHERE r.removed_at IS NULL) SELECT id FROM sub', (region_id,))]
    return lib.db.execute(f"SELECT * FROM current_text WHERE region_id IN ({','.join('?' * len(ids))}) ORDER BY created_at", ids).fetchall()


def link_cutout_texts(lib, region_id, asset_id):
    for t in region_texts(lib, region_id):
        lib.db.execute('INSERT OR IGNORE INTO text_link (reading_id, asset_id) VALUES (?, ?)', (t['reading_id'], asset_id))
    lib.db.commit()


# i file dei tagli li cambia uno alla volta: un taglio rifatto (che sposta i vecchi nella storia) e la
# riscrittura del testo nei metadati non si incrociano mai sullo stesso file
files_lock = threading.RLock()


def refresh_cutout_text(lib, region_id):
    with files_lock:
        return _refresh_cutout_text(lib, region_id)


def _refresh_cutout_text(lib, region_id):
    from .db import sha256
    texts = region_texts(lib, region_id)
    reg = lib.db.execute('SELECT r.uuid, i.uuid AS item FROM region r JOIN item i ON i.id = r.item_id WHERE r.id = ?', (region_id,)).fetchone()
    if not texts or not reg:
        return 0
    plain = '\n\n'.join(t['plain'] for t in texts if t['plain'])
    refs = [f'scanstudio://text/{t["uuid"]}?v={t["corrected_version"] or 0}' for t in texts]
    n = 0
    # solo i tagli attuali: quelli nella storia restano com'erano
    for e in lib.db.execute("SELECT id, path, sha256 FROM cut WHERE region_id = ? AND path NOT LIKE '%/studio-data/replaced/%' AND path NOT LIKE '%/studio-data/trash/%'", (region_id,)).fetchall():
        p = e['path']
        if not os.path.exists(p) or not p.lower().endswith(('.png', '.jxl', '.tif', '.tiff')):
            continue
        a = lib.db.execute('SELECT id, uuid FROM asset WHERE path = ?', (p,)).fetchone()
        if a:
            link_cutout_texts(lib, region_id, a['id'])   # il taglio vede i testi nuovi anche senza exiftool
        if not core.tool('exiftool'):
            continue
        ref = f'scanstudio://cutout/{a["uuid"] if a else ""}?item={reg["item"]}&region={reg["uuid"]}&' + '&'.join(r.split('/')[-1] for r in refs)
        # gia' allineato: stessi testi (indirizzo con le versioni) e stesso contenuto
        try:
            cur = json.loads(subprocess.run([core.tool('exiftool'), '-j', '-XMP-dc:Identifier', '-XMP-dc:Description', p],
                                            capture_output=True, text=True).stdout)[0]
        except (ValueError, IndexError):
            cur = {}
        if cur.get('Identifier') == ref and str(cur.get('Description', '')).replace('\r\n', '\n').strip() == plain.strip():
            continue
        before = sha256(p)
        key0 = core.file_key(core.relpath(p))
        os.makedirs(os.path.join(lib.path, 'cache'), exist_ok=True)
        txt = os.path.join(lib.path, 'cache', f'.text-{region_id}-{os.getpid()}-{threading.get_ident()}.txt')   # un nome per chi scrive
        with open(txt, 'w', encoding='utf-8') as f:
            f.write(plain)
        r = subprocess.run([core.tool('exiftool'), '-q', '-q', '-m', '-overwrite_original',
                            f'-XMP-dc:Description<={txt}', f'-IPTC:Caption-Abstract<={txt}', f'-IFD0:ImageDescription<={txt}',
                            f'-XMP-dc:Identifier={ref}', '-XMP-dc:Relation=',
                            f'-XMP-dc:Relation+=scanstudio://item/{reg["item"]}', f'-XMP-dc:Relation+=scanstudio://region/{reg["uuid"]}']
                           + [f'-XMP-dc:Relation+={x}' for x in refs] + [p],
                           capture_output=True, text=True, timeout=120)
        os.remove(txt)
        core.keep_previews(core.relpath(p), key0)          # solo i metadati: le anteprime restano quelle
        if r.returncode != 0:
            lib.log('metadata', 'region', reg['uuid'], 'fail', path=p, error=r.stderr[-200:])
            continue
        after, size = sha256(p), os.path.getsize(p)
        lib.db.execute('UPDATE cut SET sha256 = ? WHERE id = ?', (after, e['id']))
        lib.db.execute('UPDATE asset SET sha256 = ?, size = ? WHERE sha256 = ? AND path = ?', (after, size, before, p))
        lib.db.commit()
        lib.log('metadata', 'region', reg['uuid'], path=p, why='text changed after export', old_sha256=before, new_sha256=after,
                texts=refs)
        n += 1
    return n


# ---------------------------------------------------------------- tre cose: oggetti, ritagli, testi

def text_list(lib, q=None, limit=500, series=None, place=None):
    # ogni testo come cosa a se': dove sta (oggetto › zona) e quali ritagli lo mostrano
    # l'ultimo testo di ogni zona (o di ogni lettura intera); le letture prima restano nella storia
    latest = ("SELECT t.* FROM current_text t WHERE (t.region_id IS NULL OR (t.created_at = "
              "(SELECT MAX(created_at) FROM reading WHERE region_id = t.region_id) AND "
              "(SELECT removed_at FROM region WHERE id = t.region_id) IS NULL))")
    # solo una serie (le zone delle sue fonti, e le letture intere delle sue scansioni) o un posto (le zone che ci stanno)
    flt, args = '', []
    if series:
        items = 'SELECT id FROM item WHERE series_id IS NULL' if series == 'none' else 'SELECT id FROM item WHERE series_id = (SELECT id FROM series WHERE uuid = ?)'
        flt += (f" AND (region_id IN (SELECT id FROM region WHERE item_id IN ({items})) OR "
                f"(region_id IS NULL AND asset_id IN (SELECT asset_id FROM item_asset WHERE item_id IN ({items}))))")
        if series != 'none': args += [series, series]
    if place:
        flt += f" AND region_id IN ({','.join(str(x) for x in regions_in(lib, place_subtree(lib, place))) or '-1'})"
    if q:
        flt += ' AND plain LIKE ?'; args.append(f'%{q}%')
    rows = lib.db.execute(f"SELECT * FROM ({latest}) WHERE 1=1{flt} ORDER BY created_at DESC LIMIT ?", (*args, limit)).fetchall()
    out = []
    for t in rows:
        reg = lib.db.execute("SELECT r.uuid, r.label, r.kind, r.color, r.position, i.uuid AS item, i.title, json_extract(r.source, '$.studio_rel') AS srel, "
                             "COALESCE(json_extract(r.source, '$.studio_id'), json_extract(p.source, '$.studio_id')) AS sid, json_extract(r.source, '$.studio_area') AS area "
                             "FROM region r JOIN item i ON i.id = r.item_id LEFT JOIN region p ON p.id = r.parent_id WHERE r.id = ?",
                             (t['region_id'],)).fetchone() if t['region_id'] else None
        whole = None if reg else lib.db.execute('SELECT i.uuid AS item, i.title FROM item i JOIN item_asset ia ON ia.item_id = i.id WHERE ia.asset_id = ? LIMIT 1',
                                                (t['asset_id'],)).fetchone()
        cuts = [{'uuid': a['uuid'], 'rel': rel_of(lib, a), 'name': a['original_name']} for a in lib.db.execute(
            'SELECT a.* FROM asset a JOIN text_link l ON l.asset_id = a.id WHERE l.reading_id = ?', (t['reading_id'],))]
        out.append({'uuid': t['uuid'], 'plain': t['plain'], 'engine': t['engine'], 'model': t['model'], 'at': t['created_at'],
                    'version': t['corrected_version'] or 0,
                    'item': (reg or whole)['item'] if (reg or whole) else None, 'title': (reg or whole)['title'] if (reg or whole) else '',
                    'region': {'uuid': reg['uuid'], 'label': reg['label'] or f'{reg["kind"]} {reg["position"] + 1}', 'color': reg['color'],
                               'studio_rel': reg['srel'], 'studio_id': reg['sid'], 'studio_area': reg['area']} if reg else None,
                    'whole': reg is None, 'cutouts': cuts,
                    'rel': rel_of(lib, lib.db.execute('SELECT * FROM asset WHERE id = ?', (t['asset_id'],)).fetchone())})
    return out


def object_hits(lib, words, limit=8):
    # la casella di ricerca: gli oggetti (parti unite, lo stesso pezzo di carta) per il loro nome, le note, i lati,
    # i nomi e le etichette delle parti e i testi delle parti: tutte le parole, anche sparse fra i lati
    words = [w.lower() for w in words if w]
    if not words:
        return []
    out = []
    for o in lib.db.execute("SELECT id, uuid, title, notes FROM item WHERE kind = 'object' AND trashed_at IS NULL ORDER BY modified_at DESC").fetchall():
        sides = lib.db.execute("SELECT p.side, p.title, g.label, g.id AS rid, s.title AS stitle FROM item p JOIN region g ON g.id = p.region_id "
                               "JOIN item s ON s.id = p.parent_id WHERE p.object_id = ? AND p.trashed_at IS NULL ORDER BY p.object_position, p.id", (o['id'],)).fetchall()
        texts = [r[0] for x in sides for r in lib.db.execute(
            "SELECT plain FROM current_text WHERE region_id = ? OR region_id IN (SELECT id FROM region WHERE parent_id = ? AND removed_at IS NULL)", (x['rid'], x['rid']))]
        names = '\n'.join([o['title'] or '', o['notes'] or ''] + [' '.join(filter(None, (x['side'], x['title'], x['label'], x['stitle']))) for x in sides])
        hay = (names + '\n' + '\n'.join(t or '' for t in texts)).lower()
        if not all(w in hay for w in words):
            continue
        i = hay.find(words[0])
        out.append({'uuid': o['uuid'], 'title': o['title'] or 'Object', 'sides': [x['side'] or x['label'] or '?' for x in sides],
                    'snippet': '' if i < len(names) else hay[max(0, i - 40): i + 80].replace('\n', ' ').strip()})
        if len(out) >= limit:
            break
    return out


def text_hits(lib, words, limit=8):
    # la casella di ricerca in alto: parti per etichetta e per testo, comprese le aree di testo dentro una
    # parte (le strisce lette con "Read a box"). Ogni risultato dice la sua fonte, la parte da scegliere e il
    # taglio che mostra quel testo (il taglio che lo ha nei metadati, altrimenti l'ultimo taglio della parte)
    words = [w.lower() for w in words if w]
    if not words:
        return []
    out = []
    rows = lib.db.execute(
        "SELECT r.id, r.uuid, r.kind, r.label, r.position, r.parent_id, p.label AS plabel, i.title, "
        "COALESCE(json_extract(r.source, '$.studio_rel'), json_extract(p.source, '$.studio_rel')) AS rel, "
        "COALESCE(json_extract(p.source, '$.studio_id'), json_extract(r.source, '$.studio_id')) AS sid, "
        "(SELECT reading_id FROM current_text t WHERE t.region_id = r.id ORDER BY created_at DESC, reading_id DESC LIMIT 1) AS reading, "
        "COALESCE((SELECT plain FROM current_text t WHERE t.region_id = r.id ORDER BY created_at DESC, reading_id DESC LIMIT 1), '') AS txt "
        "FROM region r LEFT JOIN region p ON p.id = r.parent_id JOIN item i ON i.id = r.item_id "
        "WHERE r.removed_at IS NULL AND (p.id IS NULL OR p.removed_at IS NULL) AND i.trashed_at IS NULL "
        "AND (r.parent_id IS NULL OR r.kind != 'sheet') ORDER BY r.item_id, r.position").fetchall()
    for r in rows:
        if not r['rel']:
            continue
        label = r['label'] or ''
        hay = (label + '\n' + (r['txt'] or '')).lower()
        if not all(w in hay for w in words):
            continue
        i = hay.find(words[0])
        cut = None
        # il taglio che porta questo testo nei metadati (dopo un taglio dalla libreria); se non c'e' ancora,
        # l'ultimo taglio della parte (la parte stessa, o quella che contiene l'area)
        if r['reading']:
            for a in lib.db.execute('SELECT a.* FROM asset a JOIN text_link l ON l.asset_id = a.id WHERE l.reading_id = ? AND ' + LIVE, (r['reading'],)):
                if os.path.exists(lib.asset_path(a)):
                    cut = rel_of(lib, a)
                    break
        if not cut:
            e = lib.db.execute('SELECT path FROM cut WHERE region_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', (r['parent_id'] or r['id'],)).fetchone()
            if e and os.path.exists(e['path']):
                p = os.path.realpath(e['path'])
                cut = core.relpath(p) if p.startswith(core.ROOT + os.sep) else None
        out.append({'rel': r['rel'], 'sheet': r['sid'], 'label': label if r['parent_id'] is None else (r['plabel'] or ''),
                    'area': (label or f'{r["kind"]} {r["position"] + 1}') if r['parent_id'] is not None else '',
                    'region': r['uuid'], 'title': r['title'], 'cut': cut,
                    'snippet': hay[max(0, i - 40): i + 80].replace('\n', ' ').strip()})
        if len(out) >= limit:
            break
    return out


def cutout_list(lib, limit=1000, series=None, place=None):
    out = []
    flt = " AND i.series_id IS NULL" if series == 'none' else " AND i.series_id = (SELECT id FROM series WHERE uuid = ?)" if series else ""
    if place:
        rs = ','.join(str(x) for x in regions_in(lib, place_subtree(lib, place))) or '-1'
        flt += f" AND a.path IN (SELECT x.path FROM cut x WHERE x.region_id IN ({rs}))"
    for a in lib.db.execute("SELECT a.*, i.uuid AS item, i.title FROM asset a JOIN item_asset ia ON ia.asset_id = a.id JOIN item i ON i.id = ia.item_id "
                            "WHERE ia.role = 'cutout' AND i.trashed_at IS NULL AND " + LIVE + flt + " ORDER BY i.title COLLATE NOCASE, a.original_name LIMIT ?",
                            ((series,) if series and series != 'none' else ()) + (limit,)):
        e = lib.db.execute("SELECT r.uuid, r.label, r.kind, r.color, r.position, json_extract(r.source, '$.studio_rel') AS srel, json_extract(r.source, '$.studio_id') AS sid "
                           'FROM cut x JOIN region r ON r.id = x.region_id WHERE x.path = ? ORDER BY x.id DESC LIMIT 1',
                           (a['path'],)).fetchone()
        rows = [dict(t) for t in lib.db.execute(
            'SELECT t.uuid, t.plain, t.model, t.engine, t.corrected_version, t.region_id, t.created_at FROM current_text t JOIN text_link l ON l.reading_id = t.reading_id '
            'WHERE l.asset_id = ? ORDER BY t.created_at DESC', (a['id'],))]
        texts, seen = [], set()
        for t in rows:                                  # l'ultimo per zona; gli altri contano come versioni precedenti
            k = t['region_id'] or t['uuid']
            if k in seen:
                texts[[x.get('_k') for x in texts].index(k)]['earlier'] += 1; continue
            seen.add(k); texts.append(dict(t, _k=k, earlier=0))
        rid = lib.db.execute('SELECT region_id FROM cut WHERE path = ? AND region_id IS NOT NULL ORDER BY id DESC LIMIT 1', (a['path'],)).fetchone()
        kept = where_kept(lib, rid[0]) if rid else None
        out.append({'uuid': a['uuid'], 'rel': rel_of(lib, a), 'name': a['original_name'], 'item': a['item'], 'title': a['title'], 'added': a['imported_at'], 'kept': kept,
                    'width': a['width'], 'height': a['height'], 'dpi': a['dpi'], 'sha256': a['sha256'],
                    'region': {'uuid': e['uuid'], 'label': e['label'] or f'{e["kind"]} {e["position"] + 1}', 'color': e['color'],
                               'studio_rel': e['srel'], 'studio_id': e['sid']} if e else None,
                    'object': object_of(lib, rid[0]) if rid else None, 'texts': texts})
    return out


# ---------------------------------------------------------------- testo dei ritagli, a lotti
# Il testo si legge di solito sui ritagli gia' fatti: ogni ritaglio letto intero, il testo legato a lui
# e alla sua zona, e scritto anche nello stato dello studio (il pannello Testo lo mostra).

def _keep_raw(lib, reading_id, text):
    # la stessa lettura rifatta: niente doppione, ma l'uscita intera del lettore si tiene se quella lettura non l'aveva
    from .textfmt import raw_for
    raw = raw_for(text)
    if raw:
        lib.db.execute('UPDATE reading SET raw = ? WHERE id = ? AND raw IS NULL', (raw, reading_id))
        lib.db.commit()


def attach_doc_text(lib, a, text, reader=None):
    # il testo letto su un file intero entra nella libreria:
    #  un taglio -> e' il testo della sua parte (foglio della fonte, metadati del taglio, diario)
    #  una fonte -> e' il testo della fonte intera
    e_, m_ = reader or reader_of()
    e = lib.db.execute('SELECT region_id FROM cut WHERE path = ? ORDER BY id DESC LIMIT 1', (lib.asset_path(a),)).fetchone()
    rid = e['region_id'] if e else None
    cur = lib.db.execute('SELECT reading_id, plain FROM current_text WHERE ' + ('region_id = ?' if rid else 'region_id IS NULL AND asset_id = ?') +
                         ' ORDER BY created_at DESC, reading_id DESC LIMIT 1', (rid or a['id'],)).fetchone()
    if cur and cur['plain'] == text:
        r = cur['reading_id']                              # gia' cosi': niente doppioni
        _keep_raw(lib, r, text)
    else:
        r = lib.add_reading(a['id'], e_, text, region_id=rid, model=m_, params={'read_on': 'cut' if rid else 'whole file'})
    lib.db.execute('INSERT OR IGNORE INTO text_link (reading_id, asset_id) VALUES (?, ?)', (r, a['id']))
    lib.db.commit()
    if rid:
        src = lib.db.execute("SELECT json_extract(source, '$.studio_rel'), json_extract(source, '$.studio_id') FROM region WHERE id = ?", (rid,)).fetchone()
        if src and src[0]:
            st = core.load_state(src[0], create=False)
            for sh in (st or {}).get('sheets', []):
                if sh['id'] == src[1] and sh.get('ocr') != text:
                    sh['ocr'] = text
                    core.save_state(st)
                    break
        refresh_cutout_text(lib, rid)
    schedule_journal()
    return r


def on_read_doc(rel, text):
    # "leggi il documento intero" dallo studio (galleria, editor): passa dalla libreria come tutto il resto
    lib = library(create=False)
    if not lib:
        return
    p = os.path.realpath(core.abspath(rel))
    a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (p,)).fetchone()
    if not a and rel.startswith('originals/'):
        item_for(lib, rel)
        a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (p,)).fetchone()
    if a:
        attach_doc_text(lib, a, text)


def import_read_cache(lib):
    # letture di documenti interi gia' fatte prima (studio-data/text): dentro la libreria
    for a in lib.db.execute('SELECT * FROM asset').fetchall():
        rel = rel_of(lib, a)
        if not rel or not os.path.exists(lib.asset_path(a)):
            continue
        for p in glob.glob(os.path.join(core.DATA, 'text', core.file_key(rel) + '-*.md')):
            attach_doc_text(lib, a, open(p, encoding='utf-8').read())


def cut_has_text(lib, a):
    # questo taglio (la sua parte) ha gia' un testo letto, con qualunque lettore
    e = lib.db.execute('SELECT region_id FROM cut WHERE path = ? ORDER BY id DESC LIMIT 1', (lib.asset_path(a),)).fetchone()
    rid = e['region_id'] if e else None
    return bool(lib.db.execute('SELECT 1 FROM current_text WHERE ' + ('region_id = ?' if rid else 'region_id IS NULL AND asset_id = ?') + ' LIMIT 1',
                               (rid or a['id'],)).fetchone())


def cut_uuids(lib, rels=(), sources=()):
    # gli uuid dei tagli: per file (rels di tagli) o per fonte (rels di scansioni: tutti i loro tagli al loro posto)
    out = []
    for r in rels:
        a = lib.db.execute('SELECT uuid FROM asset WHERE path = ?', (os.path.realpath(core.abspath(r)),)).fetchone()
        if a:
            out.append(a[0])
    for r in sources:
        a = lib.db.execute('SELECT id FROM asset WHERE path = ?', (os.path.realpath(core.abspath(r)),)).fetchone()
        if not a:
            continue
        out += [x[0] for x in lib.db.execute("SELECT c.uuid FROM asset c JOIN item_asset ia ON ia.asset_id = c.id WHERE ia.role = 'cutout' AND " + LIVE.replace('a.', 'c.') +
                                             " AND ia.item_id = (SELECT item_id FROM item_asset WHERE asset_id = ? LIMIT 1) ORDER BY c.original_name", (a['id'],))]
    return list(dict.fromkeys(out))


def read_cutouts(lib, uuids, progress=None, log=print, mode='reader'):
    # mode: 'reader' = si legge se questo lettore non l'ha gia' letto (se si', quella lettura);
    #       'new' = solo i tagli senza nessun testo; 'redo' = di nuovo (la lettura di prima resta, fra le versioni)
    done, skipped = [], 0
    for k, u in enumerate(uuids):
        a = lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (u,)).fetchone()
        rel = rel_of(lib, a) if a else None
        if not rel:
            log(f'{u}: not found'); continue
        if progress:
            progress(k, len(uuids), a['original_name'])
        if mode == 'new' and cut_has_text(lib, a):
            skipped += 1; continue
        text = core.read_doc(rel, (lambda i, n, k=k: progress(k + i / n, len(uuids), a['original_name'])) if progress else None, redo=mode == 'redo')
        attach_doc_text(lib, a, text)
        log(f'{a["original_name"]}: ' + (f'{len(text.splitlines())} line(s)' if text else 'no text'))
        done.append({'uuid': u, 'rel': rel, 'text': text})
    if skipped:
        log(f'{skipped} cut(s) already had text: left as they are')
    schedule_journal()
    return done


# ---------------------------------------------------------------- il testo di un file aperto nello studio
def cut_part(lib, rel):
    # la parte di un taglio: la sua zona, la scansione e il foglio da cui viene
    c = lib.db.execute("SELECT r.id, r.item_id, r.color, json_extract(r.source, '$.studio_rel') AS srel, json_extract(r.source, '$.studio_id') AS sid "
                       'FROM cut x JOIN region r ON r.id = x.region_id WHERE x.path = ? ORDER BY x.id DESC LIMIT 1',
                       (os.path.realpath(core.abspath(rel)),)).fetchone()
    return c if c and c['srel'] and c['sid'] else None


def area_from_cut(lib, rel, box, text=None, reader=None, region_id=None):
    # un riquadro letto su un taglio e' un'area della sua parte: va sulla scansione, nel punto che il taglio mostra
    # (lo stesso raddrizzo e gli stessi giri, al contrario). region_id: una zona che c'era gia' (sciolta sul taglio)
    # cambia posto con le sue letture
    c = cut_part(lib, rel)
    if not c:
        raise ValueError('this cut has no part in the library')
    st = core.load_state(c['srel'])
    sh = next((x for x in st['sheets'] if x['id'] == c['sid']), None)
    fr = sh and core.cut_frame(c['srel'], sh)
    if not fr:
        raise ValueError('the part of this cut is not on its scan any more')
    H, W = core.image(c['srel'])[0].shape[:2]
    b = core.cut_box_to_scan(fr, box)
    b = [max(0, min(W, b[0])), max(0, min(H, b[1])), max(0, min(W, b[2])), max(0, min(H, b[3]))]
    nid = 'a' + str(max([0] + [int(a['id'][1:]) for a in sh.get('areas') or [] if a['id'][1:].isdigit()]) + 1)
    if region_id:
        src = store_asset(lib, c['srel'])
        lib.db.execute("UPDATE region SET asset_id = ?, item_id = ?, parent_id = ?, geometry = ?, color = ?, removed_at = NULL, source = ? WHERE id = ?",
                       (src, c['item_id'], c['id'], json.dumps({'box': b}), c['color'],
                        json.dumps({'studio_area': f'{c["sid"]}/{nid}', 'studio_rel': c['srel'], 'from_cut': rel}), region_id))
        lib.db.commit()
        lib.log('move', 'region', None, why='an area read on a cut is an area of its part', cut=rel, to=f'{c["sid"]}/{nid}')
    sh.setdefault('areas', []).append({'id': nid, 'box': b, 'text': text or '', **({'reader': reader} if reader else {})})
    core.save_state(st)
    return {'rel': c['srel'], 'id': f'{c["sid"]}/{nid}', 'box': b}


def store_asset(lib, rel):
    from . import store
    return store.asset_for(lib, rel, create=False)['id']


def areas_on_cuts_to_parts(lib):
    # aree lette su un taglio quando restavano "sciolte" sul taglio: passano alla parte, con le loro letture
    moved = 0
    for r in lib.db.execute("SELECT g.id, g.geometry, json_extract(g.source, '$.studio_rel') AS rel, json_extract(g.source, '$.studio_loose') AS lid "
                            "FROM region g WHERE g.kind = 'text' AND g.parent_id IS NULL AND g.removed_at IS NULL "
                            "AND g.asset_id IN (SELECT asset_id FROM item_asset WHERE role = 'cutout')").fetchall():
        if not r['rel'] or not cut_part(lib, r['rel']):
            continue
        cur = lib.db.execute('SELECT plain FROM current_text WHERE region_id = ? ORDER BY created_at DESC, reading_id DESC LIMIT 1', (r['id'],)).fetchone()
        try:
            area_from_cut(lib, r['rel'], json.loads(r['geometry'])['box'], cur['plain'] if cur else '', region_id=r['id'])
        except (ValueError, KeyError, OSError) as e:
            print('library: area on', r['rel'], 'stays:', e)
            continue
        cst = core.load_state(r['rel'])
        if any(a['id'] == r['lid'] for a in cst.get('loose') or []):
            cst['loose'] = [a for a in cst['loose'] if a['id'] != r['lid']]
            core.save_state(cst)
        moved += 1
    return moved


def remove_area(lib, rel, sid):
    # un'area tolta da qualunque vista (anche da un suo taglio): la scansione non la mostra piu', resta nella storia
    st = core.load_state(rel)
    if sid.startswith('loose:'):
        st['loose'] = [a for a in st.get('loose') or [] if a['id'] != sid[6:]]
    else:
        part, aid = sid.split('/', 1)
        for sh in st['sheets']:
            if sh['id'] == part:
                sh['areas'] = [a for a in sh.get('areas') or [] if a['id'] != aid]
    core.save_state(st)


def texts_for_rel(lib, rel):
    # i testi che la libreria lega a questo file (un ritaglio: quelli della sua zona)
    p = os.path.realpath(core.abspath(rel))
    a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (p,)).fetchone() or \
        lib.db.execute('SELECT * FROM asset WHERE sha256 = ?', (sha256(p),)).fetchone()
    if not a:
        return []
    out, seen, frames = [], set(), {}
    for t in lib.db.execute('SELECT t.* FROM current_text t WHERE t.reading_id IN (SELECT reading_id FROM text_link WHERE asset_id = ?) '
                            'OR (t.region_id IS NULL AND t.asset_id = ?) ORDER BY t.created_at DESC, t.reading_id DESC', (a['id'], a['id'])):
        k = t['region_id'] or t['uuid']
        if k in seen:
            continue
        seen.add(k)
        if t['region_id'] and lib.db.execute('SELECT removed_at FROM region WHERE id = ?', (t['region_id'],)).fetchone()['removed_at']:
            continue                                       # una zona tolta (resta nella storia) non si mostra
        reg = lib.db.execute("SELECT r.label, r.kind, r.position, r.color, i.title, i.uuid AS item, json_extract(r.source, '$.studio_rel') AS srel, "
                             "json_extract(r.source, '$.studio_id') AS sid, json_extract(r.source, '$.studio_area') AS area, json_extract(r.source, '$.studio_loose') AS loose "
                             'FROM region r JOIN item i ON i.id = r.item_id WHERE r.id = ?', (t['region_id'],)).fetchone() if t['region_id'] else None
        # da dove si rilegge: la zona sulla sua scansione (parte s1, area s1/a2 o area sciolta loose:l1), come la vede lo studio
        key = reg and (reg['area'] or (f'loose:{reg["loose"]}' if reg['loose'] else reg['sid']))
        box, name = None, None
        if reg and reg['area'] and reg['srel']:
            box = _box_on_cut(lib, rel, reg['srel'], reg['area'].split('/')[0], t['region_id'], frames)
            name = _area_name(lib, t['region_id'])
        out.append({'box': box, 'reading': t['reading_id'], 'uuid': t['uuid'], 'plain': t['plain'], 'model': t['model'] or t['engine'],
                    'version': t['corrected_version'] or 0, 'title': reg['title'] if reg else '', 'item': reg['item'] if reg else None,
                    'region': name or (('whole part' if reg['kind'] == 'sheet' else reg['label'] or f'{reg["kind"]} {reg["position"] + 1}') if reg else 'whole page'), 'color': reg['color'] if reg else '#8a96a6',
                    'rel': reg['srel'] if reg else None, 'sid': key or None})
    return out


def _area_name(lib, region_id):
    # il nome che l'area ha sulla sua scansione (come sheetLetter nello studio): "a·2", o "sheet·1" con un foglio solo
    g = lib.db.execute('SELECT parent_id FROM region WHERE id = ?', (region_id,)).fetchone()
    if not g or not g['parent_id']:
        return None
    par = lib.db.execute('SELECT * FROM region WHERE id = ?', (g['parent_id'],)).fetchone()
    on = [r['id'] for r in lib.db.execute("SELECT id FROM region WHERE asset_id = ? AND kind = 'sheet' AND parent_id IS NULL AND removed_at IS NULL "
                                          'AND export_on ORDER BY position', (par['asset_id'],))]
    letter = 'abcdefghijklmnopqrstuvwxyz'[on.index(par['id']) % 26] if len(on) > 1 and par['id'] in on else (par['label'] or 'sheet')
    sib = [r['id'] for r in lib.db.execute('SELECT id FROM region WHERE parent_id = ? AND removed_at IS NULL ORDER BY position, id', (par['id'],))]
    return f'{letter}·{sib.index(region_id) + 1}' if region_id in sib else None


def _box_on_cut(lib, rel, srel, sid, region_id, frames):
    # dove sta un'area della parte sul taglio aperto (per la vista affiancata del taglio); None se non si sa
    try:
        if srel not in frames:
            frames[srel] = {x['id']: x for x in core.load_state(srel)['sheets']}
        sh = frames[srel].get(sid)
        g = lib.db.execute('SELECT geometry FROM region WHERE id = ?', (region_id,)).fetchone()
        fr = sh and core.cut_frame(srel, sh)
        return core.scan_box_to_cut(fr, json.loads(g['geometry'])['box']) if fr and g else None
    except Exception as e:
        print('library: area box on the cut:', type(e).__name__, e)
        return None


def reread(lib, rel, sid, read=None):
    # la zona letta di nuovo sulla sua scansione (gli stessi pixel veri del taglio): una lettura in piu' del lettore
    # di adesso, le altre restano (Versions). Da un taglio o da dove si vuole: la zona e' una sola
    st = core.load_state(rel, create=False)
    if not st:
        raise ValueError('its scan is no longer here')
    if sid.startswith('loose:'):
        box = next((a['box'] for a in st.get('loose') or [] if a['id'] == sid[6:]), None)
    elif '/' in sid:
        s_, a_ = sid.split('/', 1)
        box = next((a['box'] for sh in st.get('sheets') or [] if sh['id'] == s_ for a in sh.get('areas') or [] if a['id'] == a_), None)
    else:
        box = None
        if not any(sh['id'] == sid for sh in st.get('sheets') or []):
            raise ValueError('this part is no longer on its scan')
    if box is None and (sid.startswith('loose:') or '/' in sid):
        raise ValueError('this area is no longer on its scan')
    if read:
        text = read(rel, sid, box)
    else:
        text = core.ocr_box(rel, box) if box else core.ocr_sheets(rel, [sid]).get(sid)
    if text is None:
        raise ValueError('nothing could be read')
    on_read_sheet(rel, sid, text)
    return text


def correct_text(lib, reading_id, text):
    # una correzione fatta da qualunque parte: versione nuova nella libreria, poi il foglio della
    # scansione d'origine e i metadati dei ritagli si allineano
    lib.correct(reading_id, text)
    r = lib.db.execute('SELECT region_id FROM reading WHERE id = ?', (reading_id,)).fetchone()
    if r and r['region_id']:
        src = lib.db.execute("SELECT json_extract(source, '$.studio_rel'), json_extract(source, '$.studio_id'), json_extract(source, '$.studio_area'), parent_id FROM region WHERE id = ?",
                             (r['region_id'],)).fetchone()
        if src and src[0]:
            st = core.load_state(src[0], create=False)
            sid, area = (src[2].split('/') if src[2] else (src[1], None))
            for sh in (st or {}).get('sheets', []):
                if sh['id'] != sid:
                    continue
                if area:                                      # un'area secondaria del foglio
                    for a in sh.get('areas') or []:
                        if a['id'] == area and a.get('text') != text:
                            a['text'] = text; core.save_state(st)
                elif sh.get('ocr') != text:
                    sh['ocr'] = text; core.save_state(st)
                break
        refresh_cutout_text(lib, src[3] if src and src[3] else r['region_id'])
    schedule_journal()
    return True


# ---------------------------------------------------------------- rotazione: una sola, della zona
# La rotazione e' della zona (il pezzo). Girare un ritaglio = girare la sua zona; girare la zona nello
# studio = girare i suoi ritagli gia' esportati (senza perdita). Il catalogo aggiorna checksum e misure.

def _refresh_asset_file(lib, path, event, **detail):
    from PIL import Image
    a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (path,)).fetchone()
    if not a or not os.path.exists(path):
        return
    new, size = sha256(path), os.path.getsize(path)
    with Image.open(path) as im:
        w, h = im.size
    lib.db.execute('UPDATE asset SET sha256 = ?, size = ?, width = ?, height = ? WHERE id = ?', (new, size, w, h, a['id']))
    lib.db.execute('UPDATE cut SET sha256 = ? WHERE path = ?', (new, path))
    lib.db.commit()
    lib.log(event, 'asset', a['uuid'], path=path, old_sha256=a['sha256'], new_sha256=new, **detail)


def rotate_region_cutouts(lib, region_id, delta, skip=()):
    # i ritagli gia' fatti di questa zona girano anche loro, cosi' restano uguali al prossimo export
    for e in lib.db.execute('SELECT DISTINCT path FROM cut WHERE region_id = ?', (region_id,)).fetchall():
        p = e['path']
        if p in skip or not os.path.exists(p) or not os.path.realpath(p).startswith(core.ROOT + os.sep) or _in_history(p):
            continue                                      # la storia (replaced/, cestino) non si tocca: e' com'era
        for r in core.rotate_files([core.relpath(p)], delta, log=lambda m: None):    # un JPEG diventa PNG: il percorso nuovo
            _refresh_asset_file(lib, os.path.realpath(core.abspath(r)), 'rotate', degrees=delta, why='its part was rotated')


def rotate_cutouts(rels, deg):
    # un giro alla volta: due giri insieme leggevano la misura del file mentre l'altro lo riscriveva,
    # e la sagoma girava con larghezza e altezza scambiate (fuori dall'immagine)
    with files_lock:
        done = core.rotate_files(rels, deg)
        _safe(on_cutouts_rotated, done, deg)                  # la rotazione e' della zona
        return done


def on_cutouts_rotated(rels, deg):
    # ritagli girati dalla galleria o aperti nell'editor: e' la loro zona che gira
    lib = library(create=False)
    if not lib:
        return
    for rel in rels:
        p = os.path.realpath(core.abspath(rel))
        _refresh_asset_file(lib, p, 'rotate', degrees=deg, why='cutout rotated')
        e = lib.db.execute('SELECT region_id FROM cut WHERE path = ? AND region_id IS NOT NULL ORDER BY id DESC LIMIT 1', (p,)).fetchone()
        if not e:
            continue
        rid = e['region_id']
        r = lib.db.execute("SELECT rotation, json_extract(source, '$.studio_rel') AS srel, json_extract(source, '$.studio_id') AS sid FROM region WHERE id = ?", (rid,)).fetchone()
        rot = (int(r['rotation'] or 0) + int(deg)) % 360
        lib.db.execute('UPDATE region SET rotation = ?, modified_at = ? WHERE id = ?', (rot, now(), rid))     # prima la libreria...
        lib.db.commit()
        if r['srel']:                                                                                      # ...poi il foglio nello studio
            st = core.load_state(r['srel'], create=False)
            for sh in (st or {}).get('sheets', []):
                if sh['id'] == r['sid']:
                    sh['rot'] = rot
                    core.save_state(st)
                    break
        rotate_region_cutouts(lib, rid, deg, skip={p})            # gli altri ritagli della stessa zona


# ---------------------------------------------------------------- il taglio segue la sua zona
# Una zona gia' tagliata cambia (contorno, ritocchi, buchi, nome, ordine, inclusa o no): il taglio si
# rifa' da solo poco dopo. Il file di prima non si perde: va in studio-data/replaced/ e resta nella storia.
_recut_timers = {}


_recut_only = {}                 # rel -> parti da rifare (None: tutte), sommate fra un ritocco e l'altro


def schedule_recut(rel, delay=2.5, only=None):
    t = _recut_timers.pop(rel, None)
    if t:
        t.cancel()
        prev = _recut_only.get(rel, None)
        only = None if prev is None or only is None else set(prev) | set(only)
    _recut_only[rel] = set(only) if only is not None else None
    t = threading.Timer(delay, lambda: _safe(recut, rel, _recut_only.pop(rel, None)))
    t.daemon = True
    _recut_timers[rel] = t
    t.start()


def _current_cuts(lib, aid):
    # i tagli ATTUALI delle parti di una fonte (quelli al loro posto, non quelli gia' nella storia): parte -> file
    out = {}
    for r in lib.db.execute('SELECT region_id, path FROM cut WHERE region_id IN (SELECT id FROM region WHERE asset_id = ?) '
                            "OR (region_id IS NULL AND item_id = (SELECT item_id FROM item_asset WHERE asset_id = ? AND role = 'view' LIMIT 1)) ORDER BY id", (aid, aid)):
        if os.path.exists(r['path']) and not _in_history(r['path']) and r['path'] not in out.get(r['region_id'], []):
            out.setdefault(r['region_id'], []).append(r['path'])
    return out


def cut(rel, follow=True, **kw):
    # tagliare dallo studio: il taglio e la libreria che lo registra, con i file tenuti da un solo scrittore.
    # Una fonte gia' tagliata: i tagli nuovi prendono il posto dei suoi (i vecchi nella storia), come quando
    # si rifanno; "(2)" resta solo per un file d'altri che ha gia' quel nome
    with files_lock:
        before = {}
        lib = library(create=False) if follow and not kw.get('subfolder') and not core.is_recut(rel) else None
        if lib:
            a = lib.db.execute('SELECT id FROM asset WHERE path = ?', (os.path.realpath(core.abspath(rel)),)).fetchone()
            before = _current_cuts(lib, a['id']) if a else {}
            if before and kw.get('replace') is None:
                kw['replace'] = {os.path.realpath(p) for ps in before.values() for p in ps}
        w = core.export(rel, **kw)
        if follow:
            _safe(on_export, rel, w, superseded=before or None)
        return w


def recut(rel, only=None):
    with files_lock:                                      # tutto il taglio rifatto: un solo scrittore di file
        _recut(rel, only)


def recut_now(rel, only=None):
    # subito (es. "Fatto" dopo aver ritoccato una parte venendo dal suo taglio), senza aspettare il timer
    t = _recut_timers.pop(rel, None)
    if t:
        t.cancel()
        prev = _recut_only.pop(rel, None)
        only = None if prev is None or only is None else set(prev) | set(only)
    recut(rel, only)


def _recut(rel, only=None):
    lib = library(create=False)
    if not lib:
        return
    p = os.path.realpath(core.abspath(rel))
    a = lib.db.execute('SELECT id FROM asset WHERE path = ?', (p,)).fetchone()
    if not a:
        return
    before = _current_cuts(lib, a['id'])
    if not before and not lib.db.execute('SELECT 1 FROM cut WHERE region_id IN (SELECT id FROM region WHERE asset_id = ?) LIMIT 1', (a['id'],)).fetchone():
        return                                            # mai tagliata: niente da seguire (gia' tagliata, anche se ora tutto e' nella storia: si segue)
    written = core.export(rel, replace=True, log=lambda m: None, only=only)
    on_export(rel, written, superseded=before)


def _supersede(lib, path, why):
    # un file di taglio non piu' attuale: in replaced/, il catalogo segue il file (la storia non si tocca piu')
    if not os.path.exists(path) or '/studio-data/replaced/' in path or '/studio-data/trash/' in path:
        return
    stamp = time.strftime('%Y%m%d-%H%M%S')
    dst = core.sc.unique(os.path.join(core.DATA, 'replaced', stamp, core.relpath(path) if path.startswith(core.ROOT) else os.path.basename(path)))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    os.rename(path, dst)
    a = lib.db.execute('SELECT id, uuid FROM asset WHERE path = ?', (path,)).fetchone()
    if a:
        lib.db.execute('UPDATE asset SET path = ? WHERE id = ?', (dst, a['id']))
        lib.db.execute("DELETE FROM item_asset WHERE asset_id = ? AND role = 'cutout'", (a['id'],))
    lib.db.execute('UPDATE cut SET path = ? WHERE path = ?', (dst, path))
    lib.db.commit()
    lib.log('superseded', 'asset', a['uuid'] if a else None, old_path=path, kept_at=dst, why=why)
    if a:                                             # una voce che era solo questo file non resta fra le fonti
        retire_strays(lib, [r[0] for r in lib.db.execute("SELECT i.uuid FROM item i JOIN item_asset ia ON ia.item_id = i.id WHERE ia.asset_id = ? AND i.kind = 'file'", (a['id'],))])


def series_list(lib):
    return [dict(r) for r in lib.db.execute(
        "SELECT s.uuid, s.name, s.batch, s.notes, COUNT(i.id) AS items FROM series s LEFT JOIN item i ON i.series_id = s.id AND i.trashed_at IS NULL AND i.kind != 'part' "
        'GROUP BY s.id ORDER BY s.name COLLATE NOCASE')] + [{'uuid': None, 'name': None, 'items': lib.db.execute(
        "SELECT COUNT(*) FROM item WHERE series_id IS NULL AND trashed_at IS NULL AND kind != 'part'").fetchone()[0]}]


def rename_series(lib, uuid, name):
    # cambia solo il nome: i file restano dove sono, e le scansioni nuove con la vecchia chiave arrivano ancora qui
    name = ' '.join(str(name or '').split())
    if not name or '/' in name or name.startswith('.'):
        raise ValueError('a series needs a name (no “/”, not starting with a dot)')
    s = lib.db.execute('SELECT id, name FROM series WHERE uuid = ?', (uuid,)).fetchone()
    if not s:
        raise ValueError('no such series')
    if lib.db.execute('SELECT 1 FROM series WHERE id != ? AND (name = ? OR batch = ?)', (s['id'], name, name)).fetchone():
        raise ValueError(f'there is already a series called “{name}”')
    with lib.db:
        lib.db.execute('UPDATE series SET name = ? WHERE id = ?', (name, s['id']))
    lib.log('rename', 'series', uuid, before=s['name'], after=name)
    schedule_journal()
    return {'uuid': uuid, 'name': name}


def trash_series(lib, uuid):
    # togliere una serie (una cartella di prima): le sue fonti, con i loro tagli, nel cestino della libreria
    # (si rimettono una per una, si svuota da solo dopo i giorni scelti); la serie resta, vuota e nascosta
    if uuid == 'none':
        rows = lib.db.execute("SELECT uuid FROM item WHERE series_id IS NULL AND trashed_at IS NULL AND kind != 'part'").fetchall()
    else:
        rows = lib.db.execute("SELECT i.uuid FROM item i JOIN series s ON s.id = i.series_id WHERE s.uuid = ? AND i.trashed_at IS NULL "
                              "AND i.kind != 'part'", (uuid,)).fetchall()
    return trash(lib, [r[0] for r in rows])


# ---------------------------------------------------------------- dove sta un file nella libreria
def where(lib, rel):
    # per l'editor: questo file e' un originale (con i suoi tagli) o un taglio (con la sua zona e l'originale)
    p = os.path.realpath(core.abspath(rel))
    a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (p,)).fetchone()
    if not a:
        return {'known': False}
    row = lib.db.execute('SELECT i.uuid, i.title, ia.role FROM item_asset ia JOIN item i ON i.id = ia.item_id WHERE ia.asset_id = ? LIMIT 1', (a['id'],)).fetchone()
    out = {'known': True, 'role': row['role'] if row else None, 'item': row['uuid'] if row else None, 'title': row['title'] if row else None}
    if row and row['role'] == 'cutout':
        c = lib.db.execute("SELECT r.label, r.kind, r.position, r.color, json_extract(r.source, '$.studio_rel') AS srel, json_extract(r.source, '$.studio_id') AS sid "
                           'FROM cut x JOIN region r ON r.id = x.region_id WHERE x.path = ? ORDER BY x.id DESC LIMIT 1', (p,)).fetchone()
        src = lib.db.execute('SELECT * FROM asset WHERE id = ?', (a['derived_from'],)).fetchone() if a['derived_from'] else None
        out.update(part=(c['label'] or f'{c["kind"]} {c["position"] + 1}') if c else None, color=c['color'] if c else None,
                   part_id=c['sid'] if c else None, original=rel_of(lib, src) if src and os.path.exists(lib.asset_path(src)) else None,
                   original_missing=bool(src) and not os.path.exists(lib.asset_path(src)))
        rid = lib.db.execute('SELECT region_id FROM cut WHERE path = ? AND region_id IS NOT NULL ORDER BY id DESC LIMIT 1', (p,)).fetchone()
        out['object'] = object_of(lib, rid[0]) if rid else None
    else:
        cuts = lib.db.execute("SELECT a.original_name AS name, a.path FROM asset a JOIN item_asset ia ON ia.asset_id = a.id "
                              "WHERE ia.role = 'cutout' AND " + LIVE + " AND ia.item_id = (SELECT item_id FROM item_asset WHERE asset_id = ? LIMIT 1) ORDER BY a.original_name", (a['id'],)).fetchall()
        out['cuts'] = [{'name': c['name'], 'rel': core.relpath(c['path']) if c['path'].startswith(core.ROOT + os.sep) else None} for c in cuts]
        # ogni foglio di questa scansione: di che oggetto e' un lato (per l'elenco dei fogli nell'editor)
        out['objects'] = {}
        for g in lib.db.execute("SELECT id, json_extract(source, '$.studio_id') AS sid FROM region WHERE asset_id = ? AND removed_at IS NULL AND parent_id IS NULL AND kind = 'sheet'", (a['id'],)).fetchall():
            o = object_of(lib, g['id'])
            if o and g['sid']:
                out['objects'][g['sid']] = o
    return out


# ---------------------------------------------------------------- uscite: il diario LaTeX per nvim
_journal_timer = [None]


def journal_dir(lib):
    r = lib.db.execute("SELECT value FROM setting WHERE key = 'journal_dir'").fetchone()
    return json.loads(r[0]) if r else None


def journal_format(lib):
    r = lib.db.execute("SELECT value FROM setting WHERE key = 'journal_format'").fetchone()
    return json.loads(r[0]) if r else ('tex' if journal_dir(lib) else 'md')    # chi aveva gia' il LaTeX lo tiene


def set_journal_dir(lib, d, fmt=None):
    with lib.db:
        lib.db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('journal_dir', ?)", (json.dumps(d),))
        if fmt in ('md', 'tex'):
            lib.db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('journal_format', ?)", (json.dumps(fmt),))


def write_journal(lib):
    from . import journal
    d = journal_dir(lib)
    return journal.write(lib, os.path.expanduser(d), journal_format(lib)) if d else None


def schedule_journal(delay=3):
    # una rappresentazione: segue ogni testo cambiato, poco dopo
    lib = library(create=False)
    if not lib or not journal_dir(lib):
        return
    if _journal_timer[0]:
        _journal_timer[0].cancel()
    _journal_timer[0] = threading.Timer(delay, lambda: _safe(write_journal, library(create=False)))
    _journal_timer[0].daemon = True
    _journal_timer[0].start()


def doc_text(rel):
    # il testo gia' letto di un file intero con il lettore di adesso (con le correzioni), o None
    lib = library(create=False)
    if not lib:
        return None
    p = os.path.realpath(core.abspath(rel))
    a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (p,)).fetchone()
    if not a:
        return None
    e_, m_ = reader_of()
    e = lib.db.execute('SELECT region_id FROM cut WHERE path = ? ORDER BY id DESC LIMIT 1', (p,)).fetchone()
    rid = e['region_id'] if e else None
    t = lib.db.execute('SELECT plain FROM current_text WHERE ' + ('region_id = ?' if rid else 'region_id IS NULL AND asset_id = ?') +
                       ' AND engine = ? AND model = ? ORDER BY created_at DESC, reading_id DESC LIMIT 1', (rid or a['id'], e_, m_)).fetchone()
    return t['plain'] if t else None


# ---------------------------------------------------------------- controllo di coerenza
# Tutto cio' che deriva dalla libreria corrisponde alla libreria? Ritorna l'elenco dei problemi (vuoto: tutto a posto).
# deep: rifa' anche ogni taglio dalla sua parte e lo confronta pixel per pixel (lento).

def check(lib, deep=False):
    import numpy as np
    from PIL import Image
    problems = []
    add = lambda kind, what, detail='', **more: problems.append({'kind': kind, 'what': what, 'detail': detail, **more})
    # 1) i file sono dove dice il catalogo, e sono quelli (tagli: checksum; fonti: esistono e stessa misura)
    for a in lib.db.execute('SELECT a.*, (SELECT role FROM item_asset WHERE asset_id = a.id LIMIT 1) AS role FROM asset a').fetchall():
        p = lib.asset_path(a)
        if a['path'].find('/replaced/') >= 0 or a['path'].find('/studio-data/trash/') >= 0:
            continue                                         # storia: file tenuti da parte
        if not os.path.exists(p):
            add('missing file', a['original_name'], p); continue
        if os.path.getsize(p) != a['size'] or (a['role'] == 'cutout' and sha256(p) != a['sha256']):
            add('file changed outside the library', a['original_name'], p)
    # 2) ogni parte viva gia' tagliata ha il suo taglio attuale, legato, con il testo della parte
    text_checks = []
    for r in lib.db.execute("SELECT r.*, i.title FROM region r JOIN item i ON i.id = r.item_id WHERE r.removed_at IS NULL AND r.parent_id IS NULL "
                            "AND r.kind = 'sheet' AND i.trashed_at IS NULL AND EXISTS (SELECT 1 FROM cut WHERE region_id = r.id)").fetchall():
        c = lib.db.execute("SELECT path FROM cut WHERE region_id = ? AND path NOT LIKE '%/studio-data/replaced/%' AND path NOT LIKE '%/studio-data/trash/%' ORDER BY id DESC LIMIT 1", (r['id'],)).fetchone()
        name = f'{r["title"]} › {r["label"] or "part " + str(r["position"] + 1)}'
        if not r['export_on']:
            if c and os.path.exists(c['path']) and '/replaced/' not in c['path'] and '/studio-data/trash/' not in c['path']:
                add('cut of an excluded part still in place', name, c['path'])
            continue
        if not c or not os.path.exists(c['path']):
            add('cut missing', name); continue
        a = lib.db.execute('SELECT id FROM asset WHERE path = ?', (c['path'],)).fetchone()
        if not a or not lib.db.execute("SELECT 1 FROM item_asset WHERE asset_id = ? AND role = 'cutout'", (a['id'],)).fetchone():
            add('cut not linked to its source', name, c['path'])
        want = '\n\n'.join(t['plain'] for t in region_texts(lib, r['id']) if t['plain'])
        if want and core.tool('exiftool'):
            text_checks.append((name, c['path'], want))
        if deep:
            src = json.loads(r['source'] or '{}')
            st = core.load_state(src.get('studio_rel'), create=False) if src.get('studio_rel') else None
            sh = next((x for x in (st or {}).get('sheets', []) if x['id'] == src.get('studio_id')), None)
            # ogni taglio, PNG o JPEG XL, 8 o 16 bit: i suoi pixel contro un taglio nuovo della sua parte
            img = _file_rgba(c['path']) if sh else None
            res = core.cut_sheet(src['studio_rel'], sh, deep=img.dtype == np.uint16) if img is not None else None
            if res is not None:
                f = res[0]
                if f.ndim == 3 and f.shape[2] == 3 and img.shape[-1] == 4 and (img[..., 3] == np.iinfo(img.dtype).max).all():
                    img = img[..., :3]                       # senza trasparenza: si confronta RGB
                if img.shape != f.shape or img.dtype != f.dtype or not np.array_equal(img, f):
                    add('cut older than its part', name, c['path'], rel=src['studio_rel'], part=src['studio_id'])
    for chunk in [text_checks[i:i + 200] for i in range(0, len(text_checks), 200)]:
        # -j -b: i valori esatti (a capo compresi) di tutti i file in una volta
        r = subprocess.run([core.tool('exiftool'), '-j', '-b', '-m', '-XMP-dc:Description', *[c[1] for c in chunk]], capture_output=True, text=True)
        try:
            got = {os.path.realpath(x.get('SourceFile', '')): (x.get('Description') or '') for x in json.loads(r.stdout or '[]')}
        except ValueError:
            got = {}
        for name, path, want in chunk:
            if str(got.get(os.path.realpath(path), '')).replace('\r', '') != want.replace('\r', ''):
                add('cut text differs from its part', name, path)
    # 2b) una parte, un taglio al suo posto; un taglio di prima della libreria non legato a nessuna parte
    for it in lib.db.execute("SELECT DISTINCT i.id, i.title, a.id AS aid, a.path FROM item i JOIN item_asset ia ON ia.item_id = i.id AND ia.role = 'view' "
                             "JOIN asset a ON a.id = ia.asset_id WHERE i.trashed_at IS NULL AND EXISTS (SELECT 1 FROM region WHERE asset_id = a.id AND removed_at IS NULL)").fetchall():
        cur = _current_cuts(lib, it['aid'])
        live = lib.db.execute("SELECT json_extract(source, '$.studio_rel') AS rel, json_extract(source, '$.studio_id') AS sid FROM region "
                              "WHERE asset_id = ? AND removed_at IS NULL AND parent_id IS NULL AND export_on = 1 ORDER BY position LIMIT 1", (it['aid'],)).fetchone()
        for rid, ps in cur.items():
            r = lib.db.execute("SELECT label, position, json_extract(source, '$.studio_rel') AS rel, json_extract(source, '$.studio_id') AS sid FROM region WHERE id = ?", (rid,)).fetchone() if rid else None
            to = r if r and r['rel'] else live
            more = dict(rel=to['rel'], part=to['sid']) if to and to['rel'] else {}
            if rid is None:
                for p in ps:
                    add('old cut not linked to a part', it['title'], p, **more)
            elif len(ps) > 1:
                add('more than one cut of a part in place', f'{it["title"]} › {r["label"] or "part " + str(r["position"] + 1)}', ps[-1], **more)
    # 2c) due parti sullo stesso foglio (es. due rilevamenti uno sopra l'altro): due tagli dello stesso disegno.
    # Una parte piccola dentro una grande (un dettaglio) va bene: conta solo se si coprono quasi del tutto a vicenda
    by = {}
    for r in lib.db.execute("SELECT r.asset_id, r.label, r.position, r.geometry, i.title FROM region r JOIN item i ON i.id = r.item_id WHERE r.removed_at IS NULL "
                            "AND r.parent_id IS NULL AND r.kind = 'sheet' AND r.export_on = 1 AND i.trashed_at IS NULL").fetchall():
        try:
            by.setdefault(r['asset_id'], []).append((r, np.int32(np.array(json.loads(r['geometry'])['poly']) / 8)))
        except Exception:
            pass
    for rs in by.values():
        if len(rs) < 2:
            continue
        W = max(int(q[:, 0].max()) for _, q in rs) + 2; H = max(int(q[:, 1].max()) for _, q in rs) + 2
        ms = []
        for _, q in rs:
            m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [q], 1); ms.append(m)
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                inter, union = int((ms[i] & ms[j]).sum()), int((ms[i] | ms[j]).sum())
                if union and inter / union > 0.8:
                    nm = lambda r: r['label'] or f'part {r["position"] + 1}'
                    add('two parts on the same area', f'{rs[i][0]["title"]} › {nm(rs[i][0])} and {nm(rs[j][0])}', f'{inter / union:.0%} overlap')
    # 2d) ogni foglio e' un item (la parte), uno solo, al passo con la zona (vivo/tolto) e con il titolo della sua etichetta
    for r in lib.db.execute("SELECT g.label, g.position, i.title FROM region g JOIN item i ON i.id = g.item_id WHERE g.kind = 'sheet' AND g.parent_id IS NULL "
                            "AND NOT EXISTS (SELECT 1 FROM item p WHERE p.region_id = g.id)").fetchall():
        add('part without its item', f'{r["title"]} › {r["label"] or "part " + str(r["position"] + 1)}')
    for r in lib.db.execute("SELECT p.uuid, p.title, s.title AS source FROM item p JOIN region g ON g.id = p.region_id JOIN item s ON s.id = p.parent_id "
                            "WHERE s.trashed_at IS NULL AND ((p.trashed_at IS NULL) != (g.removed_at IS NULL) OR p.title IS NOT g.label OR p.parent_id != g.item_id)").fetchall():
        add('part item out of step with its part', f'{r["source"]} › {r["title"] or "part"}', r['uuid'])
    for r in lib.db.execute("SELECT uuid, title FROM item WHERE region_id IS NOT NULL AND kind != 'part'").fetchall():
        add('item of a part with another kind', r['title'] or '', r['uuid'])
    # 2e) un oggetto (lo stesso pezzo di carta) tiene almeno due parti, e solo parti; una parte sta in un oggetto vero
    for r in lib.db.execute("SELECT o.uuid, o.title, (SELECT COUNT(*) FROM item p WHERE p.object_id = o.id) AS n FROM item o WHERE o.kind = 'object' AND o.trashed_at IS NULL").fetchall():
        if r['n'] < 2:
            add('object with fewer than two parts', r['title'] or '', r['uuid'])
    for r in lib.db.execute("SELECT p.uuid, p.title FROM item p JOIN item o ON o.id = p.object_id WHERE p.kind != 'part' OR o.kind != 'object'").fetchall():
        add('object link that is not part to object', r['title'] or '', r['uuid'])
    # 3) niente vive piu' fuori dalla libreria
    for d in ('state', 'text'):
        dd = os.path.join(core.DATA, d)
        if os.path.isdir(dd) and os.listdir(dd):
            add('data outside the library', f'studio-data/{d}', dd)
    # 3b) un taglio non e' una fonte: voci fra le fonti fatte solo di tagli
    for it in stray_items(lib):
        add('cut listed as a source', it['title'], it['uuid'])
    # 4) il diario (se c'e') dice quello che dice la libreria: un file per taglio, con il suo testo
    jd = journal_dir(lib)
    if jd and os.path.isdir(os.path.expanduser(jd)):
        from . import journal
        tex = journal_format(lib) == 'tex'
        seen = set()
        for e in journal.collect(lib):
            name = f'{e["date"] or "undated"} {journal.safe_name(e["name"])}'
            k = 2
            while name in seen:
                name = f'{e["date"] or "undated"} {journal.safe_name(e["name"])} ({k})'; k += 1
            seen.add(name)
            f = os.path.join(os.path.expanduser(jd), name + ('.tex' if tex else '.md'))
            body = open(f, encoding='utf-8').read() if os.path.exists(f) else ''
            t = e['text'] or (e['areas'][0][1] if e['areas'] else '')
            # la prima riga di testo (una figura diventa un'immagine nel file, non parole)
            line = next((l.strip() for l in t.splitlines() if l.strip() and not journal.FIG.match(l)), '')
            # le parole della prima riga, in fila: pandoc cambia la forma (titoli, trattini, virgolette), non le parole
            words = lambda x: ' ' + ' '.join(re.findall(r'[^\W_]+', x)) + ' '
            first = words(line).strip()
            # i comandi di LaTeX (\ldots, \textquotesingle...) non sono parole del testo
            plain = re.sub(r'\\[a-zA-Z]+\*?(\{\})?', ' ', body) if tex else body
            if not body or (first and words(first) not in words(plain)):
                add('journal out of date', e['name'], f)
    return problems


# ---------------------------------------------------------------- i file dentro la libreria
# Il passaggio: originals/, cut/ e failed/ entrano nel pacchetto della libreria (<radice>/Library.DocuLib, un file
# solo nel Finder); PNG e TIFF diventano JPEG XL senza perdita, ognuno controllato pixel per pixel prima di
# lasciare il file di prima. Fuori resta solo l'inbox. Il file di prima non si cancella: va in
# studio-data/replaced/switch-<ora>/, finche' non si decide di toglierlo. Prima il piano (niente cambia), poi il passaggio.

SWITCH_TOPS = ('originals', 'cut', 'failed')


def switch_plan(lib):
    pkg = os.path.join(core.ROOT, core.sc.PACKAGE)
    out = {'packed': core.sc.PACKED, 'package': pkg, 'tools': core.sc.jxl_tools(), 'exiftool': bool(core.tool('exiftool')),
           'tops': {}, 'files': 0, 'bytes': 0, 'convert': 0, 'convert_bytes': 0, 'keep': 0, 'keep_bytes': 0, 'links': 0}
    if core.sc.PACKED:
        return out
    for top in SWITCH_TOPS:
        d = os.path.join(core.ROOT, top)
        t = {'files': 0, 'bytes': 0}
        for base, dirs, fs in os.walk(d):
            dirs[:] = [x for x in dirs if not x.startswith('.')]
            for f in fs:
                p = os.path.join(base, f)
                if f.startswith('.'):
                    continue
                if os.path.islink(p):
                    out['links'] += 1; continue
                n = os.path.getsize(p)
                t['files'] += 1; t['bytes'] += n
                if os.path.splitext(f)[1].lower() in ('.png', '.tif', '.tiff'):
                    out['convert'] += 1; out['convert_bytes'] += n
                else:
                    out['keep'] += 1; out['keep_bytes'] += n
        out['tops'][top] = t
        out['files'] += t['files']; out['bytes'] += t['bytes']
    # meta' circa per i PNG delle scansioni (misurato), un TIFF senza compressione ancora meno; il resto uguale
    out['estimate_bytes'] = int(out['convert_bytes'] * 0.5) + out['keep_bytes']
    return out


def switch_storage(lib, progress=None, log=print):
    if core.sc.PACKED:
        raise RuntimeError('the files are already inside the library')
    if not core.sc.jxl_tools():
        raise RuntimeError('JPEG XL tools missing (brew install jpeg-xl)')
    plan = switch_plan(lib)
    root, pkg = core.ROOT, os.path.realpath(os.path.join(core.ROOT, core.sc.PACKAGE))
    stamp = time.strftime('%Y%m%d-%H%M%S')
    aside = os.path.join(core.DATA, 'replaced', f'switch-{stamp}')
    lib.snapshot('before the files move into the library')
    lib.log('switch', 'library', lib.meta('uuid'), 'start', files=plan['files'], bytes=plan['bytes'])
    moved, links, done_map = [], [], {}
    stage = os.path.join(pkg, '.moving')                 # dentro il pacchetto, finche' non e' tutto al suo posto
    with core.agent_lock(), files_lock:
        # 1. ogni file nel pacchetto (stesso disco: si sposta il nome, niente copia); il catalogo segue
        for top in SWITCH_TOPS:
            d = os.path.join(root, top)
            for base, dirs, fs in os.walk(d):
                dirs[:] = [x for x in dirs if not x.startswith('.')]
                for f in sorted(fs):
                    p = os.path.join(base, f)
                    rel = os.path.relpath(p, root)
                    if f.startswith('.'):
                        continue
                    if os.path.islink(p):
                        links.append((rel, os.path.realpath(p))); continue
                    dst = os.path.join(stage, rel)
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    os.rename(p, dst)
                    moved.append((rel, os.path.realpath(p), dst))
        final = lambda rel: os.path.join(pkg, rel)
        for rel, old, dst in moved:
            lib.db.execute('UPDATE asset SET path = ? WHERE path = ?', (final(rel), old))
            lib.db.execute('UPDATE cut SET path = ? WHERE path = ?', (final(rel), old))
        for t in lib.db.execute('SELECT id, files FROM trash').fetchall():
            fl = json.loads(t['files'])
            for f in fl:
                for top in SWITCH_TOPS:
                    if f['from'].startswith(os.path.join(root, top) + os.sep):
                        f['from'] = os.path.join(pkg, os.path.relpath(f['from'], root))
            lib.db.execute('UPDATE trash SET files = ? WHERE id = ?', (json.dumps(fl), t['id']))
        lib.db.commit()
        for top in SWITCH_TOPS:
            src = os.path.join(stage, top)
            os.makedirs(src, exist_ok=True)
            os.rename(src, os.path.join(pkg, top))
        os.rmdir(stage) if os.path.isdir(stage) and not os.listdir(stage) else None
        # 2. le cartelle di prima, vuote, se ne vanno (un .DS_Store non le tiene in vita)
        for top in SWITCH_TOPS:
            d = os.path.join(root, top)
            for base, dirs, fs in sorted(os.walk(d, topdown=False), key=lambda x: -len(x[0])):
                for f in fs:
                    if f == '.DS_Store' or os.path.islink(os.path.join(base, f)):
                        os.remove(os.path.join(base, f))
                try:
                    os.rmdir(base)
                except OSError:
                    pass
        core.set_root(root)                              # ora i nomi relativi portano dentro il pacchetto
        core.save_settings({'export_format': 'jxl'})     # i tagli nuovi come gli altri: JPEG XL senza perdita
        # 3. failed/: i collegamenti puntano ai file nel pacchetto
        for rel, target in links:
            t = target
            for top in SWITCH_TOPS:
                if target.startswith(os.path.join(root, top) + os.sep):
                    t = os.path.join(pkg, os.path.relpath(target, root))
            lp = os.path.join(pkg, rel)
            os.makedirs(os.path.dirname(lp), exist_ok=True)
            if not os.path.lexists(lp):
                os.symlink(t, lp)
    # 4. PNG e TIFF in JPEG XL senza perdita, uno alla volta (si puo' interrompere: cio' che e' fatto resta fatto)
    todo = [(rel, final(rel)) for rel, _, _ in moved if os.path.splitext(rel)[1].lower() in ('.png', '.tif', '.tiff')]
    saved = conv = 0
    for i, (rel, p) in enumerate(todo):
        if progress:
            progress(i / max(1, len(todo)), f'{i + 1}/{len(todo)} {os.path.basename(p)}')
        r = pack_file(lib, p, aside, done_map)
        if r:
            conv += 1; saved += r
        else:
            log(f'kept as it is: {rel}')
    _rewrite_done(done_map)
    lib.log('switch', 'library', lib.meta('uuid'), files=len(moved), converted=conv, saved_bytes=saved, kept_aside=aside)
    log(f'{len(moved)} files now inside {os.path.basename(pkg)}; {conv} turned into lossless JPEG XL, '
        f'{saved >> 20} MB less. The files as they were are kept in {aside} until you remove them.')
    schedule_journal()
    return {'files': len(moved), 'converted': conv, 'saved_bytes': saved, 'aside': aside}


def pack_file(lib, p, aside, done_map=None):
    # un file del pacchetto in JPEG XL: il catalogo, le registrazioni e done.tsv seguono. Ritorna i byte risparmiati
    from .db import sha256 as _sha
    with files_lock:
        j = core.sc.pack(p)
        if not j:
            return 0
        old_sha, old_size = _sha(p), os.path.getsize(p)
        dst = core.sc.unique(os.path.join(aside, core.relpath(p)))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        os.rename(p, dst)                                # il file di prima, da parte (non cancellato)
        new_sha, new_size = _sha(j), os.path.getsize(j)
        a = lib.db.execute('SELECT id, uuid FROM asset WHERE path = ?', (os.path.realpath(p),)).fetchone()
        if a:
            lib.db.execute("UPDATE asset SET path = ?, sha256 = ?, size = ?, mime = 'image/jxl', file_mtime = ?, original_name = ? WHERE id = ?",
                           (os.path.realpath(j), new_sha, new_size, now(), os.path.basename(j), a['id']))
            lib.log('convert', 'asset', a['uuid'], old_sha256=old_sha, new_sha256=new_sha, to='lossless JPEG XL, same pixels', kept=dst)
        lib.db.execute("UPDATE cut SET path = ?, sha256 = ?, format = 'jxl' WHERE path = ?", (os.path.realpath(j), new_sha, os.path.realpath(p)))
        lib.db.execute('UPDATE capture SET sha256 = ? WHERE sha256 = ?', (new_sha, old_sha))
        lib.db.commit()
        rel = core.relpath(j)
        if rel.startswith('originals/') and done_map is not None:
            done_map[core.relpath(p)[len('originals/'):]] = rel[len('originals/'):]
        return old_size - new_size


def _rewrite_done(done_map):
    # done.tsv segue i file (nome nuovo, misura nuova; l'ora del file resta quella di prima)
    if not done_map or not os.path.exists(core.sc.DONE):
        return
    lines = []
    for line in open(core.sc.DONE):
        p = line.rstrip('\n').split('\t')
        if len(p) >= 4 and p[0] in done_map:
            q = os.path.join(core.sc.ORIG, done_map[p[0]])
            if os.path.exists(q):
                st = os.stat(q)
                p = [done_map[p[0]], str(st.st_size), str(int(st.st_mtime))] + p[3:]
        lines.append('\t'.join(p) + '\n')
    tmp = core.sc.DONE + '.part'
    open(tmp, 'w').writelines(lines)
    os.replace(tmp, core.sc.DONE)

