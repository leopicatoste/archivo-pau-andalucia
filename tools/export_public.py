#!/usr/bin/env python3
"""
Genera deploy/dist/: la versión pública de la web, sin los PDFs ni los packs.

En lugar de copiar los ~23 GB de web/files y web/packs:
  - Cada archivo de web/files/ se sirve desde su ZIP oficial en la web de la Junta. La función
    deploy/functions/files/[[path]].js pide con una cabecera Range sólo los bytes de ese archivo,
    los descomprime y los entrega. Para eso escribe data/zmap.json con, para cada archivo:
    ZIP de origen, dónde empiezan sus datos, tamaño comprimido, método y tamaño final.
  - Los vídeos y los archivos de ZIPs que no se pueden leer enlazan al ZIP oficial (doc.zip).
  - Los packs enlazan directamente al ZIP oficial.
  - Escribe _headers (caché y CSP con el hash de los scripts en línea) y _routes.json.

Uso:  python3 tools/export_public.py [--verify]
      --verify  descomprime cada archivo desde el ZIP local con los datos del mapa y compara su CRC.

Necesita _raw_zips/sources.json, que escribe tools/download.py.
"""
import argparse
import base64
import hashlib
import json
import re
import shutil
import struct
import sys
import zipfile
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import decode_name, zip_members  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "_raw_zips"
WEB = ROOT / "web"
DEPLOY = ROOT / "deploy"
DIST = DEPLOY / "dist"

# Se enlazan al ZIP oficial en vez de pasar por la función (las condiciones de Cloudflare
# no permiten servir mucho vídeo desde la CDN normal).
VIDEO_EXT = {"mp4", "mkv", "avi", "mov", "wmv", "mpg", "mpeg", "webm", "m4v", "flv"}
COPY = ["index.html", "css", "js", "vendor", "data"]


def data_start(path, info):
    """Posición donde empiezan los datos comprimidos de `info` dentro del zip `path`."""
    with open(path, "rb") as f:
        f.seek(info.header_offset)
        h = f.read(30)
    if h[:4] != b"PK\x03\x04":
        raise ValueError(f"cabecera local inválida en {path.name}: {info.filename}")
    n, e = struct.unpack("<HH", h[26:30])
    return info.header_offset + 30 + n + e


def verify_entry(path, start, csize, method, crc):
    with open(path, "rb") as f:
        f.seek(start)
        raw = f.read(csize)
    data = zlib.decompress(raw, -15) if method == 8 else raw
    return zlib.crc32(data) == crc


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true", help="comprueba el CRC de cada archivo con los datos del mapa")
    args = ap.parse_args()

    src_file = RAW / "sources.json"
    if not src_file.exists():
        sys.exit(f"Falta {src_file}. Ejecuta antes: python3 tools/download.py")
    sources = json.loads(src_file.read_text())
    catalog = json.loads((WEB / "data" / "catalog.json").read_text())

    # Archivo de web/files/ -> (zip local, ZipInfo), con la misma ruta que calcula build.py
    members = {}
    for f in sorted(RAW.glob("sel_*.zip")):
        m = re.match(r"sel_(\d{4})_(.+)\.zip$", f.name)
        if not m:
            continue
        try:
            z = zipfile.ZipFile(f)
        except zipfile.BadZipFile:
            print("  ZIP ilegible, sus archivos enlazarán al ZIP oficial:", f.name)
            continue
        y, s = m.groups()
        for info, parts, safe, ext in zip_members(z, s):
            # Si dos entradas dan la misma ruta, build.py deja en disco la última: aquí igual
            members[f"files/{y}/{s}/{safe}"] = (f, info)

    zips, zidx = [], {}

    def zip_id(path):
        if path.name not in zidx:
            zidx[path.name] = len(zips)
            zips.append([sources[path.name], path.stat().st_size])
        return zidx[path.name]

    def pack_of(d):
        p = catalog["packs"].get(f"{d['y']}/{d['s']}")
        return RAW / Path(p["u"]).name if p else None

    fmap, stats, bad = {}, {"proxy": 0, "zip": 0, "fuente": 0}, []
    for d in catalog["docs"]:
        u = d["u"]
        local = WEB / u
        m_or = re.match(r"files/orientaciones/(.+)_(\d{4})-(\d{4})\.pdf$", u)
        if m_or:
            raw = RAW / f"sel_{m_or.group(2)}-{m_or.group(3)}-Orientaciones_{m_or.group(1)}.pdf"
            if raw.name in sources:
                size = raw.stat().st_size
                fmap[u] = [zip_id(raw), 0, size, 0, size]
                stats["proxy"] += 1
                continue
        elif u in members:
            zf, info = members[u]
            if local.exists() and local.stat().st_size != info.file_size:
                bad.append(f"{u}: tamaño local {local.stat().st_size} ≠ {info.file_size} en {zf.name}")
            if d["x"] not in VIDEO_EXT:
                start = data_start(zf, info)
                if info.compress_type not in (0, 8):
                    bad.append(f"{u}: método de compresión {info.compress_type} no soportado")
                elif args.verify and not verify_entry(zf, start, info.compress_size, info.compress_type, info.CRC):
                    bad.append(f"{u}: CRC distinto")
                else:
                    fmap[u] = [zip_id(zf), start, info.compress_size, info.compress_type, info.file_size]
                    stats["proxy"] += 1
                    continue
            d["u"] = sources[zf.name]
            d["zip"] = {"sz": zf.stat().st_size, "in": decode_name(info)}
            stats["zip"] += 1
            continue
        # Sin ZIP legible: el ZIP oficial de su año, o la página de la Junta
        pk = pack_of(d)
        if pk and pk.name in sources:
            d["u"] = sources[pk.name]
            d["zip"] = {"sz": pk.stat().st_size, "in": Path(u).name}
            stats["zip"] += 1
        else:
            d["u"] = catalog["source"]
            d["zip"] = {"sz": 0, "in": Path(u).name}
            stats["fuente"] += 1

    # Packs: enlace directo al ZIP oficial
    for key, p in list(catalog["packs"].items()):
        name = Path(p["u"]).name
        if name in sources:
            p["u"] = sources[name]
        else:
            del catalog["packs"][key]
    for s in catalog["subjects"]:
        if s.get("pack"):
            s["pack"] = catalog["packs"].get(f"all/{s['id']}")

    if bad:
        print(f"{len(bad)} problemas:")
        for b in bad[:30]:
            print("  ", b)
        if any("CRC" in b or "método" in b for b in bad):
            sys.exit("No se publica: el mapa no coincide con los ZIP locales.")

    # ---------------- Salida ----------------
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)
    for name in COPY:
        src = WEB / name
        (shutil.copytree if src.is_dir() else shutil.copy2)(src, DIST / name)
    (DIST / "data" / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")))
    (DIST / "data" / "zmap.json").write_text(json.dumps({"z": zips, "f": fmap}, ensure_ascii=False, separators=(",", ":")))

    index_html = (WEB / "index.html").read_text()
    (DIST / "_headers").write_text(f"""/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: {csp_header(index_html)}

/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/data/zmap.json
  Cache-Control: no-store
""")
    (DIST / "_routes.json").write_text(json.dumps({"version": 1, "include": ["/files/*"], "exclude": []}))

    big = [p for p in DIST.rglob("*") if p.is_file() and p.stat().st_size > 25 * 1024 * 1024]
    total = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
    nfiles = sum(1 for p in DIST.rglob("*") if p.is_file())
    print(f"Documentos: {stats['proxy']} por la función, {stats['zip']} enlazan al ZIP oficial, "
          f"{stats['fuente']} a la página de la Junta")
    print(f"ZIPs de origen: {len(zips)} | dist: {nfiles} archivos, {total / 1e6:.1f} MB")
    if big:
        sys.exit("Archivos de más de 25 MB (Cloudflare Pages no los acepta): " + ", ".join(map(str, big)))
    if nfiles > 20000:
        sys.exit(f"{nfiles} archivos: Cloudflare Pages admite 20 000 como máximo")


if __name__ == "__main__":
    main()
