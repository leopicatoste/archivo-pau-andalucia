#!/usr/bin/env python3
"""
Datos para la calculadora de nota de admisión: ponderaciones y notas de corte.

- Ponderaciones: tablas del BOJA (curso 2026-27 y siguientes) y su modificación de 2026.
  Las tablas usan una fuente sin mapa Unicode, así que se decodifican por id de glifo.
- Notas de corte: CSV oficial del Distrito Único Andaluz (últimos cursos).

Uso:  .venv/bin/python tools/admision.py
Salida: web/data/admision.json
"""
import csv
import difflib
import io
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

import pymupdf

# En Windows, Python no siempre tiene la raíz de la FNMT (certificado de juntadeandalucia.es) y falla con
# CERTIFICATE_VERIFY_FAILED. truststore verifica con el almacén del sistema: pip install truststore
try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "admision"
OUT = ROOT / "web" / "data" / "admision.json"
UA = {"User-Agent": "Mozilla/5.0 (archivo-pau-andalucia)"}

BOJA = [  # el posterior corrige o añade grados al anterior
    ("2025", "https://www.juntadeandalucia.es/boja/2025/192/BOJA25-192-00012-13165-01_00326763.pdf"),
    ("2026", "https://www.juntadeandalucia.es/boja/2026/112/BOJA26-112-00004-7834-01_00339069.pdf"),
]
SGUIT = "https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/"
CORTES_URL = SGUIT + "g_not_cor_anteriores_csv.php"
CORTES_PAGE = SGUIT + "?q=grados&d=g_not_cor_anteriores_top.php"
CORTES_YEARS = [2026, 2025, 2024]

# Columna del BOJA -> asignatura del archivo (None = no hay exámenes en el archivo)
MATERIAS = [  # se prueba en orden; la primera clave contenida en la cabecera gana
    ("empresa", "empresa_diseno"), ("aplicadas", "matematicas_aplicadas"), ("istoria de la musica", "historia_musica"),
    ("istoria del arte", "historia_arte"), ("dib.tecn", "dibujo_tecnico_aplicado"), ("aplicado", "dibujo_tecnico_aplicado"),
    ("analisis musical", "analisis_musical"), ("artes escenicas", "artes_escenicas"), ("biologia", "biologia"),
    ("ciencias generales", "ciencias_generales"), ("coro", "coro_tecnica"), ("dibujo artistico", "dibujo_artistico"),
    ("dibujo tecnico ii", "dibujo_tecnico"), ("diseno", "diseno"),
    ("fisica", "fisica"), ("fundamentos artisticos", "fundamentos_artisticos"),
    ("geografia", "geografia"), ("geologia", "geologia_ciencias_ambientales"), ("griego", "griego"),
    ("latin", "latin"),
    ("literatura dramatica", "literatura_dramatica"),
    ("matematicas ii", "matematicas"), ("movimientos", "movimientos_culturales"), ("quimica", "quimica"),
    ("expresion grafico", "tecnicas_expresion_grafica"), ("tecnologia", "tecnnologia_ingenieria"),
    ("segunda lengua", "segunda_lengua"),
]
RAMAS = {"AyH": "Artes y Humanidades", "C": "Ciencias", "IyA": "Ingeniería y Arquitectura",
         "SD": "Ciencias de la Salud", "CS": "Ciencias de la Salud", "SyJ": "Ciencias Sociales y Jurídicas"}

# --- decodificación de glifos (fuente SourceSansPro incrustada sin ToUnicode) ---
GLYPH = {1: " ", 316: "í", 354: "ó", 1705: "+", 249: "á", 285: "é", 347: "ñ", 402: "ú", 405: "ü", 1102: ".",
         1123: "-", 1104: ":", 157: "Ó", 55: "Á", 1136: "(", 1137: ")", 1103: ",", 1058: "0", 1059: "1", 1060: "2"}
GLYPH.update({g: str(3 + i) for i, g in enumerate(range(1061, 1068))})
GLYPH.update({g: chr(g + 63) for g in range(2, 28)})
GLYPH.update({g: chr(g + 69) for g in range(28, 54)})
# El glifo 32 es la «e», pero el PDF lo reutiliza para la «H» y como separador entre palabras:
# se resuelve al limpiar el nombre.
H_WORDS = ("istori", "uman", "isp", "otel", "idr", "ospital", "abla")


def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"\s+", " ", "".join(c for c in s if unicodedata.category(c) != "Mn")).strip()


def fetch(url, name, data=None):
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / name
    if not f.exists():
        req = urllib.request.Request(url, headers=UA, data=urllib.parse.urlencode(data).encode() if data else None)
        f.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    return f


def spans(pdf):
    out = []
    for pn, page in enumerate(pymupdf.open(pdf)):
        rd = page.get_text("rawdict", flags=pymupdf.TEXT_CID_FOR_UNKNOWN_UNICODE)
        for b in rd["blocks"]:
            for ln in b.get("lines", []):
                for s in ln["spans"]:
                    if not s["chars"] or "SourceSans" not in s["font"]:
                        continue
                    ch = s["chars"]
                    txt = "".join(GLYPH.get(ord(c["c"]), "") for c in ch)
                    out.append((pn, ch[0]["bbox"][0], ch[0]["bbox"][1], ch[-1]["bbox"][2], ch[0]["bbox"][3],
                                ln["dir"][0] > 0.5, txt))
    return out


LETTER = "A-Za-zÁÉÍÓÚáéíóúñÑü"
SHORT = {"y", "de", "del", "la", "las", "los", "en", "para", "e", "el"}


def clean_name(s):
    s = re.sub(rf"(?<![{LETTER}])e(?=(?:" + "|".join(H_WORDS) + "))", "H", s)
    s = re.sub(rf"(?<![{LETTER}])e(?=[A-ZÁÉÍÓÚ+])", " ", s)
    s = re.sub(r"(?<=[+])e", " ", s)
    toks = []
    for t in s.split():
        if len(t) > 1 and t[0] == "e" and t[1:] in SHORT:
            t = t[1:]
        toks.append(t)
    keep = [t for i, t in enumerate(toks) if t != "e" or (i + 1 < len(toks) and i > 0 and re.match(r"[Ii]|[Hh]i", toks[i + 1]))]
    s = " ".join(keep)
    s = re.sub(r"\s*\+\s*", " + ", s)
    s = re.sub(r"^Grado (en|de) ", "", s)
    s = re.sub(r"\+ Grado (en|de) ", "+ ", s)
    s = re.sub(r"^e ", "", s.replace("Bioteconología", "Biotecnología"))
    return s.strip()


def parse_boja(pdf):
    S = spans(pdf)
    doc = pymupdf.open(pdf)
    rows = []
    for pn in sorted({s[0] for s in S}):
        horiz = [s for s in S if s[0] == pn and s[5]]
        hdr = sorted([s for s in S if s[0] == pn and not s[5] and len(s[6].strip()) > 2], key=lambda s: s[1])
        if len(hdr) < 20:
            continue
        rama_h = next(h for h in hdr if h[6].startswith("Rama"))
        cols = []
        for h in hdr:
            if h is rama_h:
                continue
            if cols and h[1] - cols[-1][0] < 8:
                cols[-1][1] += " " + h[6].strip()
            else:
                cols.append([h[1], h[6].strip()])
        col_ids = []
        for _, label in cols:
            n = norm(label)
            col_ids.append(next((sid for k, sid in MATERIAS if k in n), None))
        nx = min(s[1] for s in horiz if s[6].startswith("Grado"))
        ys = sorted(round(d["rect"].y0, 1) for d in doc[pn].get_drawings()
                    if d["rect"].width > 40 and d["rect"].height < 1.5 and d["rect"].x0 < nx + 5)
        lines = []
        for y in ys:
            if not lines or y - lines[-1] > 3:
                lines.append(y)
        for a, b in zip(lines, lines[1:]):
            inb = [s for s in horiz if a - 1 < (s[2] + s[4]) / 2 < b + 1]
            raw = " ".join(s[6] for s in sorted([s for s in inb if s[1] < rama_h[1] - 4],
                                                key=lambda s: (round(s[2]), s[1])))
            rtxt = " ".join(s[6] for s in inb if rama_h[1] - 8 < s[1] < rama_h[3] + 2)
            m = re.search(r"\b((?:Ay[eH]|C|IyA|SD|CS|SyJ)(?:\+(?:Ay[eH]|C|IyA|SD|CS|SyJ))+)(?![a-z])", raw)
            if m:  # rama compuesta desbordada a la columna del nombre
                rtxt += " " + m.group(1)
                raw = raw.replace(m.group(1), " ")
            rama = [r.replace("Aye", "AyH") for r in re.findall(r"Ay[eH]|IyA|SyJ|SD|CS|C", rtxt)]
            vals = {}
            for s in inb:
                if re.fullmatch(r"0,[12]\s*", s[6]):
                    i = min(range(len(cols)), key=lambda i: abs(cols[i][0] - s[1]))
                    if col_ids[i]:
                        vals[col_ids[i]] = float(s[6].strip().replace(",", "."))
            name = clean_name(raw)
            if name and name != "Grado" and vals:
                rows.append({"g": name, "r": "+".join(dict.fromkeys(rama)), "p": vals})
    return rows


def parse_cortes(path, year):
    txt = path.read_bytes().decode("latin-1").lstrip("\t").lstrip("ï»¿").lstrip("﻿")
    out = []
    for r in csv.DictReader(io.StringIO(txt), delimiter=";"):
        r = {norm(k).strip('"﻿'): (v or "").strip() for k, v in r.items() if k}
        g = r.get("general", "")
        m = re.match(r"([\d,]+)\s*(.*)", g)
        if not r.get("grado") or not m:
            continue
        out.append({"y": year, "u": r.get("universidad", "").title(), "g": r["grado"], "c": r.get("centro", "").title(),
                    "a": r.get("area", ""), "n": float(m.group(1).replace(",", ".")), "f": m.group(2) or None})
    return out


def main():
    grados = {}
    for tag, url in BOJA:
        for row in parse_boja(fetch(url, f"boja{tag}.pdf")):
            # la tabla posterior sustituye a la anterior; la clave ignora la «y» (a veces se pierde)
            k = re.sub(r"\s+", " ", re.sub(r"\by\b", " ", norm(row["g"]))).strip()
            if k in grados and len(grados[k]["g"]) > len(row["g"]) and tag == "2026":
                row["g"] = grados[k]["g"]
            grados[k] = row
    print(len(grados), "grados con ponderaciones")

    cortes = []
    for y in CORTES_YEARS:
        try:
            cortes += parse_cortes(fetch(CORTES_URL, f"cortes{y}.csv",
                                         {"univpet": "", "titulpet": "", "anio": y, "familia": ""}), y)
        except Exception as e:  # noqa: BLE001
            print("  notas de corte", y, "no disponibles:", e)
    print(len(cortes), "notas de corte")

    # enlaza cada nota de corte con su fila de ponderaciones
    keys = list(grados)
    def key_of(name):
        n = norm(name)
        n = re.sub(r"\(.*?\)|\*.*?\*", " ", n)
        n = re.sub(r"\b(formacion |ensenanza |itinerario |grupo )?(bilingue|dual|virtual|no presencial)\b|\. *$", " ", n)
        n = re.sub(r"^(grado en|grado de|doble grado en) ", "", n)
        n = re.sub(r"\s*\+\s*", " + ", n)
        return re.sub(r"\s+", " ", re.sub(r"\by\b", " ", n)).strip()
    cache = {}
    for c in cortes:
        k = key_of(c["g"])
        if k not in cache:
            if k in grados:
                cache[k] = k
            else:
                best = difflib.get_close_matches(k, keys, n=1, cutoff=0.86)
                cache[k] = best[0] if best else None
        c["k"] = keys.index(cache[k]) if cache[k] else None
    linked = sum(1 for c in cortes if c["k"] is not None)
    print(f"  {linked}/{len(cortes)} enlazadas con ponderaciones")

    OUT.write_text(json.dumps({
        "source": {"ponderaciones": [u for _, u in BOJA], "cortes": CORTES_PAGE},
        "ramas": RAMAS,
        "grados": [grados[k] for k in keys],
        "cortes": cortes,
    }, ensure_ascii=False, separators=(",", ":")))
    print("->", OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
