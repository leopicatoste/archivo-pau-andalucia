#!/usr/bin/env python3
"""
Construye el archivo web a partir de los zips oficiales descargados.

  1. Extrae cada zip de _raw_zips/ a web/files/<año>/<asignatura>/...
  2. Clasifica cada archivo (examen, criterios, orientaciones, audio, otro)
     y su convocatoria (Junio/Septiembre/Ordinaria/Extraordinaria, titular,
     suplente, reserva...).
  3. Empareja cada examen con sus criterios de corrección.
  4. Extrae el texto de los PDF (buscador y análisis) y segmenta los
     ejercicios (generador de simulacros).
  5. Escribe web/data/catalog.json, web/data/text/<asig>.json y
     web/data/ex/<asig>.json

Uso:  python tools/build.py            (requiere PyMuPDF: pip install pymupdf)
"""
import difflib
import sys as _sys
_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import hashlib
import json
import os
import re
import shutil
import sys
import unicodedata
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glyphs import fix_tree  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "_raw_zips"
WEB = ROOT / "web"
FILES = WEB / "files"
PACKS = WEB / "packs"
DATA = WEB / "data"
CACHE = ROOT / ".cache" / "pdf"

SUBJECTS = {
    # id: (nombre, área)
    "lengua_castellana": ("Lengua Castellana y Literatura II", "comun"),
    "historia_espana": ("Historia de España", "comun"),
    "historia_filosofia": ("Historia de la Filosofía", "comun"),
    "ingles": ("Inglés", "lenguas"),
    "frances": ("Francés", "lenguas"),
    "aleman": ("Alemán", "lenguas"),
    "italiano": ("Italiano", "lenguas"),
    "portugues": ("Portugués", "lenguas"),
    "matematicas": ("Matemáticas II", "ciencias"),
    "fisica": ("Física", "ciencias"),
    "quimica": ("Química", "ciencias"),
    "biologia": ("Biología", "ciencias"),
    "dibujo_tecnico": ("Dibujo Técnico II", "ciencias"),
    "tecnnologia_ingenieria": ("Tecnología e Ingeniería II", "ciencias"),
    "geologia_ciencias_ambientales": ("Geología y Ciencias Ambientales", "ciencias"),
    "ciencias_tierra": ("Ciencias de la Tierra y Medioambientales", "ciencias"),
    "ciencias_generales": ("Ciencias Generales", "ciencias"),
    "matematicas_aplicadas": ("Matemáticas Aplicadas a las CCSS II", "sociales"),
    "geografia": ("Geografía", "sociales"),
    "historia_arte": ("Historia del Arte", "sociales"),
    "latin": ("Latín II", "sociales"),
    "griego": ("Griego II", "sociales"),
    "empresa_diseno": ("Empresa y Diseño de Modelos de Negocio", "sociales"),
    "dibujo_artistico": ("Dibujo Artístico II", "artes"),
    "dibujo_tecnico_aplicado": ("Dibujo Técnico Aplicado a las Artes Plásticas y al Diseño II", "artes"),
    "diseno": ("Diseño", "artes"),
    "fundamentos_arte": ("Fundamentos del Arte II", "artes"),
    "fundamentos_artisticos": ("Fundamentos Artísticos", "artes"),
    "historia_musica": ("Historia de la Música y de la Danza", "artes"),
    "analisis_musical": ("Análisis Musical II", "artes"),
    "artes_escenicas": ("Artes Escénicas", "artes"),
    "coro_tecnica": ("Coro y Técnica Vocal II", "artes"),
    "literatura_dramatica": ("Literatura Dramática", "artes"),
    "movimientos_culturales": ("Movimientos Culturales y Artísticos", "artes"),
    "tecnicas_expresion_grafica": ("Técnicas de Expresión Gráfico-Plástica", "artes"),
}
COLORS = {
    "comun": ["#0f7b5c", "#16805f", "#1c6e52"],
    "ciencias": ["#2c5fd6", "#3a6fe0", "#2350b5", "#4a7be8", "#1f4fa8", "#5b6ee8", "#2d6cc2", "#3557c4", "#4466d0"],
    "sociales": ["#b5532a", "#c0612f", "#a64822", "#cc6a36", "#9a4520"],
    "lenguas": ["#7b3fb5", "#8a4cc4", "#6b34a0", "#9658cc", "#5e2c90"],
    "artes": ["#c2366b", "#cf4479", "#b02c5f", "#d65287", "#9d2754", "#c8457a", "#b83a6a", "#d1608f", "#a8305d", "#e06c97", "#bb4475", "#ad3765"],
}

GENERIC_STOP = set("""ejercicio ejercicios puntos punto pregunta preguntas cuestion cuestiones apartado apartados calcule calcula
determine determina razone razonando justifique indique explique halle halla sabiendo siguiente siguientes valor valores opcion
bloque responda resuelva elija sobre entre donde tiene tienen cada para como esta este estos estas desde hasta cuando cual cuales
dicha dicho dichos dichas puede pueden debe deben respecto mediante segun tambien ademas ambos ambas solo solamente datos dato""".split())

SKIP_EXT = {"db", "ttf", "otf", "ds_store", "ini", "lnk", "tmp"}
AUDIO_EXT = {"mp3", "wav", "ogg", "m4a", "wma", "aac", "mid", "midi"}
IMG_EXT = {"jpg", "jpeg", "png", "gif", "tif", "tiff", "bmp", "webp"}


def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def norm(s):
    return strip_accents(s).lower()


def slug(s):
    s = strip_accents(s)
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_")
    return s or "x"


def decode_name(info):
    n = info.filename
    if not (info.flag_bits & 0x800):
        try:
            n = n.encode("cp437").decode("cp850")
        except Exception:
            pass
    return n.replace("\\", "/")


def zip_members(z, s):
    """Archivos útiles de un zip de la asignatura `s`: (info, partes de la ruta, ruta segura, extensión).

    La ruta segura es la que tiene el archivo bajo web/files/<año>/<s>/. La usan build.py y
    export_public.py, así que las dos tienen que calcularla igual."""
    for info in z.infolist():
        if info.is_dir():
            continue
        rel = decode_name(info)
        parts = [p for p in rel.split("/") if p]
        if any(p.startswith("__MACOSX") or p.startswith(".") for p in parts):
            continue
        ext = Path(rel).suffix.lower().lstrip(".")
        if ext in SKIP_EXT or not ext or Path(rel).name.lower() in ("thumbs.db", "desktop.ini"):
            continue
        # Ruta relativa sin el directorio raíz redundante del zip
        if len(parts) > 1 and (parts[0].startswith("sel_") or norm(parts[0]).replace(" ", "_") in (s, s.split("_")[0]) or s.split("_")[0] in norm(parts[0])):
            parts = parts[1:]
        yield info, parts, "/".join(slug(p) for p in parts), ext


# --------------------------------------------------------------------------
# Clasificación por nombre de archivo
# --------------------------------------------------------------------------
RE_CR = re.compile(r"criteri|soluci|correc|\(key\)|\bkey\b|(?:^|[\s_-])cr(?:$|[\s_.-])|(?:^|_)c_\d|answer|clave|propuesta.*resp|resuelt")
RE_OR = re.compile(r"orientacion|directrices|informacion|instrucciones generales|estructura|ponencia|temario|ejemplo de examen|modelo de examen")
RE_EX = re.compile(r"exam|enunciad|prueba|impreso|(?:^|[\s_-])ex(?:$|[\s_.-])|(?:^|_)p_\d|cuestionario|ejercicio")


def classify_kind(relpath, ext):
    n = norm(relpath)
    base = norm(Path(relpath).name)
    if ext in AUDIO_EXT:
        return "au"
    if ext in IMG_EXT:
        return "ot"
    if RE_OR.search(base) and not RE_EX.search(base):
        return "or"
    if RE_CR.search(base):
        return "cr"
    if RE_EX.search(base):
        return "ex"
    # Directorio con indicio
    if RE_CR.search(n.rsplit("/", 1)[0] if "/" in n else ""):
        return "cr"
    return "?"  # se decidirá con el texto


def conv_info(relpath, year):
    """Devuelve (orden, etiqueta) de la convocatoria a partir de la ruta."""
    n = norm(relpath)
    n = re.sub(r"[_\-/.()]+", " ", n)
    n = re.sub(r"\s+", " ", n)
    words = set(n.split())

    sess = None
    if re.search(r"\b(junio|jun|ordinaria|ord|ordin)\b", n):
        sess = "J"
    if re.search(r"\b(septiembre|sept|sep|setiembre|julio|jul|extraordinaria|extra|extr|extraord)\b", n):
        sess = "S" if sess is None or n.find("extra") >= 0 or "sept" in n or "julio" in n else sess
    role = None
    sup_n = ""
    m = re.search(r"\bsuplen(?:te|mente)s?\s*([12])?\b|\bsupl\b", n)
    if m:
        role = "SU"
        sup_n = m.group(1) or "" if m.lastindex else ""
    if re.search(r"\btitular(es)?\b|\btit\b", n):
        role = role or "T"
    # 2023-2025: "Titular-A" / "Suplente1-B" -> A = ordinaria, B = extraordinaria
    if year >= 2023 and sess is None:
        m2 = re.search(r"\b(?:titular|suplente\s*[12]?)\s+([ab])\b", n)
        if m2:
            sess = "J" if m2.group(1) == "a" else "S"
    m = re.search(r"\b(reserva|reser|res)\s*([ab12])\b", n) or re.search(r"\b(r)([ab])\b", n)
    if m:
        role = "R" + m.group(2).upper().replace("1", "A").replace("2", "B")
    elif re.search(r"\breserva|\breser\b", n):
        role = "R"
    if re.search(r"\bcoincidente", n):
        role = "CO"

    new = year >= 2020
    sess_lbl = {"J": "Ordinaria" if new else "Junio", "S": "Extraordinaria" if new else "Septiembre"}
    role_lbl = {"T": "Titular", "SU": "Suplente", "RA": "Reserva A", "RB": "Reserva B", "R": "Reserva", "CO": "Coincidente"}

    if sess is None and role is None:
        m = re.search(r"modelo\s*(\d+)", n)
        if m:
            return 50 + int(m.group(1)), f"Modelo {m.group(1)}"
        return 90, None
    if role in ("RA", "RB", "R") and (year < 2020 or sess is None):
        order = {"RA": 30, "RB": 31, "R": 32}[role]
        lbl = role_lbl[role]
        if sess and year >= 2020:
            lbl = f"{sess_lbl[sess]} · {lbl}"
        return order, lbl
    role = role or "T"
    if role == "SU" and sup_n:
        role_lbl["SU"] = f"Suplente {sup_n}"
    if sess is None:
        return 40, role_lbl[role]
    base = 0 if sess == "J" else 10
    order = base + {"T": 1, "SU": 2, "CO": 3, "RA": 4, "RB": 5, "R": 4}[role] + (0.5 if sup_n == "2" else 0)
    return order, f"{sess_lbl[sess]} · {role_lbl[role]}"


KIND_TOKENS = re.compile(
    r"criterios?|soluci[oó]n(es)?|correcci[oó]n|correc|examen(es)?|exam|key|impreso|corregido|rev|"
    r"\b(cr|ex|c|p)\b|andaluc[ií]a|and|ugr|ua|enunciados?|propuesta|prueba", re.I)


def stem_key(relpath):
    st = norm(Path(relpath).stem)
    st = KIND_TOKENS.sub(" ", st)
    st = re.sub(r"[^a-z0-9]+", " ", st)
    return re.sub(r"\s+", " ", st).strip()


# --------------------------------------------------------------------------
# Análisis de PDF (texto + segmentación de ejercicios). Se ejecuta en paralelo.
# --------------------------------------------------------------------------
ORD = {"primer": 1, "primera": 1, "primero": 1, "segunda": 2, "segundo": 2, "tercera": 3, "tercer": 3, "tercero": 3,
       "cuarta": 4, "cuarto": 4, "quinta": 5, "quinto": 5, "sexta": 6, "sexto": 6}
HDR_PATTERNS = [
    # (nombre, regex sobre la línea normalizada, grupo sección, grupo número, grupo subnúmero)
    ("ejercicio", re.compile(r"^(?:ejercicio|pregunta|cuestion|problema|actividad|tarea|question|exercise|aufgabe|domanda|questao|exercice|frage)\s*(?:n[oº°]\s*\.?\s*)?([a-d])?\s*[.\-]?\s*(\d{1,2})(?:\.(\d)(?!\d))?\b"), 1, 2, 3),
    ("ordinal", re.compile(r"^(primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|quint[ao]|sext[ao])\s+(?:cuestion|pregunta|ejercicio|parte|bloque)"), None, 1, None),
    ("letratit", re.compile(r"^(?:BLOQUE\s+)?([A-F])[).:\-]\s*[A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜ ,;\-/()Y]{5,}$"), 1, 1, None),
    ("letranum", re.compile(r"^([a-d])\s?[.\-]?\s?(\d{1,2})\s?[.)\-:]\s*\S"), 1, 2, None),
    ("num", re.compile(r"^(\d{1,2})\s?(?:\.-|\.–|[.)\-–])\s*\S"), None, 1, None),
]
SEC_RE = re.compile(r"^(opcion|option|bloque|parte|seccion|block|teil|blocco|bloco|partie)\b(?:\s+(?:con optatividad|obligatori[oa]|optativ[oa])?\s*)?([a-d]\b|[1-4]\b|i{1,3}\b|iv\b)?")

_ACC = {"´": "\u0301", "`": "\u0300", "¨": "\u0308", "˜": "\u0303", "~": "\u0303"}


def fix_accents(t):
    """Une tildes sueltas de PDFs LaTeX: 'opci´on' -> 'opción', 'n˜' -> 'ñ'."""
    if not any(c in t for c in "´¨˜`"):
        return t
    t = re.sub(r"([´`¨˜])\s?([aeiouAEIOUnN])", lambda m: unicodedata.normalize("NFC", m.group(2) + _ACC[m.group(1)]), t)
    t = re.sub(r"([nN])\s?˜", lambda m: "ñ" if m.group(1) == "n" else "Ñ", t)
    t = t.replace("´ı", "í").replace("ı", "i")
    return t


def page_lines(page):
    out = []
    d = page.get_text("dict")
    for b in d.get("blocks", []):
        if b.get("type") != 0:
            continue
        for l in b.get("lines", []):
            spans = [s for s in l.get("spans", []) if s.get("text", "").strip()]
            if not spans:
                continue
            text = fix_accents("".join(s["text"] for s in l["spans"]).strip())
            bold = any((s.get("flags", 0) & 16) or "bold" in s.get("font", "").lower() for s in spans[:2])
            size = max(s.get("size", 0) for s in spans)
            out.append({"t": text, "n": norm(text).strip(), "b": l["bbox"], "bold": bold, "size": size})
    out.sort(key=lambda x: (round(x["b"][1], 1), x["b"][0]))
    return out


_PAGE_RECTS = {}


def _page_rects(page):
    """Rectángulos de dibujos e imágenes de la página (cacheados)."""
    key = (id(page.parent), page.number)
    if key not in _PAGE_RECTS:
        rects = []
        try:
            dr = page.get_drawings()
            if len(dr) <= 4000:
                for d in dr:
                    r = d.get("rect")
                    if not r or r.height >= page.rect.height * 0.9:
                        continue
                    fill, stroke = d.get("fill"), d.get("color")
                    white = lambda c: c is None or all(v > 0.97 for v in c)
                    if white(fill) and white(stroke):
                        continue  # rectángulos de relleno blanco / invisibles
                    rects.append((r.y0, r.y1))
        except Exception:
            pass
        try:
            rects += [(b[1], b[3]) for b in (i.get("bbox") for i in page.get_image_info()) if b]
        except Exception:
            pass
        if len(_PAGE_RECTS) > 64:
            _PAGE_RECTS.clear()
        _PAGE_RECTS[key] = rects
    return _PAGE_RECTS[key]


def content_bottom(page, y0, y1, lines):
    """Último y con contenido (texto, dibujos, imágenes) entre y0 e y1."""
    bottom = y0
    for l in lines:
        if y0 - 1 <= l["b"][1] < y1 and l["b"][3] > bottom:
            bottom = min(l["b"][3], y1)
    for ry0, ry1 in _page_rects(page):
        if y0 - 1 <= ry0 < y1 and ry1 > bottom:
            bottom = min(ry1, y1)
    return bottom


FOOTER_RE = re.compile(r"^(pagina|pag\.?)\s*\d|^\d+\s*(/|de)\s*\d+$|^-?\s*\d+\s*-?$")


def _top_of(lines, li):
    l = lines[li]
    return min([x["b"][1] for x in lines if x["b"][1] < l["b"][3] - 1 and x["b"][3] > l["b"][1] + 1] + [l["b"][1]])


def _cut_units(doc, pages_lines, starts, cuts, max_extra_pages=1, hset=frozenset()):
    """starts: lista de (pi, top, meta). cuts: {pi: [y...]} posiciones que cierran una unidad.
    hset: líneas de cabecera repetidas que se saltan al continuar en otra página.
    Devuelve [(meta, segs, txt)]."""
    def first_line_y(p):
        nl = [l for l in pages_lines[p] if not FOOTER_RE.match(l["n"])]
        # salta la cabecera repetida (bloque inicial de líneas conocidas)
        i = 0
        while i < len(nl) and (nl[i]["n"] in hset or len(nl[i]["n"]) <= 2):
            i += 1
        if i and i < len(nl):
            last_hdr = max(l["b"][3] for l in nl[:i])
            nl = [l for l in nl[i:] if l["b"][1] >= last_hdr - 1]
        else:
            nl = nl[i:]
        return nl[0]["b"][1] if nl else None

    out = []
    for pi, top, meta in starts:
        segs = []
        p, y0 = pi, top - 3
        while True:
            page = doc[p]
            pr = page.rect
            body = [l for l in pages_lines[p] if not FOOTER_RE.match(l["n"]) and l["b"][1] < pr.height - 30]
            nxt = [c for c in cuts[p] if c > y0 + 6]
            y1 = (min(nxt) - 2) if nxt else pr.height - 28
            bottom = content_bottom(page, y0, y1, body)
            if bottom > y0 + 8:
                xs = [l["b"][0] for l in body] + [l["b"][2] for l in body]
                x0 = max(0, min(xs) - 8) if xs else 20
                x1 = min(pr.width, max(xs) + 8) if xs else pr.width - 20
                segs.append({"p": p + 1, "r": [round(x0, 1), round(max(0, y0), 1), round(x1, 1), round(min(pr.height, bottom + 5), 1)]})
            if nxt or p + 1 >= len(pages_lines) or p >= pi + max_extra_pages:
                break
            p += 1
            fy = first_line_y(p)
            if fy is None or any(abs(c - fy) < 6 for c in cuts[p]):
                break
            y0 = fy - 3
        if not segs:
            continue
        txt = []
        for sg in segs:
            for l in pages_lines[sg["p"] - 1]:
                if sg["r"][1] - 1 <= l["b"][1] <= sg["r"][3]:
                    txt.append(l["t"])
        out.append((meta, segs, re.sub(r"\s+", " ", " ".join(txt)).strip()[:1500]))
    return out


def _sections(pages_lines):
    marks = []
    for pi, lines in enumerate(pages_lines):
        for li, l in enumerate(lines):
            m = SEC_RE.match(l["n"])
            if m and len(l["n"]) < 90:
                marks.append((pi, li, m.group(1), (m.group(2) or "").upper()))
    return marks


def _header_set(pages_lines, pi, top):
    if pi != 0:
        return set()
    return {l["n"] for l in pages_lines[0] if l["b"][3] <= top + 1 and len(l["n"]) > 3}


def segment(doc, pages_lines):
    """Ejercicios sueltos. Devuelve lista de {sec, num, sub, segs, txt}."""
    best = None
    for name, rx, gsec, gnum, gsub in HDR_PATTERNS:
        hits = []
        for pi, lines in enumerate(pages_lines):
            for li, l in enumerate(lines):
                m = rx.match(l["t"].strip() if name == "letratit" else l["n"])
                if not m:
                    continue
                if name == "num" and not (l["bold"] or l["b"][0] < 80):
                    continue  # números sueltos: deben ir en negrita o muy a la izquierda
                g = m.group(gnum)
                num = ORD.get(g, 0) if name == "ordinal" else (ord(g) - 64 if name == "letratit" else int(g))
                if not 1 <= num <= 20:
                    continue
                sub = int(m.group(gsub)) if gsub and m.group(gsub) else 0
                hits.append((pi, li, (m.group(gsec) or "").upper() if gsec else "", num, sub))
        nums = [h[3] for h in hits]
        if len(hits) >= 2 and 1 in nums and 2 in nums:
            best = hits
            break
    if not best:
        return []
    hits = best
    tops = [_top_of(pages_lines[pi], li) for pi, li, *_ in hits]
    hset = _header_set(pages_lines, hits[0][0], tops[0])
    secs = _sections(pages_lines)
    cuts = defaultdict(list)
    for pi, li, *_ in secs:
        cuts[pi].append(_top_of(pages_lines[pi], li) - 4)
    for (pi, *_), t in zip(hits, tops):
        cuts[pi].append(t)

    def section_at(pi, y):
        cur = ""
        for spi, sli, _, sv in secs:
            if (spi, pages_lines[spi][sli]["b"][1]) <= (pi, y + 0.5):
                cur = sv or cur
        return cur

    starts = [(pi, t, (sec or section_at(pi, t), num, sub)) for (pi, li, sec, num, sub), t in zip(hits, tops)]
    res = []
    for (sec, num, sub), segs, txt in _cut_units(doc, pages_lines, starts, cuts, 1, hset):
        res.append({"sec": sec, "num": num, "sub": sub, "segs": segs, "txt": txt})
    if len({e["num"] for e in res}) < 2:
        return []
    return res


def segment_sections(doc, pages_lines):
    """Bloques/opciones completos (texto + preguntas). Devuelve [{kind, sec, segs, txt}]."""
    secs = _sections(pages_lines)
    blo = [x for x in secs if x[2] not in ("opcion", "option")]
    opc = [x for x in secs if x[2] in ("opcion", "option")]
    # una sola familia por documento: bloques (si hay al menos 2 distintos) u opciones
    if len({x[3] for x in blo}) >= 2:
        secs = blo
    elif len(opc) >= 2:
        secs = opc
    else:
        secs = blo
    if len(secs) < 2:
        return []
    tops = [_top_of(pages_lines[pi], li) for pi, li, *_ in secs]
    hset = _header_set(pages_lines, secs[0][0], tops[0])
    cuts = defaultdict(list)
    for (pi, *_), t in zip(secs, tops):
        cuts[pi].append(t)
    starts = []
    for (pi, li, word, sid), t in zip(secs, tops):
        kind = "opcion" if word in ("opcion", "option") else "bloque"
        starts.append((pi, t, (kind, sid)))
    res = []
    for (kind, sid), segs, txt in _cut_units(doc, pages_lines, starts, cuts, 3, hset):
        if len(txt) < 40:
            continue
        res.append({"kind": kind, "sec": sid, "segs": segs, "txt": txt})
    return res if len(res) >= 2 else []


def analyze_pdf(args):
    path, want_segments = args
    import pymupdf  # noqa
    st = os.stat(path)
    key = hashlib.sha1(f"{path}|{st.st_size}|{st.st_mtime}|v16|{want_segments}".encode()).hexdigest()
    cf = CACHE / (key + ".json")
    if cf.exists():
        try:
            return path, json.loads(cf.read_text())
        except Exception:
            pass
    res = {"pages": 0, "text": [], "ex": [], "secs": [], "w": 0, "h": 0, "err": None}
    try:
        doc = pymupdf.open(path)
        res["pages"] = len(doc)
        if len(doc):
            res["w"], res["h"] = round(doc[0].rect.width, 1), round(doc[0].rect.height, 1)
        pls = []
        for i, page in enumerate(doc):
            if i >= 40:
                break
            t = fix_accents(page.get_text())
            t = re.sub(r"(\w)[-\u00ad]\n(\w)", r"\1\2", t)  # une palabras cortadas con guion
            res["text"].append(re.sub(r"[ \t]+", " ", re.sub(r"\n{2,}", "\n", t)).strip())
            if want_segments and i < 12:
                pls.append(page_lines(page) if page.rotation == 0 else [])
        if want_segments and pls:
            res["ex"] = segment(doc, pls)
            res["secs"] = segment_sections(doc, pls)
            # Exámenes de láminas (Dibujo...): página 1 con instrucciones y una lámina sin texto por página
            n = len(res["text"])
            if not res["ex"] and 3 <= n <= 9 and len(res["text"][0]) > 200 and all(len(t) < 150 for t in res["text"][1:]):
                res["ex"] = [{"sec": "", "num": i, "sub": 0, "lam": 1, "segs": [{"p": i + 1, "r": [0, 0, 5000, 5000]}],
                              "txt": res["text"][i]} for i in range(1, n)]
        doc.close()
    except Exception as e:  # PDF corrupto o protegido
        res["err"] = str(e)[:200]
    CACHE.mkdir(parents=True, exist_ok=True)
    cf.write_text(json.dumps(res, ensure_ascii=False))
    return path, res


# --------------------------------------------------------------------------
def main():
    if not RAW.exists():
        sys.exit(f"No existe {RAW}. Ejecuta antes: python3 tools/download.py")
    FILES.mkdir(parents=True, exist_ok=True)
    PACKS.mkdir(parents=True, exist_ok=True)
    (DATA / "text").mkdir(parents=True, exist_ok=True)
    (DATA / "ex").mkdir(parents=True, exist_ok=True)

    entries = []  # dicts con info de cada archivo
    packs = {}
    for f in sorted(RAW.iterdir()):
        name = f.name
        m_or = re.match(r"sel_(\d{4})-(\d{4})-Orientaciones_(.+)\.pdf$", name)
        m_y = re.match(r"sel_(\d{4})_(.+)\.zip$", name)
        m_all = re.match(r"sel_([a-z_]+)\.zip$", name)
        m_year = re.match(r"sel_(\d{4})\.zip$", name)
        if m_or:
            y, s = int(m_or.group(1)), m_or.group(3)
            dest = FILES / "orientaciones" / f"{s}_{m_or.group(1)}-{m_or.group(2)}.pdf"
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists():
                shutil.copy2(f, dest)
            entries.append({"s": s, "y": y, "rel": dest.name, "path": dest, "ext": "pdf", "k": "or",
                            "co": -1, "cl": f"Orientaciones {m_or.group(1)}-{m_or.group(2)}", "t": f"Orientaciones curso {m_or.group(1)}-{m_or.group(2)}",
                            "dir": "orientaciones"})
            continue
        if m_year or m_all:
            dest = PACKS / name
            if not dest.exists():
                os.link(f, dest) if hasattr(os, "link") else shutil.copy2(f, dest)
            key = f"{m_year.group(1)}/all" if m_year else f"all/{m_all.group(1)}"
            packs[key] = {"u": f"packs/{name}", "sz": f.stat().st_size}
            continue
        if not m_y:
            continue
        y, s = int(m_y.group(1)), m_y.group(2)
        dest_pack = PACKS / name
        if not dest_pack.exists():
            os.link(f, dest_pack)
        packs[f"{y}/{s}"] = {"u": f"packs/{name}", "sz": f.stat().st_size}
        try:
            z = zipfile.ZipFile(f)
        except zipfile.BadZipFile:
            print("ZIP corrupto:", name)
            continue
        for info, parts, safe, ext in zip_members(z, s):
            dest = FILES / str(y) / s / safe
            if not dest.exists() or dest.stat().st_size != info.file_size:
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(info) as src, open(dest, "wb") as out:
                    shutil.copyfileobj(src, out)
            co, cl = conv_info("/".join(parts), y)
            entries.append({"s": s, "y": y, "rel": "/".join(parts), "path": dest, "ext": ext,
                            "k": classify_kind("/".join(parts), ext), "co": co, "cl": cl,
                            "t": Path(parts[-1]).stem, "dir": "/".join(parts[:-1])})

    print(f"{len(entries)} archivos; analizando PDFs…")
    jobs = [(str(e["path"]), e["k"] in ("ex", "cr", "?")) for e in entries if e["ext"] == "pdf"]
    results = {}
    with ProcessPoolExecutor(max_workers=max(1, (os.cpu_count() or 2) - 1), max_tasks_per_child=50) as ex:
        for i, (p, r) in enumerate(ex.map(analyze_pdf, jobs, chunksize=1)):
            results[p] = r
            if i % 200 == 0:
                print(f"  {i}/{len(jobs)}")

    # Resolver tipo dudoso con el texto
    for e in entries:
        r = results.get(str(e["path"]))
        e["pages"] = r["pages"] if r else 0
        if e["k"] != "?":
            continue
        head = norm(" ".join(r["text"][:1])[:1500]) if r else ""
        if re.search(r"criterios (especificos )?de (correccion|evaluacion|calificacion)|soluciones|solucion", head):
            e["k"] = "cr"
        elif re.search(r"instrucciones|opcion a|ejercicio|pregunta|cuestion|duracion|tiempo", head):
            e["k"] = "ex"
        else:
            e["k"] = "ot"

    # Convocatorias sin etiqueta: numerar modelos
    groups = defaultdict(list)
    for e in entries:
        groups[(e["s"], e["y"])].append(e)
    for (s, y), es in groups.items():
        unl = [e for e in es if e["cl"] is None]
        if unl:
            # agrupa por clave de nombre para que examen y criterios compartan modelo
            keys = sorted({stem_key(e["rel"]) or e["dir"] for e in unl})
            for e in unl:
                k = stem_key(e["rel"]) or e["dir"]
                c11 = re.match(r"([12])(\d)(\d)([ab])?-", Path(e["rel"]).name, re.I) if y == 2011 else None
                if c11:  # 2011: código 1xx = junio, 2xx = septiembre; último dígito = modelo
                    ses = "Junio" if c11.group(1) == "1" else "Septiembre"
                    mod = c11.group(3) + (c11.group(4) or "").upper()
                    e["cl"], e["co"] = f"{ses} · Modelo {mod}", (1 if ses == "Junio" else 11) + int(c11.group(3)) / 10
                    continue
                m = re.search(r"(\d+)\s*$", k)
                if m and int(m.group(1)) < 30:
                    e["cl"], e["co"] = f"Modelo {int(m.group(1))}", 60 + int(m.group(1))
                elif re.search(r"(?:^|\s)([a-z])$", k):
                    L = re.search(r"(?:^|\s)([a-z])$", k).group(1)
                    e["cl"], e["co"] = f"Modelo {L.upper()}", 70 + ord(L) - 96
                else:
                    idx = keys.index(k) + 1
                    e["cl"], e["co"] = f"Modelo {idx}", 80 + idx

    # IDs estables
    for e in entries:
        e["id"] = hashlib.sha1(f"{e['y']}/{e['s']}/{e['rel']}".encode()).hexdigest()[:10]

    # Emparejar examen <-> criterios dentro de (asig, año, convocatoria)
    by_conv = defaultdict(list)
    for e in entries:
        by_conv[(e["s"], e["y"], e["cl"])].append(e)
    for key, es in by_conv.items():
        exs = [e for e in es if e["k"] == "ex"]
        crs = [e for e in es if e["k"] == "cr"]
        if not exs or not crs:
            continue
        if len(exs) == 1 and len(crs) >= 1:
            best = max(crs, key=lambda c: difflib.SequenceMatcher(None, stem_key(exs[0]["rel"]), stem_key(c["rel"])).ratio() + (0.5 if c["dir"] == exs[0]["dir"] else 0))
            exs[0]["pr"], best["pr"] = best["id"], exs[0]["id"]
            continue
        used = set()
        for x in exs:
            cands = [c for c in crs if c["id"] not in used] or crs
            best = max(cands, key=lambda c: difflib.SequenceMatcher(None, stem_key(x["rel"]), stem_key(c["rel"])).ratio() + (0.5 if c["dir"] == x["dir"] else 0))
            x["pr"] = best["id"]
            best.setdefault("pr", x["id"])
            used.add(best["id"])

    # Si hay varios exámenes con la misma etiqueta, añade una variante legible
    for key, es in by_conv.items():
        exs = [e for e in es if e["k"] == "ex"]
        if len(exs) > 1:
            for x in exs:
                v = stem_key(x["rel"])
                if re.search(r"\bacceso\b", v) or re.search(r"\badmi(sion)?\b", v):
                    v = "Acceso" if re.search(r"\bacceso\b", v) else "Admisión"
                else:
                    v = re.sub(r"\b(titular|suplente\d?|suplemente|reserva|junio|septiembre|sept|ordinaria|extraordinaria|ord|extra|"
                               r"selectividad|sel|lengua|extranjera|leng|ii|segunda|lenguaje|tabla|\d{2,4}|[a-z])\b", " ", v)
                    for w in SUBJECTS.get(x["s"], ("",))[0].lower().split():
                        v = re.sub(rf"\b{re.escape(norm(w))}\b", " ", v)
                    v = re.sub(r"\s+", " ", v).strip().title()
                    if re.fullmatch(r"\d+( \w+)?", v):
                        v = "Versión " + v
                if v:
                    x["v"] = v[:40]
                    if x.get("pr"):
                        for c in es:
                            if c["id"] == x["pr"]:
                                c["v"] = x["v"]

    # ---------------- Salidas ----------------
    subjects_present = sorted({e["s"] for e in entries})
    color_idx = defaultdict(int)
    subjects = []
    for sid in sorted(subjects_present, key=lambda s: (list(SUBJECTS).index(s) if s in SUBJECTS else 999, s)):
        name, area = SUBJECTS.get(sid, (sid.replace("_", " ").title(), "artes"))
        col = COLORS[area][color_idx[area] % len(COLORS[area])]
        color_idx[area] += 1
        ys = sorted({e["y"] for e in entries if e["s"] == sid and e["k"] != "or"})
        n_ex = sum(1 for e in entries if e["s"] == sid and e["k"] == "ex")
        subjects.append({"id": sid, "name": name, "area": area, "color": col, "years": ys, "nEx": n_ex,
                         "pack": packs.get(f"all/{sid}")})

    docs = []
    text_by_subject = defaultdict(dict)
    ex_by_subject = defaultdict(list)
    sec_by_subject = defaultdict(list)
    for e in sorted(entries, key=lambda e: (e["s"], -e["y"], e["co"], e["rel"])):
        rel_url = e["path"].relative_to(WEB).as_posix()
        d = {"id": e["id"], "s": e["s"], "y": e["y"], "k": e["k"], "co": e["co"], "cl": e["cl"] + (f" · {e['v']}" if e.get("v") else ""),
             "t": e["t"], "u": rel_url, "sz": e["path"].stat().st_size, "x": e["ext"], "g": f"{e['y']}|{e['cl']}"}
        if e.get("pages"):
            d["pg"] = e["pages"]
        if e.get("pr"):
            d["pr"] = e["pr"]
        r = results.get(str(e["path"]))
        if r and e["k"] in ("ex", "cr", "or") and any(r["text"]):
            text_by_subject[e["s"]][e["id"]] = r["text"]
        if r and e["k"] == "ex" and r.get("secs"):
            d["ns"] = len(r["secs"])
            for sx in r["secs"]:
                sec_by_subject[e["s"]].append({"d": e["id"], "y": e["y"], "kind": sx["kind"], "sec": sx["sec"],
                                               "segs": sx["segs"], "txt": sx["txt"]})
        if r and e["k"] == "ex" and r["ex"]:
            d["nx"] = len(r["ex"])
            for ex in r["ex"]:
                u = {"d": e["id"], "y": e["y"], "sec": ex["sec"], "num": ex["num"], "sub": ex.get("sub", 0),
                     "segs": ex["segs"], "txt": ex["txt"]}
                if ex.get("lam"):
                    u["lam"] = 1
                ex_by_subject[e["s"]].append(u)
        docs.append(d)

    # Soluciones segmentadas: asociar por (sec,num) cuando los criterios también segmentan
    by_id = {e["id"]: e for e in entries}
    for s, exs in ex_by_subject.items():
        for x in exs:
            e = by_id[x["d"]]
            if not e.get("pr"):
                continue
            c = by_id.get(e["pr"])
            r = results.get(str(c["path"])) if c else None
            if not r or not r["ex"]:
                continue
            match = [y for y in r["ex"] if y["num"] == x["num"] and y.get("sub", 0) == x.get("sub", 0) and (y["sec"] == x["sec"] or not y["sec"] or not x["sec"])]
            if len(match) >= 1:
                x["sol"] = {"d": c["id"], "segs": match[0]["segs"]}

    # ---- ids estables, temas, soluciones por texto y ejercicios parecidos ----
    from topics import tag as topic_tag, labels as topic_labels
    words = lambda t: set(re.findall(r"[a-z0-9ñ]{3,}", norm(t)))
    n_sol_text = 0
    for sid in subjects_present:
        for mode, units in (("e", ex_by_subject.get(sid, [])), ("s", sec_by_subject.get(sid, []))):
            per_doc = defaultdict(int)
            for u in units:
                k = per_doc[u["d"]]; per_doc[u["d"]] += 1
                u["id"] = hashlib.sha1(f"{u['d']}|{mode}|{k}".encode()).hexdigest()[:10]
                tp = topic_tag(sid, norm(u.get("txt", "")), 2 if mode == "e" else 3)
                if tp:
                    u["tp"] = tp
        # soluciones por similitud de texto cuando la numeración no casa
        by_doc = defaultdict(list)
        for x in ex_by_subject.get(sid, []):
            by_doc[x["d"]].append(x)
        for did, xs in by_doc.items():
            e = by_id[did]
            c = by_id.get(e.get("pr")) if e.get("pr") else None
            r = results.get(str(c["path"])) if c else None
            if not r or not r["ex"]:
                continue
            used = {json.dumps(x["sol"]["segs"]) for x in xs if x.get("sol")}
            for x in xs:
                if x.get("sol") or x.get("lam"):
                    continue
                wx = words(x["txt"])
                if len(wx) < 6:
                    continue
                best, bs = None, 0.0
                for y in r["ex"]:
                    if json.dumps(y["segs"]) in used:
                        continue
                    wy = words(y["txt"])
                    sc = len(wx & wy) / max(1, len(wx | wy))
                    if sc > bs:
                        best, bs = y, sc
                if best and bs >= 0.18:
                    x["sol"] = {"d": c["id"], "segs": best["segs"]}
                    used.add(json.dumps(best["segs"]))
                    n_sol_text += 1
        # parecidos (TF-IDF + coseno), dentro de la asignatura y del mismo modo
        import numpy as np
        for units in (ex_by_subject.get(sid, []), sec_by_subject.get(sid, [])):
            if len(units) < 3:
                continue
            docs_tok = [[w for w in re.findall(r"[a-zñ]{4,}", norm(u.get("txt", ""))) if w not in GENERIC_STOP] for u in units]
            dfc = defaultdict(int)
            for toks in docs_tok:
                for w in set(toks):
                    dfc[w] += 1
            N = len(units)
            vocab = [w for w, n in sorted(dfc.items(), key=lambda kv: -kv[1]) if 2 <= n <= N * 0.4][:4000]
            if len(vocab) < 10:
                continue
            vi = {w: i for i, w in enumerate(vocab)}
            idf = np.log(N / np.array([dfc[w] for w in vocab], dtype=np.float32))
            M = np.zeros((N, len(vocab)), dtype=np.float32)
            for i, toks in enumerate(docs_tok):
                for w in toks:
                    j = vi.get(w)
                    if j is not None:
                        M[i, j] += 1
            M = np.log1p(M) * idf
            M /= np.linalg.norm(M, axis=1, keepdims=True) + 1e-9
            S = M @ M.T
            docs_arr = [u["d"] for u in units]
            for i, u in enumerate(units):
                row = S[i]
                order = np.argsort(-row)
                sm = []
                for j in order[:40]:
                    if j == i or docs_arr[j] == docs_arr[i] or row[j] < 0.12:
                        continue
                    sm.append(units[j]["id"])
                    if len(sm) >= 6:
                        break
                if sm:
                    u["sm"] = sm
        for sj in subjects:
            if sj["id"] == sid and any(u.get("tp") for u in ex_by_subject.get(sid, []) + sec_by_subject.get(sid, [])):
                sj["topics"] = topic_labels(sid)

    for s in subjects_present:
        (DATA / "text" / f"{s}.json").write_text(json.dumps(fix_tree(text_by_subject.get(s, {})), ensure_ascii=False, separators=(",", ":")))
        (DATA / "ex" / f"{s}.json").write_text(json.dumps(fix_tree({"ex": ex_by_subject.get(s, []), "sec": sec_by_subject.get(s, [])}), ensure_ascii=False, separators=(",", ":")))

    # Vocabulario genérico de examen: palabras frecuentes en muchas asignaturas
    word_subjects = defaultdict(int)
    for sid, texts in text_by_subject.items():
        ex_ids = [d["id"] for d in docs if d["s"] == sid and d["k"] == "ex" and d["id"] in texts]
        if not ex_ids:
            continue
        df = defaultdict(int)
        for i in ex_ids:
            for w in set(re.findall(r"[a-zñç]{4,}", norm(" ".join(texts[i])))):
                df[w] += 1
        for w, n in df.items():
            if n / len(ex_ids) >= 0.15:
                word_subjects[w] += 1
    generic = sorted(w for w, n in word_subjects.items() if n >= 7)

    catalog = {
        "generated": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "source": "https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/?q=grados&d=g_b_examenes_anteriores.php",
        "years": sorted({e["y"] for e in entries}),
        "subjects": subjects,
        "docs": docs,
        "packs": packs,
        "stop": generic,
    }
    (DATA / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")))
    kinds = defaultdict(int)
    for d in docs:
        kinds[d["k"]] += 1
    print("Asignaturas:", len(subjects), "| Documentos:", len(docs), dict(kinds))
    print("Bloques/opciones:", sum(len(v) for v in sec_by_subject.values()))
    print("Ejercicios segmentados:", sum(len(v) for v in ex_by_subject.values()),
          "| con solución:", sum(1 for v in ex_by_subject.values() for x in v if x.get("sol")), f"(+{n_sol_text} por texto)",
          "| con tema:", sum(1 for v in ex_by_subject.values() for x in v if x.get("tp")),
          "| con parecidos:", sum(1 for v in ex_by_subject.values() for x in v if x.get("sm")))


if __name__ == "__main__":
    main()
