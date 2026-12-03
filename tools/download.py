#!/usr/bin/env python3
"""
Descarga (o actualiza) todos los exámenes publicados por la Junta de Andalucía
en _raw_zips/. Sólo baja lo que falta o lo que ha cambiado de tamaño.

Uso:  python3 tools/download.py [--workers 6]
Después:  python3 tools/build.py
"""
import argparse
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# En Windows, Python no siempre tiene la raíz de la FNMT (certificado de juntadeandalucia.es) y falla con
# CERTIFICATE_VERIFY_FAILED. truststore verifica con el almacén del sistema: pip install truststore
try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

BASE = "https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/"
PAGE = BASE + "?q=grados&d=g_b_examenes_anteriores.php"
RAW = Path(__file__).resolve().parent.parent / "_raw_zips"
UA = {"User-Agent": "Mozilla/5.0 (archivo-pau-andalucia)"}


def links():
    html = urllib.request.urlopen(urllib.request.Request(PAGE, headers=UA), timeout=60).read().decode("latin-1")
    found = sorted(set(re.findall(r"""href=["']([^"']+\.(?:zip|pdf))["']""", html, re.I)))
    # Los packs anuales completos (sel_AAAA.zip) duplican los de cada asignatura
    return [l for l in found if not re.search(r"/sel_\d{4}\.zip$", l)]


def save_sources(rels):
    """Guarda la URL oficial de cada archivo en _raw_zips/sources.json (la usa export_public.py)."""
    import json
    src = {rel.rsplit("/", 1)[-1]: BASE + rel for rel in rels}
    (RAW / "sources.json").write_text(json.dumps(src, ensure_ascii=False, indent=1, sort_keys=True))
    return src


def fetch(rel):
    name = rel.rsplit("/", 1)[-1]
    dest = RAW / name
    url = BASE + rel
    try:
        head = urllib.request.urlopen(urllib.request.Request(url, headers=UA, method="HEAD"), timeout=60)
        size = int(head.headers.get("Content-Length") or 0)
        if dest.exists() and size and dest.stat().st_size == size:
            return name, "ok"
        tmp = dest.with_suffix(dest.suffix + ".part")
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r, open(tmp, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        tmp.replace(dest)
        return name, "descargado"
    except Exception as e:  # noqa: BLE001
        return name, f"ERROR {e}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=6)
    args = ap.parse_args()
    RAW.mkdir(exist_ok=True)
    ls = links()
    print(f"{len(ls)} enlaces encontrados")
    save_sources(ls)
    errors = 0
    with ThreadPoolExecutor(args.workers) as ex:
        for name, st in ex.map(fetch, ls):
            if st != "ok":
                print(f"  {st:12} {name}")
            errors += st.startswith("ERROR")
    print("Listo." + (f" {errors} errores." if errors else ""))
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
