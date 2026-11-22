#!/usr/bin/env python3
"""CardioType 3D — peluncur desktop dan server kelas (Python 3.8+, tanpa dependensi wajib).

Pemakaian:
  python cardiotype3d.py                 buka di peramban (server lokal 127.0.0.1)
  python cardiotype3d.py --desktop       jendela aplikasi desktop (perlu: pip install pywebview)
  python cardiotype3d.py --lan           bagikan ke HP/laptop lain di WiFi yang sama
  python cardiotype3d.py --cek           validasi kamus istilah + model 3D, lalu keluar
  python cardiotype3d.py --ekspor-kamus kamus.csv   kamus tiga bahasa untuk divalidasi dosen
  python cardiotype3d.py --kode L4 id    buat kode sesi kelas (bahasa: id en la mix any)
"""
import argparse
import csv
import functools
import http.server
import json
import os
import random
import re
import socket
import struct
import sys
import threading
import unicodedata
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE / "web"
DATA = HERE / "data"
VERSION = "0.1.0"


# ---------- logika yang sama dengan src/core.js ----------
def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[.,\-–—/()'’\"]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def accepted(t, lang):
    langs = ["id", "en", "la"] if lang == "any" else [lang]
    out = []
    for l in langs:
        out.append(t["n"][l])
        out += t.get("al", {}).get(l, [])
    return list(dict.fromkeys(norm(x) for x in out))


def to36(n):
    d = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = d[r] + s
        if n == 0:
            return s


# ---------- pemeriksaan data ----------
def glb_node_names(path):
    b = Path(path).read_bytes()
    magic, _ver, _len = struct.unpack_from("<4sII", b, 0)
    if magic != b"glTF":
        raise ValueError("bukan berkas GLB")
    clen, ctype = struct.unpack_from("<I4s", b, 12)
    j = json.loads(b[20:20 + clen])
    return {n.get("name") for n in j.get("nodes", []) if "mesh" in n}


def cek():
    data = json.loads((DATA / "terms.json").read_text(encoding="utf-8"))
    terms, levels = data["terms"], {l["id"] for l in data["levels"]}
    nodes = glb_node_names(DATA / "cardio.glb")
    err, warn = [], []
    ids = set()
    for t in terms:
        if t["id"] in ids:
            err.append(f"id ganda: {t['id']}")
        ids.add(t["id"])
        if t["lv"] not in levels:
            err.append(f"{t['id']}: level {t['lv']} tidak ada")
        for l in ("id", "en", "la"):
            if not t["n"].get(l):
                err.append(f"{t['id']}: nama {l} kosong")
        for n in t["nodes"]:
            if n not in nodes:
                err.append(f"{t['id']}: mesh {n} tidak ada di model")
        for f in ("et", "h", "k"):
            if not t.get(f):
                warn.append(f"{t['id']}: kolom {f} kosong")
        # petunjuk lokasi tidak boleh membocorkan jawaban
        hint = norm(t.get("h", ""))
        for l in ("id", "en", "la"):
            if norm(t["n"][l]) in hint:
                warn.append(f"{t['id']}: petunjuk memuat nama {l}")
    # jawaban yang sama untuk dua struktur berbeda (bahasa sama) = ambigu
    for l in ("id", "en", "la"):
        seen = {}
        for t in terms:
            for a in accepted(t, l):
                if a in seen and seen[a] != t["id"]:
                    err.append(f"jawaban '{a}' ({l}) dipakai {seen[a]} dan {t['id']}")
                seen[a] = t["id"]
    # uji normalisasi (harus sama dengan core.js)
    assert norm("  Arteri  Koroner-Kanan ") == "arteri koroner kanan"
    assert norm("Valva aortæ") == "valva aortæ"
    assert norm("Atrium déxtrum") == "atrium dextrum"
    per_level = {}
    for t in terms:
        per_level[t["lv"]] = per_level.get(t["lv"], 0) + 1
    print(f"CardioType 3D v{VERSION} · {len(terms)} struktur · model {len(nodes)} mesh")
    print("Per level:", ", ".join(f"{k}={v}" for k, v in sorted(per_level.items())))
    for w in warn:
        print("  peringatan:", w)
    for e in err:
        print("  GALAT:", e)
    print("OK" if not err else f"{len(err)} galat")
    return 0 if not err else 1


def ekspor_kamus(path):
    data = json.loads((DATA / "terms.json").read_text(encoding="utf-8"))
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["level", "id", "indonesia", "inggris", "latin", "alias_id", "alias_en", "alias_la", "singkatan", "asal_kata", "petunjuk_lokasi", "sudut_klinis", "valid_dosen1", "valid_dosen2", "catatan"])
        for t in data["terms"]:
            a = t.get("al", {})
            w.writerow([t["lv"], t["id"], t["n"]["id"], t["n"]["en"], t["n"]["la"], "; ".join(a.get("id", [])), "; ".join(a.get("en", [])), "; ".join(a.get("la", [])), t.get("ab", ""), t.get("et", ""), t.get("h", ""), t.get("k", ""), "", "", ""])
    print("Kamus diekspor ke", path)


# ---------- server ----------
class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".webmanifest": "application/manifest+json", ".glb": "model/gltf-binary",
                      ".js": "text/javascript", ".json": "application/json"}

    def log_message(self, fmt, *args):  # sunyi
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def print_qr(url):
    try:
        import qrcode  # opsional: pip install qrcode
        q = qrcode.QRCode(border=1)
        q.add_data(url)
        q.print_ascii(invert=True)
    except ImportError:
        print("  (pasang 'pip install qrcode' untuk menampilkan kode QR di sini)")


def serve(host, port):
    handler = functools.partial(Handler, directory=str(WEB))
    for p in range(port, port + 20):
        try:
            httpd = http.server.ThreadingHTTPServer((host, p), handler)
            return httpd, p
        except OSError:
            continue
    raise SystemExit("Tidak ada port kosong di sekitar %d" % port)


def main():
    ap = argparse.ArgumentParser(description="CardioType 3D — kuis ketik anatomi jantung & pembuluh darah")
    ap.add_argument("--desktop", action="store_true", help="buka sebagai jendela desktop (pywebview)")
    ap.add_argument("--lan", action="store_true", help="bagikan di jaringan lokal (HP di WiFi yang sama)")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true", help="jangan buka peramban otomatis")
    ap.add_argument("--cek", action="store_true", help="validasi kamus dan model, lalu keluar")
    ap.add_argument("--ekspor-kamus", metavar="CSV", help="ekspor kamus tiga bahasa ke CSV")
    ap.add_argument("--kode", nargs=2, metavar=("LEVEL", "BAHASA"), help="buat kode sesi kelas, mis. --kode L4 id")
    a = ap.parse_args()

    if a.cek:
        sys.exit(cek())
    if a.ekspor_kamus:
        return ekspor_kamus(a.ekspor_kamus)
    if a.kode:
        lv, lang = a.kode[0].upper(), a.kode[1].lower()
        if lang not in ("id", "en", "la", "mix", "any"):
            raise SystemExit("bahasa harus id, en, la, mix, atau any")
        print(f"CT-{lv}-{lang.upper()}-{to36(random.randrange(36 ** 5))}")
        return

    if not (WEB / "index.html").exists():
        raise SystemExit("Folder 'web' tidak ditemukan di samping skrip ini.")
    host = "0.0.0.0" if a.lan else "127.0.0.1"
    httpd, port = serve(host, a.port)
    url = f"http://127.0.0.1:{port}/index.html"
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    print(f"CardioType 3D v{VERSION} berjalan di {url}")
    if a.lan:
        lan = f"http://{lan_ip()}:{port}/index.html"
        print(f"Buka di HP (WiFi yang sama): {lan}")
        print_qr(lan)
        print("Di HP: menu peramban → 'Tambahkan ke layar utama' agar tampil seperti aplikasi.")

    if a.desktop:
        try:
            import webview  # pip install pywebview
        except ImportError:
            print("pywebview belum terpasang (pip install pywebview). Membuka peramban sebagai gantinya.")
        else:
            store = Path.home() / ".cardiotype3d"
            store.mkdir(exist_ok=True)
            webview.create_window("CardioType 3D", url, width=1280, height=840, min_size=(380, 560))
            try:
                webview.start(private_mode=False, storage_path=str(store))
            except TypeError:  # pywebview lama
                webview.start()
            return
    if not a.no_browser:
        webbrowser.open(url)
    print("Tekan Ctrl+C untuk berhenti.")
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        print("\nSelesai.")


if __name__ == "__main__":
    main()
