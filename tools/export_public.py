#!/usr/bin/env python3
"""
Genera deploy/dist/: la versión pública de la web, sin los PDFs ni los packs.

En lugar de copiar los ~23 GB de web/files y web/packs:
  - Cada archivo de web/files/ se sirve desde su ZIP oficial en la web de la Junta. La función
    deploy/functions/files/[[path]].js pide con una cabecera Range sólo los bytes de ese archivo,
    los descomprime y los entrega. Para eso necesita data/zmap.json con, para cada archivo:
    ZIP de origen, dónde empiezan sus datos, tamaño comprimido, método y tamaño final.
  - Los vídeos y los archivos de ZIPs que no se pueden leer enlazan al ZIP oficial (doc.zip).
  - Los packs enlazan directamente al ZIP oficial.
  - Escribe _headers (caché y CSP con el hash de los scripts en línea) y _routes.json.

Dos pasos:

  1. El mapa (deploy/zmap.json, va en el repositorio). Sólo hace falta rehacerlo cuando cambia el
     catálogo (exámenes nuevos) o la Junta cambia un ZIP:
         python tools/export_public.py --map
     Para cada ZIP usa la copia de _raw_zips/ si existe; si no, lee el índice del ZIP en la web de
     la Junta con peticiones Range (unos KB por ZIP), sin descargarlo. No hacen falta los 23 GB.
     --verify  con ZIPs locales, descomprime cada archivo y compara su CRC.
     --remote  lee todos los ZIPs de la Junta aunque estén en _raw_zips/.

  2. La web pública, sólo a partir de web/ y deploy/zmap.json (sin red, sin ZIPs, sin dependencias):
         python tools/export_public.py
     Es lo que ejecuta GitHub Actions en cada push (.github/workflows/deploy.yml).

El paso 1 necesita _raw_zips/sources.json, que escribe tools/download.py.
"""
import argparse
import base64
import hashlib
import io
import json
import re
import shutil
import struct
import sys
import threading
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "_raw_zips"
WEB = ROOT / "web"
DEPLOY = ROOT / "deploy"
DIST = DEPLOY / "dist"
MAP = DEPLOY / "zmap.json"

# Se enlazan al ZIP oficial en vez de pasar por la función (las condiciones de Cloudflare
# no permiten servir mucho vídeo desde la CDN normal).
VIDEO_EXT = {"mp4", "mkv", "avi", "mov", "wmv", "mpg", "mpeg", "webm", "m4v", "flv"}
COPY = ["index.html", "css", "js", "vendor", "data"]
UA = {"User-Agent": "Mozilla/5.0 (archivo-pau-andalucia)"}
WORKERS = 8  # peticiones simultáneas a la Junta: pocas, para no cargar su servidor


def utf8(p):
    return p.read_text(encoding="utf-8")


# ---------------------------------------------------------------------------------------- Red
def _ssl_from_system():
    # En Windows, Python no siempre tiene la raíz de la FNMT (certificado de juntadeandalucia.es)
    try:
        import truststore
        truststore.inject_into_ssl()
    except ImportError:
        pass


def http(url, method="GET", rng=None, timeout=60, tries=4):
    headers = dict(UA)
    if rng:
        headers["Range"] = f"bytes={rng[0]}-{rng[1]}"
    err = None
    for _ in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers, method=method), timeout=timeout) as r:
                body = r.read() if method == "GET" else b""
                if rng and r.status != 206:
                    raise OSError(f"el servidor no admite Range ({r.status})")
                return r, body
        except OSError as e:  # incluye URLError y timeouts
            err = e
    raise OSError(f"{url}: {err}")


_sizes, _sizes_lock = {}, threading.Lock()


def remote_size(url):
    with _sizes_lock:
        if url in _sizes:
            return _sizes[url]
    r, _ = http(url, "HEAD")
    size = int(r.headers.get("Content-Length") or 0)
    if not size:
        raise OSError(f"{url}: sin Content-Length")
    with _sizes_lock:
        _sizes[url] = size
    return size


class RemoteFile(io.RawIOBase):
    """Archivo de sólo lectura sobre HTTP con peticiones Range y bloques en caché.

    zipfile.ZipFile sólo lee el final (directorio central), así que de cada ZIP se bajan unos KB."""
    BLOCK = 64 * 1024

    def __init__(self, url, size):
        self.url, self.size, self.pos, self.blocks = url, size, 0, {}

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def _block(self, i):
        if i not in self.blocks:
            a = i * self.BLOCK
            self.blocks[i] = http(self.url, rng=(a, min(a + self.BLOCK, self.size) - 1))[1]
        return self.blocks[i]

    def read(self, n=-1):
        end = self.size if n is None or n < 0 else min(self.size, self.pos + n)
        out = bytearray()
        while self.pos < end:
            i, o = divmod(self.pos, self.BLOCK)
            chunk = self._block(i)[o:o + end - self.pos]
            if not chunk:
                break
            out += chunk
            self.pos += len(chunk)
        return bytes(out)

    def readinto(self, b):
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)


# ---------------------------------------------------------------------------------------- ZIP
class Source:
    """Un ZIP oficial: local (de _raw_zips/) o remoto (leído por Range desde la Junta)."""

    remote_only = False  # --remote: ignora _raw_zips/

    def __init__(self, name, url):
        self.name, self.url = name, url
        self.path = RAW / name
        self.local = self.path.exists() and not Source.remote_only
        self.size = self.path.stat().st_size if self.local else remote_size(url)

    def open(self):
        return zipfile.ZipFile(self.path if self.local else RemoteFile(self.url, self.size))

    def local_header(self, info):
        """Inicio de los datos y campos de la cabecera local de `info`."""
        h = self._read(info.header_offset, 30)
        if h[:4] != b"PK\x03\x04":
            raise ValueError(f"cabecera local inválida en {self.name}: {info.filename}")
        flags, method, _, _, crc, csize, usize, n, e = struct.unpack("<HHHHIIIHH", h[6:30])
        return info.header_offset + 30 + n + e, (flags, method, crc, csize, usize)

    def _read(self, start, n):
        n = min(n, self.size - start)
        if self.local:
            with open(self.path, "rb") as f:
                f.seek(start)
                return f.read(n)
        return http(self.url, rng=(start, start + n - 1))[1]


def check_entry(src, info, fields, start, verify):
    """Comprueba que la cabecera local y el directorio central coinciden (y el CRC con --verify)."""
    flags, method, crc, csize, usize = fields
    if method != info.compress_type:
        return "método distinto en la cabecera local"
    if not flags & 0x08 and csize != 0xFFFFFFFF and (crc, csize, usize) != (info.CRC, info.compress_size, info.file_size):
        return "CRC o tamaños distintos en la cabecera local"
    if verify and src.local:
        raw = src._read(start, info.compress_size)
        data = zlib.decompress(raw, -15) if info.compress_type == 8 else raw
        if zlib.crc32(data) != info.CRC:
            return "CRC distinto"
    return None


# ---------------------------------------------------------------------------------------- Paso 1: mapa
def make_map(verify):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from build import decode_name, zip_members  # noqa: E402  (sólo hace falta para el mapa)
    _ssl_from_system()

    src_file = RAW / "sources.json"
    if not src_file.exists():
        sys.exit(f"Falta {src_file}. Ejecuta antes: python tools/download.py")
    sources = json.loads(utf8(src_file))
    catalog = json.loads(utf8(WEB / "data" / "catalog.json"))

    # ZIPs por asignatura y año: se leen sus directorios centrales (en paralelo si son remotos)
    names = sorted(n for n in sources if re.match(r"sel_\d{4}_.+\.zip$", n))
    nlocal = 0 if Source.remote_only else sum((RAW / n).exists() for n in names)
    print(f"{len(names)} ZIPs: {nlocal} locales, {len(names) - nlocal} se leen de la Junta por Range")

    def read_zip(name):
        try:
            src = Source(name, sources[name])
            with src.open() as z:
                y, s = re.match(r"sel_(\d{4})_(.+)\.zip$", name).groups()
                return src, [(f"files/{y}/{s}/{safe}", info) for info, parts, safe, ext in zip_members(z, s)]
        except (zipfile.BadZipFile, ValueError) as e:  # un fallo de red (OSError) detiene el mapa
            print(f"  ZIP ilegible ({e}), sus archivos enlazarán al ZIP oficial: {name}")
            return None, []

    members, srcs, done = {}, {}, 0
    with ThreadPoolExecutor(WORKERS) as ex:
        for src, entries in ex.map(read_zip, names):
            done += 1
            if done % 50 == 0:
                print(f"  {done}/{len(names)} índices leídos")
            if src:
                srcs[src.name] = src
            for path, info in entries:
                # Si dos entradas dan la misma ruta, build.py deja en disco la última: aquí igual
                members[path] = (src, info)

    zips, zidx = [], {}

    def zip_id(name, size):
        if name not in zidx:
            zidx[name] = len(zips)
            zips.append([sources[name], size])
        return zidx[name]

    def size_of(name):
        return srcs[name].size if name in srcs else remote_size(sources[name])

    # Posición de los datos de cada archivo servido por la función (una petición pequeña por archivo)
    want = [d for d in catalog["docs"] if d["u"] in members and d["x"] not in VIDEO_EXT]

    def locate(d):
        src, info = members[d["u"]]
        try:
            start, fields = src.local_header(info)
            return d["u"], start, check_entry(src, info, fields, start, verify)
        except ValueError as e:
            return d["u"], None, str(e)

    starts, bad = {}, []
    print(f"Localizando {len(want)} archivos dentro de sus ZIPs…")
    with ThreadPoolExecutor(WORKERS) as ex:
        for i, (u, start, problem) in enumerate(ex.map(locate, want), 1):
            if i % 1000 == 0:
                print(f"  {i}/{len(want)}")
            if problem:
                bad.append(f"{u}: {problem}")
            else:
                starts[u] = start

    fmap, docs, stats = {}, {}, {"proxy": 0, "zip": 0, "fuente": 0}
    for d in catalog["docs"]:
        u = d["u"]
        local = WEB / u
        m_or = re.match(r"files/orientaciones/(.+)_(\d{4})-(\d{4})\.pdf$", u)
        if m_or:
            name = f"sel_{m_or.group(2)}-{m_or.group(3)}-Orientaciones_{m_or.group(1)}.pdf"
            if name in sources:
                size = (RAW / name).stat().st_size if (RAW / name).exists() and not Source.remote_only else remote_size(sources[name])
                fmap[u] = [zip_id(name, size), 0, size, 0, size]
                stats["proxy"] += 1
                continue
        elif u in members:
            src, info = members[u]
            if local.exists() and local.stat().st_size != info.file_size:
                bad.append(f"{u}: tamaño local {local.stat().st_size} ≠ {info.file_size} en {src.name}")
            if d["x"] not in VIDEO_EXT and u in starts:
                if info.compress_type not in (0, 8):
                    bad.append(f"{u}: método de compresión {info.compress_type} no soportado")
                else:
                    fmap[u] = [zip_id(src.name, src.size), starts[u], info.compress_size, info.compress_type, info.file_size]
                    stats["proxy"] += 1
                    continue
            docs[u] = {"u": sources[src.name], "zip": {"sz": src.size, "in": decode_name(info)}}
            stats["zip"] += 1
            continue
        # Sin ZIP legible: el ZIP oficial de su año, o la página de la Junta
        p = catalog["packs"].get(f"{d['y']}/{d['s']}")
        pk = Path(p["u"]).name if p else None
        if pk and pk in sources:
            docs[u] = {"u": sources[pk], "zip": {"sz": size_of(pk), "in": Path(u).name}}
            stats["zip"] += 1
        else:
            docs[u] = {"u": catalog["source"], "zip": {"sz": 0, "in": Path(u).name}}
            stats["fuente"] += 1

    packs = {key: sources.get(Path(p["u"]).name) for key, p in catalog["packs"].items()}

    if bad:
        print(f"{len(bad)} problemas:")
        for b in bad[:30]:
            print("  ", b)
        if any("CRC" in b or "método" in b or "cabecera" in b for b in bad):
            sys.exit("No se guarda el mapa: no coincide con los ZIP.")

    MAP.write_text(json.dumps({"generated": catalog.get("generated"), "z": zips, "f": fmap, "docs": docs, "packs": packs},
                              ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"Mapa: {MAP.relative_to(ROOT)} | {stats['proxy']} por la función, {stats['zip']} enlazan al ZIP oficial, "
          f"{stats['fuente']} a la página de la Junta | {len(zips)} ZIPs de origen")


# ---------------------------------------------------------------------------------------- Paso 2: dist
def csp_header(index_html):
    hashes = [
        "'sha256-" + base64.b64encode(hashlib.sha256(m.encode()).digest()).decode() + "'"
        for m in re.findall(r"<script>(.*?)</script>", index_html, re.S)
    ]
    return "; ".join([
        "default-src 'self'",
        "script-src 'self' " + " ".join(hashes),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "media-src 'self'",
        "connect-src 'self'",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ])


def build_dist():
    if not MAP.exists():
        sys.exit(f"Falta {MAP.relative_to(ROOT)}. Genéralo con: python tools/export_public.py --map")
    zm = json.loads(utf8(MAP))
    catalog = json.loads(utf8(WEB / "data" / "catalog.json"))

    missing = []
    for d in catalog["docs"]:
        if d["u"] in zm["f"]:
            continue
        if d["u"] in zm["docs"]:
            d.update(zm["docs"][d["u"]])
        else:
            missing.append(d["u"])
    if missing:
        sys.exit(f"El mapa no cubre {len(missing)} documentos del catálogo (p. ej. {missing[0]}).\n"
                 "Has reconstruido el catálogo: regenera el mapa con  python tools/export_public.py --map")

    for key in list(catalog["packs"]):
        url = zm["packs"].get(key)
        if url:
            catalog["packs"][key]["u"] = url
        else:
            del catalog["packs"][key]
    for s in catalog["subjects"]:
        if s.get("pack"):
            s["pack"] = catalog["packs"].get(f"all/{s['id']}")

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)
    for name in COPY:
        src = WEB / name
        (shutil.copytree if src.is_dir() else shutil.copy2)(src, DIST / name)
    (DIST / "data" / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (DIST / "data" / "zmap.json").write_text(json.dumps({"z": zm["z"], "f": zm["f"]}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    index_html = utf8(WEB / "index.html")
    (DIST / "_headers").write_text(f"""/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: {csp_header(index_html)}

/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/data/zmap.json
  Cache-Control: no-store
""", encoding="utf-8")
    (DIST / "_routes.json").write_text(json.dumps({"version": 1, "include": ["/files/*"], "exclude": []}), encoding="utf-8")

    files = [p for p in DIST.rglob("*") if p.is_file()]
    big = [p for p in files if p.stat().st_size > 25 * 1024 * 1024]
    total = sum(p.stat().st_size for p in files)
    print(f"dist: {len(files)} archivos, {total / 1e6:.1f} MB | {len(zm['f'])} por la función, {len(zm['docs'])} enlazados")
    if big:
        sys.exit("Archivos de más de 25 MB (Cloudflare Pages no los acepta): " + ", ".join(map(str, big)))
    if len(files) > 20000:
        sys.exit(f"{len(files)} archivos: Cloudflare Pages admite 20 000 como máximo")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--map", action="store_true", help="regenera deploy/zmap.json (ZIPs locales o por Range desde la Junta)")
    ap.add_argument("--verify", action="store_true", help="con --map y ZIPs locales: comprueba el CRC de cada archivo")
    ap.add_argument("--remote", action="store_true", help="con --map: lee todos los ZIPs de la Junta aunque estén en _raw_zips/")
    args = ap.parse_args()
    Source.remote_only = args.remote
    if args.map:
        make_map(args.verify)
    build_dist()


if __name__ == "__main__":
    main()
