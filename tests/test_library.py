# la libreria (catalogo SQLite): import senza doppioni, fissita', zone e testo con le versioni,
# ricerca, sidecar piccoli, copie del catalogo
import os, glob, json, time, unittest
import numpy as np, cv2
from helpers import scratch_root, remove_root, fake_scan
from studio.library.db import Library


class LibraryTest(unittest.TestCase):
    def setUp(self):
        self.dir = scratch_root()
        self.lib = Library(os.path.join(self.dir, 'Test'), create=True)
        self.scan = fake_scan(os.path.join(self.dir, 'inbox', 'notebook 1.png'))

    def tearDown(self):
        remove_root(self.dir)

    def test_import_dedup_and_fixity(self):
        a, new = self.lib.add_asset(self.scan)
        self.assertTrue(new)
        a2, new2 = self.lib.add_asset(self.scan)
        self.assertEqual((a2, new2), (a, False))                 # stessi byte: un file solo
        row = self.lib.db.execute('SELECT * FROM asset WHERE id = ?', (a,)).fetchone()
        self.assertTrue(os.path.exists(self.lib.asset_path(row)))
        self.assertEqual(self.lib.check_fixity(), [])
        with open(self.lib.asset_path(row), 'r+b') as f:         # un bit cambiato su disco
            f.seek(200); b = f.read(1); f.seek(200); f.write(bytes([b[0] ^ 1]))
        self.assertEqual(self.lib.check_fixity(), [row['uuid']])

    def test_regions_readings_corrections_search(self):
        a, _ = self.lib.add_asset(self.scan)
        it = self.lib.new_item('Notebook page', batch='notebook', assets=[a])
        sheet = self.lib.add_region(it, a, 'sheet', {'poly': [[10, 10], [500, 10], [500, 700], [10, 700]]}, color='#3399ff')
        area = self.lib.add_region(it, a, 'text', {'box': [20, 20, 300, 120]}, parent_id=sheet)
        r = self.lib.add_reading(a, 'ollama', 'Il tavolo in cui si formano combinazioni', region_id=area, model='glm-ocr')
        self.assertEqual(self.lib.search('combinazioni')[0]['title'], 'Notebook page')
        v = self.lib.correct(r, 'Il tavolo in cui si formano le combinazioni di oggetti')
        self.assertEqual(v, 1)
        cur = self.lib.db.execute('SELECT plain, corrected_version FROM current_text WHERE reading_id = ?', (r,)).fetchone()
        self.assertEqual((cur['plain'], cur['corrected_version']), ('Il tavolo in cui si formano le combinazioni di oggetti', 1))
        self.assertTrue(self.lib.search('oggetti'))
        # la lettura del motore resta com'era
        self.assertEqual(self.lib.db.execute('SELECT plain FROM reading WHERE id = ?', (r,)).fetchone()[0], 'Il tavolo in cui si formano combinazioni')

    def test_sidecar_is_small_and_complete(self):
        a, _ = self.lib.add_asset(self.scan)
        it = self.lib.new_item('Page', assets=[a])
        self.lib.add_region(it, a, 'sheet', {'box': [0, 0, 100, 100]})
        row = self.lib.db.execute('SELECT * FROM asset WHERE id = ?', (a,)).fetchone()
        side = self.lib.asset_path(row) + '.json'
        data = json.load(open(side))
        self.assertEqual(data['asset']['sha256'], row['sha256'])
        self.assertEqual(len(data['regions']), 1)
        self.assertLess(os.path.getsize(side), os.path.getsize(self.lib.asset_path(row)) / 100)

    def test_reopen_snapshots(self):
        path = self.lib.path
        Library(path)
        snaps = os.listdir(os.path.join(path, 'snapshots'))
        self.assertTrue(any(s.endswith('-open.sqlite') for s in snaps))

    def test_fast_with_many_items(self):
        # 20 000 oggetti con testo: inserimento e ricerca restano veloci
        db = self.lib.db
        t = time.time()
        with db:
            for i in range(20000):
                db.execute("INSERT INTO item (uuid, title, created_at, modified_at) VALUES (?, ?, 'x', 'x')", (f'u{i}', f'page {i}'))
                db.execute('INSERT INTO search (item_uuid, title, notes, labels, text) VALUES (?, ?, "", "", ?)',
                           (f'u{i}', f'page {i}', f'note number {i} about drawings' + (' guitar' if i % 997 == 0 else '')))
        insert = time.time() - t
        t = time.time()
        hits = self.lib.search('guitar')
        q = time.time() - t
        self.assertEqual(len(hits), 21)
        self.assertLess(q, 0.1)
        self.assertLess(insert, 10)


if __name__ == '__main__':
    unittest.main()


class BridgeTest(unittest.TestCase):
    # la cartella delle scansioni di oggi entra nella libreria; una copia ritoccata torna come versione nuova
    def setUp(self):
        from helpers import run_agent
        from studio import core
        self.root = scratch_root()
        fake_scan(os.path.join(self.root, 'inbox', 'card 1.png'),
                  sheets=[(0.3, 0.5, 80, 200, 0, (250, 250, 248)), (0.73, 0.5, 85, 200, 1, (225, 235, 250))])
        run_agent(self.root)
        core.set_root(self.root)
        self.rel = 'originals/card/card 1.png'
        st, _ = core.detect(self.rel, 'auto')
        st['sheets'][0]['ocr'] = 'hello sketchbook'
        core.save_state(st)

    def tearDown(self):
        from studio.library import bridge
        bridge._lib = None
        remove_root(self.root)

    def test_import_links_old_cuts_by_name_and_flags_the_old_ones(self):
        # tagli di prima della libreria: i nomi non dicono sempre di quale parte sono (le lettere si spostano) e
        # in master girare un taglio girava solo il file. L'import guarda i pixel: ogni file alla sua parte, e la
        # parte prende la rotazione che il file ha avuto
        import shutil, numpy as np, cv2
        from studio import core
        from studio.library import bridge
        d = os.path.join(self.root, 'cut', 'card')
        a, b = os.path.join(d, 'card 1 a.png'), os.path.join(d, 'card 1 b.png')
        tmp = os.path.join(d, 'tmp.png')
        shutil.move(a, tmp); shutil.move(b, a); shutil.move(tmp, b)            # i nomi scambiati
        img = cv2.imread(a, cv2.IMREAD_UNCHANGED)
        cv2.imwrite(a, np.rot90(img, 2).copy())                               # e uno girato di 180 a mano
        lib = bridge.library()
        bridge.import_root(lib)
        ids = {os.path.basename(r['path']): (json.loads(r['source'])['studio_id'], r['rotation']) for r in lib.db.execute(
            'SELECT c.path, g.source, g.rotation FROM cut c JOIN region g ON g.id = c.region_id')}
        st = core.load_state(self.rel)
        first, second = st['sheets'][0]['id'], st['sheets'][1]['id']
        # il nome viene dalla parte: i due file scambiati restano ai nomi, segnati come vecchi; rifatti, tutto torna
        self.assertEqual(ids['card 1 a.png'], (first, 0))
        self.assertEqual(ids['card 1 b.png'], (second, 0))
        old = [p for p in bridge.check(lib, deep=True) if p['kind'] == 'cut older than its part']
        self.assertEqual(sorted(p['part'] for p in old), sorted([first, second]))
        bridge.recut_now(self.rel, {p['part'] for p in old})
        self.assertEqual([p for p in bridge.check(lib, deep=True) if p['kind'] != 'cut text differs from its part'], [])

    def test_old_cut_without_a_letter_is_linked_and_retired(self):
        # vendrdro 7, 11 nov: "<nome>.png" dell'agente (un foglio solo), poi la scansione con piu' parti tagliata
        # dallo studio: il file di prima restava accanto ai nuovi, legato a nessuno. Ora va alla parte di cui ha
        # i pixel, il controllo lo segna e Ricontrolla lo manda nella storia
        import shutil
        from studio.library import bridge
        d = os.path.join(self.root, 'cut', 'card')
        shutil.copy2(os.path.join(d, 'card 1 b.png'), os.path.join(d, 'card 1.png'))
        lib = bridge.library()
        bridge.import_root(lib)
        r = lib.db.execute("SELECT region_id FROM cut WHERE path LIKE '%/card 1.png'").fetchone()
        self.assertIsNotNone(r and r[0], 'the old file is linked to the part it shows')
        found = [p for p in bridge.check(lib) if p['kind'] == 'more than one cut of a part in place']
        self.assertEqual(len(found), 1)
        bridge.recut_now(found[0]['rel'], {found[0]['part']})
        self.assertFalse(os.path.exists(os.path.join(d, 'card 1.png')))
        self.assertTrue(glob.glob(os.path.join(self.root, '.scancut', 'studio-data', 'replaced', '*', 'cut', 'card', 'card 1.png')))
        self.assertEqual([p for p in bridge.check(lib, deep=True) if p['kind'] != 'cut text differs from its part'], [])

    def test_import_takes_the_turn_of_a_turned_cut(self):
        # in master girare un taglio girava solo il file: la parte prende quella rotazione, il file resta com'e'
        import numpy as np, cv2
        from studio import core
        from studio.library import bridge
        b = os.path.join(self.root, 'cut', 'card', 'card 1 b.png')
        before = open(b, 'rb').read()
        cv2.imwrite(b, np.rot90(cv2.imread(b, cv2.IMREAD_UNCHANGED), -1).copy())     # 90 gradi in senso orario
        turned = open(b, 'rb').read()
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        self.assertEqual(st['sheets'][1]['rot'], 90)
        self.assertEqual(open(b, 'rb').read(), turned)
        self.assertNotEqual(turned, before)
        self.assertEqual([p for p in bridge.check(lib, deep=True) if p['kind'] != 'cut text differs from its part'], [])

    def test_import_and_edit(self):
        from studio.library import bridge
        from PIL import Image
        lib = bridge.library()
        r = bridge.import_root(lib)
        self.assertEqual(r, {'files': 1, 'new_items': 0})          # gia' entrata quando e' stata rilevata la prima volta
        self.assertEqual(bridge.import_root(lib)['new_items'], 0)          # di nuovo: niente doppioni
        items = bridge.item_list(lib)
        self.assertEqual(len(items), 1)
        self.assertEqual((items[0]['regions'], items[0]['texts']), (2, 1))
        self.assertEqual(bridge.item_list(lib, 'sketchbook')[0]['uuid'], items[0]['uuid'])
        # una copia di lavoro "salvata da Affinity": versione nuova, legata all'originale, originale intatto
        d = bridge.item_detail(lib, items[0]['uuid'])
        a = d['assets'][0]
        work = os.path.join(self.root, 'work.png')
        im = Image.open(lib.asset_path(a)).convert('RGB'); im.putpixel((5, 5), (255, 0, 0)); im.save(work)
        before = open(lib.asset_path(a), 'rb').read()
        aid = bridge.take_edit(lib, work, {'asset': a['id'], 'item': d['item']['id'], 'app': 'Affinity', 'sha': a['sha256']})
        row = lib.db.execute('SELECT * FROM asset WHERE id = ?', (aid,)).fetchone()
        self.assertEqual((row['derived_from'], row['made_with'], row['storage']), (a['id'], 'Affinity', 'managed'))
        self.assertEqual(open(lib.asset_path(a), 'rb').read(), before)
        roles = [x['role'] for x in bridge.item_detail(lib, items[0]['uuid'])['assets']]
        self.assertEqual(roles, ['view', 'cutout', 'cutout', 'edit'])         # i ritagli gia' fatti dall'agente entrano anche loro

    def test_live_sync_and_export(self):
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        uuid = bridge.item_list(lib)[0]['uuid']
        # un ritocco e un testo corretto nello studio
        st = core.load_state(self.rel)
        st['sheets'][0]['label'] = 'cat'
        st['sheets'][0]['ocr'] = 'hello sketchbook, corrected'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        d = bridge.item_detail(lib, uuid)
        g = d['regions'][0]
        self.assertEqual((g['label'], g['text']['plain'], g['text']['corrected_version']), ('cat', 'hello sketchbook, corrected', 1))
        # export: i ritagli entrano come file dell'oggetto, legati all'originale
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        d = bridge.item_detail(lib, uuid)
        cuts = [a for a in d['assets'] if a['role'] == 'cutout']
        self.assertEqual(len(cuts), 2)
        self.assertTrue(all(a['derived_from'] == d['assets'][0]['id'] for a in cuts))
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM cut').fetchone()[0], 2)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))      # di nuovo: niente doppioni
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM cut').fetchone()[0], 2)

    def test_cutout_text_follows_library(self):
        import subprocess, shutil, numpy as np
        from PIL import Image
        from studio.library import bridge
        from studio.library.db import sha256
        from studio import core
        if not shutil.which('exiftool'):
            self.skipTest('exiftool not installed')
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'POOL LOVER\nsecond line'                # riletto dopo l'export
        core.save_state(st)
        bridge.sync_rel(self.rel)
        e = lib.db.execute('SELECT e.path, e.sha256, r.uuid FROM cut e JOIN region r ON r.id = e.region_id '
                           "WHERE json_extract(r.source, '$.studio_id') = ?", (st['sheets'][0]['id'],)).fetchone()
        out = subprocess.run(['exiftool', '-s3', '-XMP-dc:Description', '-XMP-dc:Identifier', e['path']], capture_output=True, text=True).stdout
        self.assertIn('POOL LOVER', out)
        self.assertIn('second line', out)                               # a capo conservati
        self.assertIn(f'region={e["uuid"]}', out)                       # il file punta alla sua zona
        self.assertEqual(sha256(e['path']), e['sha256'])                # il catalogo sa il checksum nuovo
        cut = core.cut_sheet(self.rel, st['sheets'][0])[0]
        self.assertTrue(np.array_equal(np.asarray(Image.open(e['path'])), cut))   # pixel identici
        ev = lib.db.execute("SELECT detail FROM event WHERE type = 'metadata' ORDER BY id DESC LIMIT 1").fetchone()
        self.assertIn('text changed after export', ev[0])

    def test_cutout_name_matching(self):
        # "card 12.png" non e' un ritaglio di "card 1": solo "card 1.png" e "card 1 a.png", "card 1 b.png"
        import re
        stem = 'card 1'
        pat = re.compile(re.escape(stem) + r'( [a-z])?')
        self.assertTrue(pat.fullmatch('card 1') and pat.fullmatch('card 1 b'))
        self.assertFalse(pat.fullmatch('card 12') or pat.fullmatch('card 1 ab') or pat.fullmatch('card 6'))

    def test_correction_from_cutout_goes_everywhere(self):
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        cut = [n for sid, n in core.out_names(self.rel) if sid == core.load_state(self.rel)['sheets'][0]['id']][0]
        t = bridge.texts_for_rel(lib, core.relpath(cut))
        self.assertEqual([x['plain'] for x in t], ['hello sketchbook'])      # il ritaglio vede il testo della sua zona
        bridge.correct_text(lib, t[0]['reading'], 'hello, sketchbook!')
        self.assertEqual(bridge.texts_for_rel(lib, core.relpath(cut))[0]['plain'], 'hello, sketchbook!')
        self.assertEqual(core.load_state(self.rel)['sheets'][0]['ocr'], 'hello, sketchbook!')   # anche sulla scansione

    def test_secondary_areas(self):
        # un'area letta dentro un foglio: zona figlia nella libreria, con il suo testo; il ritaglio del foglio punta a entrambi
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['areas'] = [{'id': 'a1', 'box': [40, 60, 200, 120], 'text': 'small note', 'reader': 'GLM-OCR'}]
        core.save_state(st)
        bridge.sync_rel(self.rel)
        rows = lib.db.execute("SELECT r.kind, p.kind AS parent FROM region r JOIN region p ON p.id = r.parent_id").fetchall()
        self.assertEqual([tuple(r) for r in rows], [('text', 'sheet')])
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        cut = [n for sid, n in core.out_names(self.rel) if sid == st['sheets'][0]['id']][0]
        texts = sorted(t['plain'] for t in bridge.texts_for_rel(lib, core.relpath(cut)))
        self.assertEqual(texts, ['hello sketchbook', 'small note'])
        st['sheets'][0]['areas'][0]['text'] = 'small note, fixed'          # corretta nello studio
        core.save_state(st)
        bridge.sync_rel(self.rel)
        self.assertIn('small note, fixed', [t['plain'] for t in bridge.texts_for_rel(lib, core.relpath(cut))])

    def test_top_search_finds_strip_text_and_its_cut(self):
        # la casella di ricerca in alto: anche il testo di un'area dentro una parte, e il risultato porta al taglio
        from studio.library import bridge
        from studio import core, help as helpdocs
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        first = st['sheets'][0]['id']
        st['sheets'][0]['areas'] = [{'id': 'a1', 'box': [40, 60, 200, 120], 'text': 'ricetta della nonna', 'reader': 'GLM-OCR'}]
        core.save_state(st)
        bridge.sync_rel(self.rel)
        cut = core.relpath([n for sid, n in core.out_names(self.rel) if sid == first][0])
        # prima del taglio dallo studio: il taglio dell'agente, per parte
        hits = helpdocs.search('nonna ricetta')['text']
        self.assertEqual([(h['rel'], h['sheet'], h['cut']) for h in hits], [(self.rel, first, cut)])
        self.assertTrue(hits[0]['area'].startswith('text'))                 # l'area, non la parte intera
        self.assertIn('ricetta della nonna', hits[0]['snippet'])
        # il testo della parte intera si trova come prima, con il suo taglio
        self.assertEqual([h['cut'] for h in helpdocs.search('sketchbook')['text']], [cut])
        # dopo il taglio dallo studio il testo e' nei metadati del file: lo stesso taglio
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        self.assertEqual([h['cut'] for h in helpdocs.search('nonna')['text']], [cut])
        self.assertEqual(helpdocs.search('zzz nonna')['text'], [])

    def test_rotation_is_one_thing(self):
        import numpy as np
        from PIL import Image
        from studio.library import bridge
        from studio.library.db import sha256
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        sid = core.load_state(self.rel)['sheets'][0]['id']
        cut = [n for s, n in core.out_names(self.rel) if s == sid][0]
        w0, h0 = Image.open(cut).size
        # 1) girato il ritaglio: la zona e il foglio dello studio girano con lui
        bridge.on_cutouts_rotated(core.rotate_files([core.relpath(cut)], 90, log=lambda m: None), 90)
        reg = lib.db.execute("SELECT rotation FROM region WHERE json_extract(source, '$.studio_id') = ?", (sid,)).fetchone()
        self.assertEqual(reg['rotation'], 90)
        self.assertEqual(core.load_state(self.rel)['sheets'][0]['rot'], 90)
        a = lib.db.execute('SELECT * FROM asset WHERE path = ?', (cut,)).fetchone()
        self.assertEqual((a['width'], a['height'], a['sha256']), (h0, w0, sha256(cut)))
        self.assertEqual([w['status'] for w in core.export(self.rel, log=lambda m: None) if w['id'] == sid], ['identical'])
        # 2) girato il foglio nello studio: il ritaglio gia' fatto gira con lui
        st = core.load_state(self.rel); st['sheets'][0]['rot'] = 180; core.save_state(st)
        bridge.sync_rel(self.rel)
        self.assertTrue(np.array_equal(np.asarray(Image.open(cut)), core.cut_sheet(self.rel, st['sheets'][0])[0]))
        self.assertEqual(lib.db.execute('SELECT sha256 FROM asset WHERE path = ?', (cut,)).fetchone()[0], sha256(cut))

    def test_cut_follows_its_part(self):
        # cambia la zona gia' tagliata: il taglio si rifa' uguale alla zona; i file di prima restano nella storia
        import numpy as np
        from PIL import Image
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        st = core.load_state(self.rel)
        a, b = st['sheets'][0], st['sheets'][1]
        x0, y0 = min(p[0] for p in a['poly']), min(p[1] for p in a['poly'])
        a['ops'].append({'op': 'sub', 'kind': 'poly', 'pts': [[x0 - 5, y0 - 5], [x0 + 60, y0 - 5], [x0 + 60, y0 + 60], [x0 - 5, y0 + 60]]})
        b['on'] = False                                                    # tolta dal taglio
        core.save_state(st)
        bridge.sync_rel(self.rel)
        bridge._recut_timers.pop(self.rel).cancel()                        # nel test: subito, non fra 2.5 s
        bridge.recut(self.rel)
        out = dict(core.out_names(self.rel))
        self.assertTrue(np.array_equal(np.asarray(Image.open(out[a['id']])), core.cut_sheet(self.rel, a)[0]))   # uguale alla zona
        self.assertNotIn(b['id'], out)
        kept = [os.path.join(dp, f) for dp, _, fs in os.walk(os.path.join(core.DATA, 'replaced')) for f in fs]
        self.assertGreaterEqual(len(kept), 2)                              # il vecchio taglio di a e quello di b: nella storia
        self.assertEqual(len([x for x in os.listdir(os.path.dirname(out[a['id']]))]), 1)     # nella cartella: solo il taglio attuale
        self.assertTrue(lib.db.execute("SELECT 1 FROM event WHERE type = 'superseded'").fetchone())

    def test_series_is_data(self):
        # la serie e' una cosa nel catalogo; un file fuori dalle cartelle non ne ha una (niente nomi indovinati)
        import shutil
        from studio.library import bridge
        from studio import core
        fake_scan(os.path.join(core.ROOT, 'originals', 'IMG_1234.png'), seed=7)
        lib = bridge.library()
        bridge.import_root(lib)
        series = {x['name']: x['items'] for x in bridge.series_list(lib)}
        self.assertEqual(series, {'card': 1, None: 1})
        self.assertEqual(lib.db.execute("SELECT COUNT(*) FROM series WHERE name = 'IMG'").fetchone()[0], 0)

    def test_journal_latex(self):
        # LaTeX: un documento semplice per taglio (si compila da solo, pandoc lo legge), journal.tex li raccoglie
        from studio.library import bridge, journal
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = '# Title\n- one & two\n50% of $5_x'
        st['sheets'][1]['ocr'] = 'second sheet'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        d = os.path.join(self.root, 'journal')
        r = journal.write(lib, d, 'tex')
        self.assertEqual(r['files'], 2)                                          # una per parte, non una per fonte
        names = sorted(f for f in os.listdir(d) if f != 'journal.tex')
        tex = open(os.path.join(d, names[0])).read()
        self.assertIn(r'\documentclass', tex)
        self.assertIn(r'\section*{', tex)
        self.assertRegex(tex, r'\\item\s+one \\& two')
        self.assertIn(r'50\% of', tex)
        self.assertNotIn(r'\scanstudio', tex)                                    # solo comandi standard
        self.assertIn('docmute', open(os.path.join(d, 'journal.tex')).read())

    def test_a_reading_is_kept_whole_and_rendered(self):
        # il testo si tiene com'e' (HTML compreso) e l'uscita intera del lettore in raw; il diario lo rende:
        # tabelle con celle unite (LaTeX e Markdown a griglia), apici; una correzione si tiene com'e' scritta
        from studio.library import bridge, journal, textfmt
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        html = 'Here x<sup>2</sup>:\n<table><tr><th colspan="2">AB</th></tr><tr><td>x<br>y</td><td>z</td></tr></table>'
        textfmt.remember(html, '{"reader": "mlx:test", "boxes": [[1, 2, 3, 4]]}')
        st = core.load_state(self.rel)
        st['sheets'][1]['ocr'] = html                                            # un foglio non ancora letto
        core.save_state(st)
        bridge.sync_rel(self.rel)
        r = lib.db.execute("SELECT r.* FROM reading r JOIN current_text t ON t.reading_id = r.id WHERE t.plain = ?", (html,)).fetchone()
        self.assertEqual(r['plain'], html)                                        # niente convertito
        self.assertIn('"boxes"', r['raw'])                                        # tutta l'uscita
        # la stessa lettura rifatta da un lettore che da' anche l'uscita intera: niente doppione, l'uscita si tiene
        lib.db.execute('UPDATE reading SET raw = NULL WHERE id = ?', (r['id'],)); lib.db.commit()
        textfmt.remember(html, '{"again": true}')
        a = lib.db.execute('SELECT * FROM asset WHERE id = ?', (r['asset_id'],)).fetchone()
        n0 = lib.db.execute('SELECT COUNT(*) FROM reading').fetchone()[0]
        bridge.attach_doc_text(lib, a, html) if not r['region_id'] else bridge._keep_raw(lib, r['id'], html)
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM reading').fetchone()[0], n0)
        self.assertIn('again', lib.db.execute('SELECT raw FROM reading WHERE id = ?', (r['id'],)).fetchone()[0])
        n = lib.db.execute('SELECT COUNT(*) FROM correction').fetchone()[0]
        core.save_state(core.load_state(self.rel) | {'sheets': st['sheets']})
        bridge.sync_rel(self.rel)
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM correction').fetchone()[0], n)     # lo stesso testo: niente
        d = os.path.join(self.root, 'journal')
        journal.write(lib, d, 'tex')
        tex = ''.join(open(os.path.join(d, f)).read() for f in os.listdir(d) if f != 'journal.tex' and f.endswith('.tex'))
        self.assertNotIn('textless', tex)
        self.assertIn(r'\multicolumn{2}', tex)
        self.assertIn(r'\textsuperscript{2}', tex)
        md = journal.md_text(html)
        self.assertIn('+===', md)                                                  # griglia di pandoc: tiene le celle unite
        self.assertIn('x^2^', md)
        lib.correct(r['id'], 'a<br>b <u>c</u>')
        self.assertEqual(lib.db.execute('SELECT plain FROM correction ORDER BY id DESC LIMIT 1').fetchone()[0], 'a<br>b <u>c</u>')

    def test_an_area_read_on_a_cut_belongs_to_its_part(self):
        # un riquadro letto su un taglio e' un'area della parte, sulla scansione nel punto giusto (anche girato);
        # torna sul taglio dove era, si toglie da li', e una zona rimasta sciolta su un taglio passa alla parte
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][1]['rot'] = 90                                               # il taglio girato
        core.save_state(st)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        sid = st['sheets'][1]['id']
        cut = core.relpath(lib.db.execute("SELECT x.path FROM cut x JOIN region r ON r.id = x.region_id WHERE json_extract(r.source, '$.studio_id') = ? "
                                          'ORDER BY x.id DESC LIMIT 1', (sid,)).fetchone()[0])
        rgba = core.cut_sheet(self.rel, core.load_state(self.rel)['sheets'][1])[0]
        H, W = rgba.shape[:2]
        box = [W // 4, H // 4, W // 2, H // 2]
        r = bridge.area_from_cut(lib, cut, box, 'on the cut')
        self.assertEqual(r['rel'], self.rel)
        sh = next(x for x in core.load_state(self.rel)['sheets'] if x['id'] == sid)
        self.assertEqual([a['text'] for a in sh['areas']], ['on the cut'])            # un'area della parte
        fr = core.cut_frame(self.rel, sh)
        back = core.scan_box_to_cut(fr, sh['areas'][0]['box'])
        self.assertTrue(all(abs(a - b) <= 6 for a, b in zip(back, box)), (back, box))     # un foglio storto: il riquadro dritto che lo contiene
        t = [x for x in bridge.texts_for_rel(lib, cut) if x['plain'] == 'on the cut']
        self.assertEqual(len(t), 1)                                                  # il taglio la mostra, al suo posto
        self.assertTrue(all(abs(a - b) <= 6 for a, b in zip(t[0]["box"], box)))
        self.assertEqual(t[0]['region'], 'b·1')                                     # lo stesso nome che ha sulla scansione
        bridge.remove_area(lib, t[0]['rel'], t[0]['sid'])
        self.assertFalse([x for x in bridge.texts_for_rel(lib, cut) if x['plain'] == 'on the cut'])
        # una zona sciolta sul taglio (come prima): alla parte, con la sua lettura
        cst = core.load_state(cut)
        cst['loose'] = [{'id': 'l1', 'box': box, 'text': 'old loose'}]
        core.save_state(cst)
        self.assertEqual(bridge.areas_on_cuts_to_parts(lib), 1)
        sh = next(x for x in core.load_state(self.rel)['sheets'] if x['id'] == sid)
        self.assertIn('old loose', [a['text'] for a in sh['areas']])
        self.assertFalse(core.load_state(cut).get('loose'))
        self.assertEqual(bridge.areas_on_cuts_to_parts(lib), 0)

    def test_text_in_a_cut_keeps_its_previews(self):
        # il testo scritto nei metadati di un taglio non cambia i pixel: anteprime e misure restano, non si rifanno
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        sid = core.load_state(self.rel)['sheets'][0]['id']
        rid = lib.db.execute("SELECT id FROM region WHERE json_extract(source, '$.studio_id') = ?", (sid,)).fetchone()[0]
        cut = core.relpath(lib.db.execute('SELECT path FROM cut WHERE region_id = ? ORDER BY id DESC LIMIT 1', (rid,)).fetchone()[0])
        k0 = core.file_key(cut)
        thumb = core.preview_path(cut, 256)
        core.info(cut)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'a new text for the cut'
        core.save_state(st)
        bridge.refresh_cutout_text(lib, rid)
        if not core.tool('exiftool'):
            self.skipTest('exiftool not installed')
        k1 = core.file_key(cut)
        self.assertNotEqual(k0, k1)                                                  # il file e' cambiato (metadati)
        self.assertTrue(os.path.exists(thumb.replace(k0, k1)))                       # la miniatura c'e' gia'
        self.assertTrue(os.path.exists(core._info_path(k1)))
        self.assertEqual(core.preview_path(cut, 256), thumb.replace(k0, k1))

    def test_the_journal_keeps_every_character_of_a_reading(self):
        # pandoc non mangia i caratteri del lettore: ^ ~ @ restano (fuori dalle formule), apici e formule veri si
        # rendono, una tabella interrotta (il lettore ha finito le parole) e' ancora una tabella
        from studio.library import journal
        tex = journal.pandoc_tex(journal._with_figures('(^_^) @Bob ~ok~ x<sup>2</sup> \\( a^b \\)', 0, {}, False))
        self.assertIn(r'(\^{}\_\^{})', tex)
        self.assertIn('@Bob', tex)
        self.assertIn(r'\textasciitilde ok', tex)
        self.assertIn(r'x\textsuperscript{2}', tex)
        self.assertIn('a^b', tex)                                                  # la formula resta formula
        tex = journal.pandoc_tex('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d')
        self.assertIn('longtable', tex)
        self.assertRegex(tex, r'c & d')
        self.assertNotIn('textless', tex)
        wide = journal.pandoc_tex('<table><tr><td>' + 'on ma mama on ma mama</td><td>' * 4 + 'x</td></tr></table>')
        self.assertIn(r'\raggedright\arraybackslash}p{', wide)                     # colonne che vanno a capo nella pagina
        import subprocess                                                           # e restano tali riletto da pandoc (EasyPrint)
        back = subprocess.run(['pandoc', '-f', 'latex', '-t', 'latex'], input='\\begin{document}' + wide + '\\end{document}',
                              capture_output=True, text=True).stdout
        self.assertIn(r'\real{', back)
        self.assertNotIn('lllll', back)

    def test_import_folders_like_eagle(self):
        # una cartella scelta: le immagini nuove e ferme entrano fra le fonti; "move" le toglie quando sono al
        # sicuro, "copy" le lascia e non le riprende; un doppione non entra due volte; la radice si rifiuta
        import tempfile, shutil, time as _t
        from studio.library import bridge, imports
        from studio import core
        lib = bridge.library()
        out = tempfile.mkdtemp(prefix='scancut-import-')
        try:
            mv, cp = os.path.join(out, 'move'), os.path.join(out, 'copy')
            os.makedirs(mv); os.makedirs(cp)
            with self.assertRaises(ValueError):
                imports.set_folders(lib, [{'path': os.path.join(self.root, 'inbox')}])
            imports.set_folders(lib, [{'path': mv}, {'path': cp, 'mode': 'copy'}])
            self.assertEqual([f['mode'] for f in imports.folders(lib)], ['move', 'copy'])
            fake_scan(os.path.join(mv, 'imported 1.png'), sheets=[(0.5, 0.5, 80, 120, 0, (250, 250, 248))])
            fake_scan(os.path.join(cp, 'kept 1.png'), sheets=[(0.5, 0.5, 90, 120, 0, (240, 245, 250))])
            old = _t.time() - 60
            for f in (os.path.join(mv, 'imported 1.png'), os.path.join(cp, 'kept 1.png')):
                os.utime(f, (old, old))
            imports._sizes.clear()
            self.assertEqual(imports.run_once(lib, core.file_scans), [])               # primo giro: solo guardate
            done = imports.run_once(lib, core.file_scans)                             # ferme: entrano
            self.assertEqual(len(done), 2)
            self.assertFalse(os.path.exists(os.path.join(mv, 'imported 1.png')))        # move: via dalla cartella
            self.assertTrue(os.path.exists(os.path.join(cp, 'kept 1.png')))             # copy: resta
            self.assertTrue(os.path.exists(core.abspath('originals/imported/imported 1.png')))
            self.assertTrue(os.path.exists(core.abspath('originals/kept/kept 1.png')))
            self.assertEqual(imports.run_once(lib, core.file_scans), [])               # copy: non si riprende
            # la stessa immagine messa di nuovo in "move": riconosciuta, non entra due volte, lascia la cartella
            shutil.copy2(core.abspath('originals/imported/imported 1.png'), os.path.join(mv, 'again.png'))
            os.utime(os.path.join(mv, 'again.png'), (old, old))
            imports.run_once(lib, core.file_scans); imports.run_once(lib, core.file_scans)
            self.assertFalse(os.path.exists(os.path.join(mv, 'again.png')))
            self.assertFalse(os.path.exists(core.abspath('originals/again')))
            self.assertEqual(os.listdir(core.scanning_dir()), [])                     # niente resta a meta'
        finally:
            shutil.rmtree(out, ignore_errors=True)

    def test_a_series_is_renamed_and_removed_like_a_folder(self):
        # rinominare una serie cambia solo il nome: i file restano, una scansione nuova della stessa cartella arriva
        # ancora li'; un nome gia' preso si rifiuta; togliere la serie porta fonti e tagli nel cestino, e tornano
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        card = next(x for x in bridge.series_list(lib) if x['name'] == 'card')
        self.assertEqual(card['batch'], 'card')
        bridge.rename_series(lib, card['uuid'], '  Grey   card ')
        self.assertEqual([x['name'] for x in bridge.series_list(lib) if x['uuid'] == card['uuid']], ['Grey card'])
        self.assertTrue(os.path.exists(core.abspath(self.rel)))                       # niente si sposta
        fake_scan(core.abspath('originals/card/card 2.png'), sheets=[(0.5, 0.5, 80, 120, 0, (250, 250, 248))])
        bridge.import_root(lib)
        self.assertEqual([x['items'] for x in bridge.series_list(lib) if x['uuid'] == card['uuid']], [2])
        self.assertEqual(lib.series('card'), lib.series('Grey card'))
        lib.series('other')
        with self.assertRaises(ValueError):
            bridge.rename_series(lib, card['uuid'], 'OTHER')
        with self.assertRaises(ValueError):
            bridge.rename_series(lib, card['uuid'], 'a/b')
        n = bridge.trash_series(lib, card['uuid'])
        self.assertGreaterEqual(n, 1)
        self.assertFalse(os.path.exists(core.abspath(self.rel)))                      # nel cestino, non cancellata
        self.assertFalse([x for x in bridge.series_list(lib) if x['uuid'] == card['uuid'] and x['items']])
        for t in bridge.trash_list(lib):
            bridge.restore(lib, t['uuid'])
        self.assertTrue(os.path.exists(core.abspath(self.rel)))
        self.assertEqual([x['items'] for x in bridge.series_list(lib) if x['uuid'] == card['uuid']], [n])

    def test_the_library_keeps_its_own_settings(self):
        # lettore, cosa viaggia, cestino...: nella libreria (vanno con lei su un altro Mac); scanner e finestra restano del Mac.
        # La prima volta quelle che il Mac aveva ci passano
        import json as _j
        from studio.library import bridge
        from studio import core
        p = os.path.join(core.DATA, 'settings.json')
        _j.dump({'ocr_engine': 'ollama:glm-ocr', 'scan_res': 600}, open(p, 'w'))
        lib = bridge.library()
        self.assertEqual(core.settings()['ocr_engine'], 'ollama:glm-ocr')             # passata nella libreria
        core.save_settings({'ocr_engine': 'vision', 'trash_days': 30, 'scan_res': 1200})
        own = _j.loads(lib.db.execute("SELECT value FROM setting WHERE key = 'studio'").fetchone()[0])
        self.assertEqual((own['ocr_engine'], own['trash_days']), ('vision', 30))
        mac = _j.load(open(p))
        self.assertEqual(mac['scan_res'], 1200)                                        # del Mac
        self.assertNotIn('trash_days', mac)
        _j.dump(dict(mac, ocr_engine='mlx:other'), open(p, 'w'))                       # il Mac non la cambia piu'
        self.assertEqual(core.settings()['ocr_engine'], 'vision')

    def test_text_is_never_written_into_a_scan(self):
        # i tagli si', una scansione mai (nemmeno nei metadati): cosi' erano cambiate tre fonti
        from studio import core
        with self.assertRaises(ValueError):
            core.embed_text(core.abspath(self.rel), 'some text')
        self.assertFalse(hasattr(core, 'ocr_files'))

    def test_the_check_sees_a_journal_out_of_date(self):
        # il diario si confronta per parole (pandoc cambia la forma): un testo che il file non ha si vede ancora
        from studio.library import bridge, journal
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = '# A title — with a dash\n\nbody'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        d = os.path.join(self.root, 'journal')
        bridge.set_journal_dir(lib, d, 'tex')
        journal.write(lib, d, 'tex')
        self.assertFalse([x for x in bridge.check(lib) if x['kind'] == 'journal out of date'])
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'Something else entirely'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        self.assertTrue([x for x in bridge.check(lib) if x['kind'] == 'journal out of date'])

    def test_journal_pictures_from_the_reader(self):
        # una figura segnata dal lettore (riquadro su 0-1000 del taglio): pixel veri ritagliati dal taglio, in figures/,
        # al suo posto nel testo; il resto (tabella) passa per pandoc
        import shutil
        from PIL import Image
        from studio.library import bridge, journal
        from studio import core
        if not shutil.which('pandoc'):
            self.skipTest('pandoc')
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'sopra\n\n![image](image_1.png)100,100,900,500\n\n| a | b |\n|---|---|\n| 1 | 2 |'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        d = os.path.join(self.root, 'journal')
        journal.write(lib, d, 'tex')
        figs = os.listdir(os.path.join(d, 'figures'))
        self.assertEqual(len(figs), 1)
        tex = open(os.path.join(d, [f for f in os.listdir(d) if f.endswith('.tex') and f != 'journal.tex' and 'figures/' in open(os.path.join(d, f)).read()][0])).read()
        self.assertIn('figures/' + figs[0], tex)
        self.assertIn('longtable', tex)
        e = [x for x in journal.collect(lib) if 'image_1' in x['text']][0]
        cut = Image.open(e['cut'])
        fig = Image.open(os.path.join(d, 'figures', figs[0]))
        self.assertEqual(fig.size, (round(0.9 * cut.width) - round(0.1 * cut.width), round(0.5 * cut.height) - round(0.1 * cut.height)))
        self.assertEqual(fig.tobytes(), cut.crop((round(0.1 * cut.width), round(0.1 * cut.height), round(0.9 * cut.width), round(0.5 * cut.height))).convert(fig.mode).tobytes())
        st['sheets'][0]['ocr'] = 'sopra'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        journal.write(lib, d, 'tex')
        self.assertFalse(os.path.exists(os.path.join(d, 'figures')))           # niente figure: via anche la cartella

    def test_several_readings_of_a_part_are_kept_and_one_is_chosen(self):
        # un lettore, poi un altro: due letture, ognuna col suo nome; si riprende la prima, nessuna si perde
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        sid = st['sheets'][0]['id']
        core.save_settings({'ocr_engine': 'vision'})
        bridge.on_read_sheet(self.rel, sid, 'letto da vision')
        st = core.load_state(self.rel); st['sheets'][0]['ocr'] = 'letto da vision, corretto'; core.save_state(st); bridge.sync_rel(self.rel)
        core.save_settings({'ocr_engine': 'ollama:glm-ocr'})
        bridge.on_read_sheet(self.rel, sid, 'letto da glm')
        st = core.load_state(self.rel); st['sheets'][0]['ocr'] = 'letto da glm'; core.save_state(st); bridge.sync_rel(self.rel)
        rs = bridge.readings(lib, self.rel, sid)
        self.assertEqual([(r['model'], r['plain'], r['current']) for r in rs],
                         [('glm-ocr', 'letto da glm', True), ('vision', 'letto da vision, corretto', False), ('vision', 'hello sketchbook', False)])
        self.assertEqual(rs[1]['corrections'], 1)                                # la correzione resta con la sua lettura
        bridge.use_reading(lib, rs[1]['uuid'])
        self.assertEqual(core.load_state(self.rel)['sheets'][0]['ocr'], 'letto da vision, corretto')
        rs = bridge.readings(lib, self.rel, sid)
        self.assertEqual([r['plain'] for r in rs], ['letto da vision, corretto', 'letto da glm', 'hello sketchbook'])   # la scelta conta una volta
        self.assertTrue(rs[0]['current'] and rs[0]['chosen_again'])

    def test_an_area_follows_the_part_it_is_on_and_keeps_its_readings(self):
        # un'area sciolta che finisce su una parte diventa un testo di quel taglio, la stessa riga con le sue letture;
        # e torna sciolta se la parte va via
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        xs, ys = [p[0] for p in st['sheets'][0]['poly']], [p[1] for p in st['sheets'][0]['poly']]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        box = [round(cx - 20), round(cy - 10), round(cx + 20), round(cy + 10)]
        st['loose'] = [{'id': 'l1', 'box': box, 'text': 'scritta', 'reader': 'Apple Vision'}]
        core.save_state(st); bridge.sync_rel(self.rel)
        rid = lib.db.execute("SELECT id FROM region WHERE json_extract(source, '$.studio_loose') = 'l1'").fetchone()[0]
        lib.correct(lib.db.execute('SELECT id FROM reading WHERE region_id = ?', (rid,)).fetchone()[0], 'scritta corretta')
        # la parte la copre: lo studio la sposta (rehomeAreas) e dice da dove viene
        st = core.load_state(self.rel)
        sid = st['sheets'][0]['id']
        st['sheets'][0]['areas'] = [{'id': 'a1', 'box': box, 'text': 'scritta corretta', 'from': 'loose:l1'}]
        st['loose'] = []
        core.save_state(st); bridge.sync_rel(self.rel)
        r = lib.db.execute('SELECT id, parent_id, removed_at, json_extract(source, \'$.studio_area\') AS k FROM region WHERE id = ?', (rid,)).fetchone()
        self.assertEqual((r['k'], r['removed_at']), (f'{sid}/a1', None))
        self.assertIsNotNone(r['parent_id'])
        self.assertEqual([x['plain'] for x in bridge.region_texts(lib, r['parent_id'])][-1], 'scritta corretta')   # nel testo del taglio
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM correction WHERE reading_id IN (SELECT id FROM reading WHERE region_id = ?)', (rid,)).fetchone()[0], 1)
        st = core.load_state(self.rel)
        self.assertEqual([a['text'] for a in st['sheets'][0]['areas']], ['scritta corretta'])
        self.assertEqual(st['loose'], [])
        # di nuovo sciolta
        st['sheets'][0]['areas'] = []
        st['loose'] = [{'id': 'l2', 'box': box, 'text': 'scritta corretta', 'from': f'area:{sid}/a1'}]
        core.save_state(st); bridge.sync_rel(self.rel)
        r = lib.db.execute('SELECT parent_id, removed_at, json_extract(source, \'$.studio_loose\') AS k FROM region WHERE id = ?', (rid,)).fetchone()
        self.assertEqual((r['parent_id'], r['removed_at'], r['k']), (None, None, 'l2'))

    def test_journal_markdown(self):
        # le trascrizioni come le note del wiki: front matter (title, date, id), una parte per titolo, in sola lettura
        from studio.library import bridge, journal
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'Domenica\nGIORNATE "ODIOSE"\n\n# \\( \\frac{d}{dx} \\)\n\n\\[ a = b \\]'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        d = os.path.join(self.root, 'journal')
        os.makedirs(d)
        open(os.path.join(d, 'mine.md'), 'w').write('# my own note\n')
        r = journal.write(lib, d)
        self.assertEqual((r['files'], r['format']), (1, 'md'))
        name = [f for f in os.listdir(d) if f != 'mine.md'][0]
        md = open(os.path.join(d, name)).read()
        self.assertTrue(md.startswith('---\ntitle: '))
        self.assertIn('part: scanstudio://region/', md)
        self.assertRegex(md, r'\nid: [0-9a-f-]{36}\n')
        self.assertIn('GIORNATE "ODIOSE"', md)
        # le formule del lettore nei dollari di Markdown: pandoc (EasyPrint) le stampa, "\( \)" le stampava crude
        self.assertIn('# $\\frac{d}{dx}$', md)
        self.assertIn('$$a = b$$', md)
        self.assertNotIn('\\(', md)
        self.assertFalse(os.stat(os.path.join(d, name)).st_mode & 0o222)        # nessuno ci scrive
        mtime = os.path.getmtime(os.path.join(d, name))
        journal.write(lib, d)                                                    # uguale: non si riscrive
        self.assertEqual(os.path.getmtime(os.path.join(d, name)), mtime)
        st['sheets'][0]['ocr'] = ''
        core.save_state(st)
        bridge.sync_rel(self.rel)
        journal.write(lib, d)                                                    # niente testo: via il file, il proprio resta
        self.assertEqual(os.listdir(d), ['mine.md'])

    def test_what_travels_with_a_cut(self):
        # la copia porta solo i campi scelti, nei metadati; i pixel restano quelli; il .json per l'archivio
        import shutil, json as js, subprocess
        from studio.library import bridge
        from studio import core
        if not core.tool('exiftool'):
            self.skipTest('exiftool')
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'parole sul foglio'
        core.save_state(st)
        bridge.sync_rel(self.rel)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        out = os.path.join(self.root, 'travel')
        r = bridge.export_cuts(lib, os.path.join(out, 'on'), 'flat', fields=['text', 'title', 'ids', 'sidecar'])
        self.assertEqual(r['copied'], 2)
        self.assertEqual(bridge.export_cuts(lib, os.path.join(out, 'on'), 'flat', fields=['text', 'title', 'ids', 'sidecar'])['same'], 2)
        bridge.export_cuts(lib, os.path.join(out, 'off'), 'flat', fields=[])
        desc = lambda d: subprocess.run([core.tool('exiftool'), '-s3', '-XMP-dc:Description', '-r', os.path.join(out, d)], capture_output=True, text=True).stdout
        self.assertIn('parole sul foglio', desc('on'))
        self.assertNotIn('parole', desc('off'))
        sides = [js.load(open(os.path.join(out, 'on', f))) for f in os.listdir(os.path.join(out, 'on')) if f.endswith('.json')]
        self.assertEqual({x['source_system'] for x in sides}, {'scanstudio'})
        self.assertTrue(all(x['source_id'] == x['uuid'] for x in sides))
        for f in os.listdir(os.path.join(out, 'off')):
            src = [c for c in bridge.cutout_list(lib) if c['name'] == f][0]
            a = lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (src['uuid'],)).fetchone()
            same = lambda p: cv2.imread(p, cv2.IMREAD_UNCHANGED)
            self.assertTrue(np.array_equal(same(lib.asset_path(a)), same(os.path.join(out, 'off', f))))

    def test_a_cut_listed_as_a_source_is_found_and_removed(self):
        # una voce fatta solo del taglio di un'altra fonte: Check la dice, si toglie (solo la voce), si rimette
        from studio.library import bridge
        from studio.library.db import new_uuid, now
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        cut = lib.db.execute("SELECT asset_id FROM item_asset WHERE role = 'cutout' LIMIT 1").fetchone()[0]
        u = new_uuid()
        lib.db.execute("INSERT INTO item (uuid, kind, title, created_at, modified_at) VALUES (?, 'file', 'stray', ?, ?)", (u, now(), now()))
        lib.db.execute("INSERT INTO item_asset (item_id, asset_id, role) VALUES ((SELECT id FROM item WHERE uuid = ?), ?, 'view')", (u, cut))
        lib.db.commit()
        self.assertIn('cut listed as a source', [p['kind'] for p in bridge.check(lib)])
        path = lib.db.execute('SELECT path FROM asset WHERE id = ?', (cut,)).fetchone()[0]
        self.assertEqual(bridge.retire_strays(lib), 1)
        self.assertTrue(os.path.exists(path))                                    # il file resta dov'e'
        self.assertNotIn('cut listed as a source', [p['kind'] for p in bridge.check(lib)])
        bridge.restore(lib, lib.db.execute("SELECT uuid FROM trash WHERE ref = ?", (u,)).fetchone()[0])
        self.assertEqual([x['uuid'] for x in bridge.stray_items(lib)], [u])

    def test_reading_a_cut_is_reading_its_part(self):
        # "leggi il documento intero" su un taglio: e' il testo della sua parte, visibile anche sulla fonte
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        sid = core.load_state(self.rel)['sheets'][1]['id']
        cut = core.relpath([n for s, n in core.out_names(self.rel) if s == sid][0])
        bridge.on_read_doc(cut, 'read on the cut')
        self.assertEqual([s.get('ocr') for s in core.load_state(self.rel)['sheets'] if s['id'] == sid], ['read on the cut'])
        self.assertIn('read on the cut', [t['plain'] for t in bridge.texts_for_rel(lib, cut)])
        bridge.on_read_doc(cut, 'read on the cut')                          # di nuovo uguale: nessun doppione
        self.assertEqual(lib.db.execute("SELECT COUNT(*) FROM reading WHERE plain = 'read on the cut'").fetchone()[0], 1)

    def test_reread_from_a_cut_is_a_new_reading_of_its_part(self):
        # su un taglio il pannello del testo mostra i testi della sua parte: rileggere uno da li' (↻) legge la zona
        # sulla sua scansione, una lettura in piu' che lascia le altre; anche un'area secondaria e un'area sciolta
        from studio.library import bridge
        from studio import core
        lib = bridge.library()
        bridge.import_root(lib)
        st = core.load_state(self.rel)
        sid = st['sheets'][0]['id']
        st['sheets'][0]['areas'] = [{'id': 'a1', 'box': [40, 60, 200, 120], 'text': 'small note', 'reader': 'Apple Vision'}]
        st['loose'] = [{'id': 'l1', 'box': [5, 5, 30, 20], 'text': 'margin', 'reader': 'Apple Vision'}]
        core.save_state(st); bridge.sync_rel(self.rel)
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        cut = core.relpath([n for s, n in core.out_names(self.rel) if s == sid][0])
        texts = {t['plain']: t for t in bridge.texts_for_rel(lib, cut)}
        self.assertEqual({k: (v['rel'], v['sid']) for k, v in texts.items()},
                         {'hello sketchbook': (self.rel, sid), 'small note': (self.rel, f'{sid}/a1')})   # da dove si rilegge
        core.save_settings({'ocr_engine': 'ollama:glm-ocr'})
        seen = []
        read = lambda rel, k, box: seen.append((rel, k, box)) or {sid: 'hello again', f'{sid}/a1': 'small note again'}[k]
        self.assertEqual(bridge.reread(lib, self.rel, sid, read=read), 'hello again')
        self.assertEqual(bridge.reread(lib, self.rel, f'{sid}/a1', read=read), 'small note again')
        self.assertEqual(seen, [(self.rel, sid, None), (self.rel, f'{sid}/a1', [40, 60, 200, 120])])   # la parte intera, l'area nel suo riquadro
        st = core.load_state(self.rel)
        self.assertEqual((st['sheets'][0]['ocr'], st['sheets'][0]['areas'][0]['text']), ('hello again', 'small note again'))
        self.assertEqual([r['plain'] for r in bridge.readings(lib, self.rel, sid)], ['hello again', 'hello sketchbook'])        # nessuna si perde
        self.assertEqual([r['plain'] for r in bridge.readings(lib, self.rel, f'{sid}/a1')], ['small note again', 'small note'])
        self.assertEqual(sorted(t['plain'] for t in bridge.texts_for_rel(lib, cut)), ['hello again', 'small note again'])   # il taglio li vede
        with self.assertRaises(ValueError):
            bridge.reread(lib, self.rel, f'{sid}/a9', read=read)                       # un'area che non c'e' piu'


    def test_scanned_file_is_registered_with_its_settings(self):
        # una scansione: registrata appena fatta (impostazioni, serie), fra le fonti, nella libreria, senza "aggiorna"
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        out = fake_scan(os.path.join(self.root, 'inbox', 'session 1.tif'), seed=5)
        bridge.record_capture(lib, out, 'scanner', series='session', device='test:lide', settings={'res': 600, 'mode': 'Color', 'area': [0, 0, 210, 297]})
        core.file_inbox()
        new = bridge.register_new(lib)
        self.assertEqual(bridge.new_rels(lib, new), ['originals/session/session 1.tif'])
        a = lib.db.execute("SELECT * FROM asset WHERE path LIKE '%session 1.tif'").fetchone()
        cap = bridge.capture_of(lib, a['id'])
        self.assertEqual((cap['how'], cap['device'], cap['settings']['res']), ('scanner', 'test:lide', 600))
        it = lib.db.execute('SELECT s.name FROM item i JOIN item_asset ia ON ia.item_id = i.id JOIN series s ON s.id = i.series_id WHERE ia.asset_id = ?', (a['id'],)).fetchone()
        self.assertEqual(it[0], 'session')
        self.assertEqual(bridge.register_new(lib), [])                  # di nuovo: niente doppioni

    def test_sources_to_cut_are_a_queue(self):
        # "To cut" e ⌘J: le fonti senza tagli, dalla prima arrivata; tagliata una, esce dalla coda
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        bridge.cut(self.rel, log=lambda m: None)
        fake_scan(os.path.join(self.root, 'inbox', 'later 1.tif'), seed=5)
        core.file_inbox(); bridge.register_new(lib)
        q = bridge.to_cut(lib)
        self.assertEqual([x['rel'] for x in q], ['originals/later/later 1.tif'])
        self.assertEqual([x['uuid'] for x in bridge.item_list(lib, uncut=True)], [q[0]['uuid']])
        self.assertTrue(any(x['cuts'] for x in bridge.item_list(lib)))
        st, _ = core.detect(q[0]['rel'], 'auto'); core.save_state(st)
        bridge.cut(q[0]['rel'], log=lambda m: None)
        self.assertEqual(bridge.to_cut(lib), [])
        self.assertEqual(bridge.item_list(lib, uncut=True), [])

    def test_agent_is_only_this_roots(self):
        # l'agente di un'altra cartella di scansioni non e' il nostro (l'anteprima non deve muovere le vere)
        from studio import core
        label = core.agent_label()
        if label:
            import plistlib, glob
            f = next(x for x in glob.glob(os.path.expanduser('~/Library/LaunchAgents/*scancut*.plist')) if plistlib.load(open(x, 'rb')).get('Label') == label)
            self.assertIn(os.path.realpath(os.path.join(self.root, 'inbox')), [os.path.realpath(w) for w in plistlib.load(open(f, 'rb'))['WatchPaths']])

    def test_places_follow_the_rules(self):
        # posti come nell'archivio: un posto solo per cosa, numeri liberi nel posto, niente giri, eredita dalla fonte
        import sqlite3
        from studio.library import bridge
        lib = bridge.library()
        chest = bridge.save_place(lib, name='Chest', number=1)
        box = bridge.save_place(lib, name='Box 24', parent=chest, number=24)
        folder = bridge.save_place(lib, name='Folder 5', parent=box, number=5)
        it = lib.db.execute("SELECT uuid FROM item WHERE kind = 'scan'").fetchone()[0]
        regs = [r[0] for r in lib.db.execute("SELECT uuid FROM region WHERE kind = 'sheet' AND removed_at IS NULL AND parent_id IS NULL ORDER BY position")]
        bridge.put(lib, items=[it], place=folder, category='drawing')
        rid = lib.db.execute('SELECT id FROM region WHERE uuid = ?', (regs[0],)).fetchone()[0]
        w = bridge.where_kept(lib, rid)
        self.assertEqual((w['place'], w['own_place'], w['category'], w['address']), (folder, False, 'drawing', '1 · 24 · 5 · ?'))
        bridge.put(lib, regions=[regs[0]], place=folder, number=3)
        self.assertEqual(bridge.where_kept(lib, rid)['address'], '1 · 24 · 5 · 3')
        with self.assertRaises(sqlite3.IntegrityError):              # due cose, un numero: no
            bridge.put(lib, regions=[regs[1]], place=folder, number=3)
        with self.assertRaises(sqlite3.IntegrityError):              # un posto dentro se stesso: no
            bridge.save_place(lib, uuid=chest, name='Chest', parent=folder, number=1)
        with self.assertRaises(sqlite3.IntegrityError):              # una scatola nuova con il numero di una cosa: no
            bridge.save_place(lib, name='Folder 3', parent=folder, number=3)
        with self.assertRaises(sqlite3.IntegrityError):              # un posto che tiene cose non si cancella
            bridge.save_place(lib, uuid=folder, delete=True)
        with self.assertRaises(sqlite3.IntegrityError):              # categorie: solo quelle che ci sono
            bridge.put(lib, regions=[regs[0]], category='nonsense')
        self.assertEqual(bridge.resolve_address(lib, '1 · 24 · 5'), folder)
        lib.db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('places_in', ?)", (json.dumps(chest),)); lib.db.commit()
        self.assertEqual(bridge.resolve_address(lib, '24-05'), folder)   # come le note di Eagle: scatola 24, cartella 5
        self.assertTrue(lib.db.execute("SELECT 1 FROM event WHERE type = 'move'").fetchone())

    def test_reading_cuts_with_a_chosen_reader_and_mode(self):
        # un lavoro legge con il suo lettore (le impostazioni non cambiano); "new" lascia i tagli gia' letti,
        # "redo" legge di nuovo; leggere a ogni taglio diventa un lavoro a parte con i tagli appena scritti
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        bridge.cut(self.rel, log=lambda m: None)
        # a ogni taglio: il taglio non legge, passa i tagli scritti a chi li mettera' in coda
        got = []
        core.after_cut_read = got.append
        core.save_settings({'ocr_on_export': True})
        try:
            os.remove(core.abspath('cut/card/card 1 b.png'))      # (radice di prova) il taglio va riscritto
            bridge.cut(self.rel, log=lambda m: None)
        finally:
            core.after_cut_read = None
            core.save_settings({'ocr_on_export': False})
        self.assertEqual(len(got), 1)
        self.assertTrue(all(r.startswith('cut/') for r in got[0]))
        uu = bridge.cut_uuids(lib, sources=[self.rel])
        self.assertEqual(len(uu), 2)
        calls = []
        real = core.ocr_text
        core.ocr_text = lambda path: calls.append(core.reader()) or 'words'
        old = core.read_doc
        def fake_read(rel, progress=None, redo=False):
            known = None if redo else core.read_cached(rel)
            return known if known is not None else core.ocr_text(rel)
        core.read_doc = fake_read
        try:
            with core.use_reader('ollama:test-model'):
                r = bridge.read_cutouts(lib, uu, log=lambda m: None)
            self.assertEqual(calls, ['ollama:test-model'] * 2)
            self.assertEqual(core.reader(), core.settings().get('ocr_engine') or 'vision')     # dopo, quello di sempre
            self.assertEqual([x['text'] for x in r], ['words', 'words'])
            self.assertTrue(all(bridge.cut_has_text(lib, lib.db.execute('SELECT * FROM asset WHERE uuid = ?', (u,)).fetchone()) for u in uu))
            calls.clear()
            self.assertEqual(bridge.read_cutouts(lib, uu, log=lambda m: None, mode='new'), [])
            self.assertEqual(calls, [])
            with core.use_reader('ollama:test-model'):
                bridge.read_cutouts(lib, uu, log=lambda m: None, mode='redo')
            self.assertEqual(len(calls), 2)
        finally:
            core.ocr_text, core.read_doc = real, old

    def test_an_existing_library_gets_the_object_columns(self):
        # una libreria fatta prima degli oggetti (senza item.object_id) si apre con il codice nuovo: le colonne arrivano
        # da migrate() e ogni vista funziona (prima il passo stava dentro una migrazione gia' fatta: tagli spariti)
        from studio.library import bridge
        from studio.library.db import Library
        lib = bridge.library()
        bridge.cut(self.rel, log=lambda m: None)
        cols = [r[1] for r in lib.db.execute('PRAGMA table_info(item)') if r[1] not in ('object_id', 'object_position', 'side')]
        lib.db.commit()
        lib.db.execute('PRAGMA foreign_keys = OFF')
        for t in [r[0] for r in lib.db.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")]:
            lib.db.execute(f'DROP TRIGGER "{t}"')
        lib.db.executescript(f"DROP INDEX IF EXISTS item_object; CREATE TABLE item_old AS SELECT {', '.join(cols)} FROM item; DROP TABLE item; ALTER TABLE item_old RENAME TO item;")
        lib.db.execute('PRAGMA foreign_keys = ON')
        self.assertNotIn('object_id', [r[1] for r in lib.db.execute('PRAGMA table_info(item)')])
        path = lib.path
        bridge._lib = None
        again = Library(path)
        again.migrate()
        self.assertIn('object_id', [r[1] for r in again.db.execute('PRAGMA table_info(item)')])
        self.assertEqual(len(bridge.cutout_list(again)), 2)
        it = again.db.execute("SELECT uuid FROM item WHERE kind = 'scan'").fetchone()[0]
        self.assertEqual(len(bridge.item_detail(again, it)['regions']), 2)

    def test_joined_parts_are_one_object(self):
        # fronte e retro (o due pagine): parti unite in un oggetto, un legame nel database e basta; ogni vista lo sa,
        # il posto dell'oggetto vale per i lati, separare rimette tutto com'era e il controllo non trova niente
        from studio.library import bridge
        lib = bridge.library()
        bridge.cut(self.rel, log=lambda m: None)
        regs = [r[0] for r in lib.db.execute("SELECT uuid FROM region WHERE kind = 'sheet' AND removed_at IS NULL AND parent_id IS NULL ORDER BY position")]
        self.assertEqual(len(regs), 2)
        with self.assertRaises(ValueError):
            bridge.join_parts(lib, regs[:1])
        ou = bridge.join_parts(lib, regs, title='card', sides=['front', 'back'])
        o = bridge.object_detail(lib, ou)
        self.assertEqual((o['title'], o['n'], [p['side'] for p in o['parts']]), ('card', 2, ['front', 'back']))
        self.assertTrue(all(p['cut'] for p in o['parts']))
        # lo stesso oggetto dalle parti per uuid del taglio, e dallo studio ({rel, id}): niente doppioni
        cuts = [p['cut']['uuid'] for p in o['parts']]
        self.assertEqual(bridge.join_parts(lib, cuts), ou)
        sid = o['parts'][0]['studio_id']
        self.assertEqual(bridge.join_parts(lib, [{'rel': self.rel, 'id': sid}, regs[1]]), ou)
        self.assertEqual(bridge.object_detail(lib, ou)['n'], 2)
        # le viste: i tagli, la fonte, l'editor; fra le fonti l'oggetto non compare
        self.assertEqual({c['object']['uuid'] for c in bridge.cutout_list(lib)}, {ou})
        it = lib.db.execute("SELECT uuid FROM item WHERE kind = 'scan'").fetchone()[0]
        self.assertEqual([g['object']['side'] for g in bridge.item_detail(lib, it)['regions']], ['front', 'back'])
        self.assertEqual([len(g['object']['parts']) for g in bridge.item_detail(lib, it)['regions']], [2, 2])
        self.assertEqual(set(bridge.where(lib, self.rel)['objects']), {p['studio_id'] for p in o['parts']})
        self.assertNotIn(ou, [i['uuid'] for i in bridge.item_list(lib)])
        self.assertEqual(bridge.info(lib)['objects'], 1)
        # il posto dell'oggetto vale per i suoi lati (un pezzo di carta, un posto)
        box = bridge.save_place(lib, name='Box 7', number=7)
        bridge.put(lib, items=[ou], place=box)
        rid = lib.db.execute('SELECT id FROM region WHERE uuid = ?', (regs[1],)).fetchone()[0]
        self.assertEqual(bridge.where_kept(lib, rid)['place'], box)
        self.assertEqual([p['kind'] for p in bridge.check(lib) if 'object' in p['kind']], [])
        # separare un lato scioglie l'oggetto (ne resterebbe uno): le parti restano, nel loro posto di prima
        self.assertEqual(bridge.separate(lib, [regs[0]]), 1)
        self.assertIsNone(bridge.object_detail(lib, ou))
        self.assertIsNone(bridge.where_kept(lib, rid)['place'])
        self.assertEqual(lib.db.execute("SELECT COUNT(*) FROM item WHERE object_id IS NOT NULL OR kind = 'object'").fetchone()[0], 0)
        self.assertTrue(lib.db.execute("SELECT 1 FROM event WHERE type = 'join'").fetchone())

    def test_cut_of_a_cut_belongs_to_both(self):
        # un taglio ritagliato: i pezzi sono un oggetto loro, figlio dell'oggetto d'origine; posto e categoria
        # vengono dalla parte da cui e' nato il taglio
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        w = bridge.cut(self.rel, log=lambda m: None)
        cut_rel = core.relpath(next(x['path'] for x in w if x['status'] in ('written', 'identical')))
        src_item = lib.db.execute("SELECT i.id, i.uuid FROM item i JOIN item_asset ia ON ia.item_id = i.id JOIN asset a ON a.id = ia.asset_id WHERE a.path LIKE '%originals/card/card 1.png'").fetchone()
        box = bridge.save_place(lib, name='Box 3', number=3)
        bridge.put(lib, items=[src_item['uuid']], place=box, category='document')
        st, _ = core.detect(cut_rel, 'auto')
        self.assertTrue(st['sheets'])
        piece = lib.db.execute("SELECT * FROM item WHERE kind = 'piece'").fetchone()
        self.assertEqual(piece['parent_id'], src_item['id'])                   # appartiene anche all'oggetto d'origine
        rid = lib.db.execute('SELECT id FROM region WHERE item_id = ? AND removed_at IS NULL', (piece['id'],)).fetchone()[0]
        w2 = bridge.where_kept(lib, rid)
        self.assertEqual((w2['place'], w2['category']), (box, 'document'))
        self.assertIn(src_item['uuid'], [i['uuid'] for i in bridge.item_list(lib, place=box)])

    def test_trash_put_back_and_empty(self):
        # cestino: la fonte e i suoi tagli spariscono dalle viste, tornano esattamente dov'erano; svuotato, via davvero
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        w = bridge.cut(self.rel, log=lambda m: None)
        cuts = [x['path'] for x in w if x['status'] in ('written', 'identical')]
        src = core.abspath(self.rel)
        it = lib.db.execute("SELECT i.uuid FROM item i JOIN item_asset ia ON ia.item_id = i.id JOIN asset a ON a.id = ia.asset_id WHERE a.path = ?", (os.path.realpath(src),)).fetchone()[0]
        self.assertEqual(bridge.trash(lib, items=[it]), 1)
        self.assertFalse(os.path.exists(src) or any(os.path.exists(c) for c in cuts))
        self.assertNotIn(it, [x['uuid'] for x in bridge.item_list(lib)])
        self.assertEqual(bridge.check(lib, deep=True), [])                       # coerente anche con cose nel cestino
        t = bridge.trash_list(lib)[0]
        self.assertTrue(bridge.restore(lib, t['uuid']))
        self.assertTrue(os.path.exists(src) and all(os.path.exists(c) for c in cuts))
        self.assertIn(it, [x['uuid'] for x in bridge.item_list(lib)])
        self.assertEqual(bridge.check(lib, deep=True), [])
        # un taglio solo: la sua parte esce dal taglio finche' non torna; poi svuotato per sempre
        c = lib.db.execute('SELECT uuid FROM asset WHERE path = ?', (cuts[0],)).fetchone()[0]
        bridge.trash(lib, cuts=[c])
        self.assertFalse(any(s['on'] for s in core.load_state(self.rel)['sheets'] if s['id'] == 's1') and os.path.exists(cuts[0]))
        self.assertEqual(bridge.empty_trash(lib, older_than_days=1), 0)          # non ancora il suo tempo
        self.assertEqual(bridge.empty_trash(lib), 1)
        self.assertFalse(lib.db.execute('SELECT 1 FROM asset WHERE uuid = ?', (c,)).fetchone())
        self.assertFalse(os.listdir(os.path.join(core.DATA, 'trash')) if os.path.isdir(os.path.join(core.DATA, 'trash')) else [])
        self.assertEqual(bridge.check(lib, deep=True), [])

    def test_jpeg_cut_turns_into_same_pixels_png(self):
        # un JPEG portato da fuori: girato, diventa un PNG con gli stessi pixel; il JPEG resta nella storia
        import numpy as np
        from PIL import Image
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        d = os.path.join(self.root, 'cut', 'added'); os.makedirs(d, exist_ok=True)
        jpg = os.path.join(d, 'ticket.jpg')
        Image.fromarray((np.random.default_rng(2).random((60, 90, 3)) * 255).astype('uint8')).save(jpg, quality=80)
        bridge.add_cut_file(lib, jpg)
        before = np.asarray(Image.open(jpg).convert('RGB'))
        done = core.rotate_files(['cut/added/ticket.jpg'], 90)
        bridge.on_cutouts_rotated(done, 90)
        self.assertEqual(done, ['cut/added/ticket.png'])
        self.assertTrue(np.array_equal(np.rot90(before, k=-1), np.asarray(Image.open(core.abspath(done[0])).convert('RGB'))))
        self.assertFalse(os.path.exists(jpg))
        self.assertTrue(lib.db.execute('SELECT 1 FROM asset WHERE path = ?', (os.path.realpath(core.abspath(done[0])),)).fetchone())
        self.assertEqual(bridge.check(lib), [])

    def test_files_move_into_the_package_as_same_pixels(self):
        # il passaggio: originali e tagli dentro Library.DocuLib, in JPEG XL senza perdita, stessi pixel; fuori solo
        # l'inbox; lo studio, il catalogo e l'agente seguono (stato, testo, done.tsv, registrazioni dello scanner)
        import shutil, numpy as np
        from helpers import run_agent
        from studio import core
        from studio.library import bridge, store
        if not core.sc.jxl_tools():
            self.skipTest('cjxl/djxl missing')
        lib = bridge.library()
        cuts0 = sorted(os.listdir(os.path.join(self.root, 'cut', 'card')))
        px = {r: core.sc.pixels(os.path.join(self.root, r)) for r in [self.rel] + [f'cut/card/{c}' for c in cuts0]}
        dpi0 = core.image(self.rel)[2]
        plan = bridge.switch_plan(lib)
        self.assertFalse(plan['packed'])
        self.assertEqual(plan['convert'], len(px))
        self.assertTrue(os.path.isdir(os.path.join(self.root, 'originals')))          # il piano non cambia niente
        r = bridge.switch_storage(lib, log=lambda *a: None)
        self.assertEqual(r['converted'], len(px))
        self.assertEqual(sorted(x for x in os.listdir(self.root) if not x.startswith('.')), ['Library.DocuLib', 'inbox'])
        pkg = os.path.realpath(os.path.join(self.root, 'Library.DocuLib'))
        new = 'originals/card/card 1.jxl'
        self.assertEqual(core.abspath(new), os.path.join(pkg, new))
        for rel, a in px.items():
            j = os.path.splitext(rel)[0] + '.jxl'
            self.assertTrue(np.array_equal(core.sc.pixels(core.abspath(j)), a), j)
            self.assertTrue(os.path.exists(os.path.join(r['aside'], rel)))           # il file di prima, da parte
        self.assertEqual(store.load(new)['sheets'][0]['ocr'], 'hello sketchbook')
        self.assertEqual(core.tree()[0]['children'][0]['rel'], 'originals/card')
        self.assertEqual(bridge.check(lib), [])
        self.assertTrue(core.sc.is_done(core.sc.read_done(), 'card/card 1.jxl', core.abspath(new)))   # l'agente non lo rifa'
        self.assertAlmostEqual(core.image(new)[2], dpi0, places=1)                    # il dpi passa (nell'EXIF del JPEG XL)
        # una scansione nuova: l'agente la mette nel pacchetto, gia' in JPEG XL, e lo scanner la ritrova
        fake_scan(os.path.join(self.root, 'inbox', 'card 2.png'), sheets=[(0.5, 0.5, 80, 200, 0, (250, 250, 248))])
        bridge.record_capture(lib, os.path.join(self.root, 'inbox', 'card 2.png'), 'scanner', device='test', settings={'res': 300})
        run_agent(self.root)
        self.assertTrue(os.path.exists(os.path.join(pkg, 'originals', 'card', 'card 2.jxl')))
        self.assertFalse(os.path.exists(os.path.join(self.root, 'originals')))
        bridge.register_new(lib)
        a = lib.db.execute("SELECT id FROM asset WHERE path = ?", (os.path.join(pkg, 'originals', 'card', 'card 2.jxl'),)).fetchone()
        self.assertEqual(bridge.capture_of(lib, a['id'])['device'], 'test')
        # un taglio fatto dopo: JPEG XL, nel pacchetto
        st, _ = core.detect('originals/card/card 2.jxl', 'auto')
        core.export('originals/card/card 2.jxl', log=lambda *a: None)
        self.assertTrue(any(f.startswith('card 2') and f.endswith('.jxl') for f in os.listdir(os.path.join(pkg, 'cut', 'card'))))
        self.assertEqual(bridge.check(lib), [])

    def test_scans_from_the_studio_enter_once_already_in_jpeg_xl(self):
        # lo scanner dello studio: la scansione si archivia subito, gia' in JPEG XL (mai un TIFF di passaggio fra gli
        # originali, che la libreria registrerebbe due volte); la stessa rifatta byte per byte non entra due volte;
        # un doppione di prima (TIFF registrato, poi JPEG XL) si ripara da solo
        import shutil, numpy as np, cv2
        from studio import core
        from studio.library import bridge
        if not core.sc.jxl_tools():
            self.skipTest('cjxl/djxl missing')
        lib = bridge.library()
        bridge.switch_storage(lib, log=lambda *a: None)
        pkg = os.path.realpath(os.path.join(self.root, 'Library.DocuLib'))
        n0 = lib.db.execute('SELECT COUNT(*) FROM item').fetchone()[0]
        scan = os.path.join(core.scanning_dir(), 'quaderno 1.tif')
        fake_scan(scan.replace('.tif', '.png'), sheets=[(0.5, 0.5, 80, 200, 0, (250, 250, 248))])
        px = cv2.imread(scan.replace('.tif', '.png'), cv2.IMREAD_UNCHANGED)
        cv2.imwrite(scan, px); os.remove(scan.replace('.tif', '.png'))
        again = os.path.join(self.root, 'again.tif'); shutil.copy2(scan, again)
        u = bridge.record_capture(lib, scan, 'scanner', device='test', settings={'res': 300})
        seen = []
        orig_pack = core.sc.pack
        def pack_and_look(path, out=None):
            r = orig_pack(path, out)
            seen.append(sorted(os.listdir(os.path.dirname(out))))       # durante: fra gli originali solo il JPEG XL
            bridge.register_new(lib)                                    # la libreria guarda proprio in quel momento
            return r
        core.sc.pack = pack_and_look
        try:
            done = core.file_scans([scan], say=lambda *a: None)
        finally:
            core.sc.pack = orig_pack
        dst = os.path.join(pkg, 'originals', 'quaderno', 'quaderno 1.jxl')
        self.assertEqual(done, [(scan, dst)])
        self.assertTrue(all(not f.endswith('.tif') for f in seen[0]), seen)
        self.assertTrue(np.array_equal(core.sc.pixels(dst), px))
        self.assertFalse(os.path.exists(scan))
        bridge.register_new(lib)
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM item').fetchone()[0], n0 + 1)
        self.assertEqual(bridge.captured(lib, [u], 0), ['originals/quaderno/quaderno 1.jxl'])
        # la stessa scansione, byte per byte, una seconda volta: non entra
        shutil.move(again, os.path.join(core.scanning_dir(), 'quaderno 2.tif'))
        self.assertEqual(core.file_scans([os.path.join(core.scanning_dir(), 'quaderno 2.tif')], say=lambda *a: None)[0][1], None)
        self.assertEqual(sorted(os.listdir(os.path.dirname(dst))), ['quaderno 1.jxl'])
        # un doppione di prima: l'oggetto del TIFF (che non c'e' piu') e quello del JPEG XL
        from studio.library.db import new_uuid, now
        t = now()
        aid = lib.db.execute("INSERT INTO asset (uuid, sha256, size, path, storage, original_name, mime, imported_at) VALUES (?,?,?,?,?,?,?,?)",
                             (new_uuid(), 'f' * 64, 1, os.path.join(pkg, 'originals', 'quaderno', 'quaderno 1.tif'), 'referenced', 'quaderno 1.tif', 'image/tiff', t)).lastrowid
        iid = lib.db.execute('INSERT INTO item (uuid, kind, title, created_at, modified_at) VALUES (?,?,?,?,?)', (new_uuid(), 'scan', 'quaderno 1', t, t)).lastrowid
        lib.db.execute("INSERT INTO item_asset (item_id, asset_id, role, position) VALUES (?, ?, 'view', 0)", (iid, aid))
        lib.db.execute("INSERT INTO capture (uuid, sha256, asset_id, how, captured_at) VALUES (?,?,?,?,?)", (new_uuid(), 'f' * 64, aid, 'scanner', t))
        lib.db.commit()
        with open(os.path.join(self.root, '.scancut', 'packed.tsv'), 'a') as f:
            f.write(f"{'f' * 64}\t{core.sc.sha(dst)}\tquaderno/quaderno 1.jxl\n")
        bridge.register_new(lib)
        self.assertIsNone(lib.db.execute('SELECT 1 FROM item WHERE id = ?', (iid,)).fetchone())
        self.assertEqual(lib.db.execute('SELECT COUNT(*) FROM item').fetchone()[0], n0 + 1)
        self.assertEqual(lib.db.execute("SELECT COUNT(*) FROM capture c JOIN asset a ON a.id = c.asset_id WHERE a.path = ?", (dst,)).fetchone()[0], 2)
        self.assertEqual(bridge.check(lib), [])

    def test_editing_one_part_redoes_only_its_cut(self):
        # ritoccare la sagoma di una parte rifa' solo il suo taglio: gli altri restano gli stessi file
        from studio import core
        from studio.library import bridge, store
        lib = bridge.library()
        bridge.cut(self.rel)
        cuts = {w['id']: w['path'] for w in core.export(self.rel, log=lambda *a: None)}
        st = store.load(self.rel)
        sid, other = st['sheets'][0]['id'], st['sheets'][1]['id']
        stat0 = os.stat(cuts[other])
        before = open(cuts[sid], 'rb').read()
        c = [sum(p) / len(p) for p in zip(*st['sheets'][0]['poly'])]
        st['sheets'][0].setdefault('ops', []).append({'op': 'sub', 'kind': 'stroke', 'pts': [c, [c[0] + 1, c[1]]], 'r': 8})
        store.save(st)
        self.assertEqual(bridge._recut_only.get(self.rel), {sid})             # in attesa: solo quella parte
        bridge.recut_now(self.rel, {sid})
        self.assertEqual((os.stat(cuts[other]).st_ino, os.stat(cuts[other]).st_mtime), (stat0.st_ino, stat0.st_mtime))
        self.assertNotEqual(open(cuts[sid], 'rb').read(), before)
        self.assertEqual(bridge.check(lib), [])

class OneSourceTest(unittest.TestCase):
    # la libreria e' l'unico posto: niente file di stato, niente cache; tutto cio' che deriva le corrisponde
    def setUp(self):
        from helpers import run_agent
        from studio import core
        self.root = scratch_root()
        fake_scan(os.path.join(self.root, 'inbox', 'card 1.png'),
                  sheets=[(0.3, 0.5, 80, 200, 0, (250, 250, 248)), (0.73, 0.5, 85, 200, 1, (225, 235, 250))])
        run_agent(self.root)
        core.set_root(self.root)
        self.rel = 'originals/card/card 1.png'

    def tearDown(self):
        from studio.library import bridge
        for t in list(bridge._recut_timers.values()):
            t.cancel()
        bridge._recut_timers.clear()
        bridge._lib = None
        remove_root(self.root)

    def test_no_state_outside_the_library(self):
        from studio import core
        st, _ = core.detect(self.rel, 'auto')
        st['sheets'][0]['ocr'] = 'hello'
        st['loose'] = [{'id': 'l1', 'box': [5, 5, 60, 40], 'text': 'margin note'}]
        core.save_state(st)
        self.assertFalse(os.path.exists(os.path.join(core.DATA, 'state')) and os.listdir(os.path.join(core.DATA, 'state')))
        back = core.load_state(self.rel)
        self.assertEqual(back['sheets'][0]['ocr'], 'hello')
        self.assertEqual([(a['id'], a['text']) for a in back['loose']], [('l1', 'margin note')])
        st = core.load_state(self.rel); st['loose'] = []; core.save_state(st)            # tolta: non si vede, resta nella storia
        self.assertEqual(core.load_state(self.rel)['loose'], [])

    def test_legacy_files_move_in_once(self):
        import json, hashlib
        from studio import core
        from studio.library import bridge
        # uno stato scritto come file dalla versione di prima, e una lettura in cache
        sd = os.path.join(core.DATA, 'state'); os.makedirs(sd, exist_ok=True)
        poly = [[100, 100], [400, 100], [400, 600], [100, 600]]
        json.dump({'rel': self.rel, 'engine': 'manual', 'version': 3, 'sheets': [{'id': 's1', 'src': None, 'poly0': None, 'poly': poly,
                   'ops': [], 'on': True, 'label': 'old', 'ocr': 'from the old file'}]},
                  open(os.path.join(sd, hashlib.sha1(self.rel.encode()).hexdigest()[:20] + '.json'), 'w'))
        bridge._lib = None
        lib = bridge.library()
        from studio.library import store
        store.migrate_legacy(lib)
        st = core.load_state(self.rel)
        self.assertEqual([(s['label'], s['ocr']) for s in st['sheets']], [('old', 'from the old file')])
        self.assertFalse(os.path.isdir(sd))                                               # tenuta da parte
        self.assertTrue([d for d in os.listdir(core.DATA) if d.startswith('state.migrated-')])

    def test_everything_consistent_after_a_session(self):
        from studio import core
        from studio.library import bridge
        lib = bridge.library()
        st, _ = core.detect(self.rel, 'auto')
        bridge.on_export(self.rel, core.export(self.rel, log=lambda m: None))
        st = core.load_state(self.rel)
        st['sheets'][0]['ocr'] = 'first'
        st['sheets'][1]['rot'] = 90
        core.save_state(st)                                     # testo + rotazione: il taglio gira, i metadati cambiano
        t = bridge.texts_for_rel(lib, core.relpath(dict(core.out_names(self.rel))[st['sheets'][0]['id']]))
        bridge.correct_text(lib, t[0]['reading'], 'first, corrected')
        st = core.load_state(self.rel)
        x0, y0 = min(p[0] for p in st['sheets'][0]['poly']), min(p[1] for p in st['sheets'][0]['poly'])
        st['sheets'][0]['ops'].append({'op': 'sub', 'kind': 'poly', 'pts': [[x0 - 5, y0 - 5], [x0 + 50, y0 - 5], [x0 + 50, y0 + 50], [x0 - 5, y0 + 50]]})
        core.save_state(st)                                     # contorno cambiato: il taglio si rifa'
        bridge._recut_timers.pop(self.rel).cancel()
        bridge.recut(self.rel)
        self.assertEqual(bridge.check(lib, deep=True), [])
