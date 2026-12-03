#!/usr/bin/env python3
"""
Arregla los caracteres que ninguna fuente sabe dibujar en el texto extraído de los PDF.

Muchos exámenes antiguos usan fuentes Symbol / Wingdings / MT Extra. PyMuPDF devuelve sus glifos
en la zona de uso privado de Unicode (U+F020–F0FF, U+F8E5–F8FE, U+E000…), que en la web salen
como cuadrados vacíos y el buscador no encuentra. Aquí se traducen a su carácter real:

  U+F020–F0FF   codificación Adobe Symbol (=, −, ≤, →, π, μ, •…)
  U+F8E5–F8FE   piezas de paréntesis y llaves grandes de Adobe Symbol (⎛ ⎜ ⎝ ⎧ ⎨ ⎩…)
  U+F001/F002   ligaduras fi / fl
  resto de PUA  se quita (p. ej. notas de partituras de Historia de la Música)

Además pasa a letras normales las ligaduras (ﬁ) y las letras matemáticas (𝑥 → x).

build.py lo aplica al escribir data/ex y data/text. Para arreglar los datos ya generados:
    python tools/glyphs.py
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

# Adobe Symbol, posiciones 0x20–0xFE (https://unicode.org/Public/MAPPINGS/VENDORS/ADOBE/symbol.txt)
_SYMBOL = {
    0x20: " ", 0x21: "!", 0x22: "∀", 0x23: "#", 0x24: "∃", 0x25: "%", 0x26: "&", 0x27: "∋",
    0x28: "(", 0x29: ")", 0x2A: "∗", 0x2B: "+", 0x2C: ",", 0x2D: "−", 0x2E: ".", 0x2F: "/",
    **{0x30 + i: str(i) for i in range(10)},
    0x3A: ":", 0x3B: ";", 0x3C: "<", 0x3D: "=", 0x3E: ">", 0x3F: "?",
    0x40: "≅", 0x41: "Α", 0x42: "Β", 0x43: "Χ", 0x44: "Δ", 0x45: "Ε", 0x46: "Φ", 0x47: "Γ",
    0x48: "Η", 0x49: "Ι", 0x4A: "ϑ", 0x4B: "Κ", 0x4C: "Λ", 0x4D: "Μ", 0x4E: "Ν", 0x4F: "Ο",
    0x50: "Π", 0x51: "Θ", 0x52: "Ρ", 0x53: "Σ", 0x54: "Τ", 0x55: "Υ", 0x56: "ς", 0x57: "Ω",
    0x58: "Ξ", 0x59: "Ψ", 0x5A: "Ζ", 0x5B: "[", 0x5C: "∴", 0x5D: "]", 0x5E: "⊥", 0x5F: "_",
    0x60: "‾", 0x61: "α", 0x62: "β", 0x63: "χ", 0x64: "δ", 0x65: "ε", 0x66: "φ", 0x67: "γ",
    0x68: "η", 0x69: "ι", 0x6A: "ϕ", 0x6B: "κ", 0x6C: "λ", 0x6D: "μ", 0x6E: "ν", 0x6F: "ο",
    0x70: "π", 0x71: "θ", 0x72: "ρ", 0x73: "σ", 0x74: "τ", 0x75: "υ", 0x76: "ϖ", 0x77: "ω",
    0x78: "ξ", 0x79: "ψ", 0x7A: "ζ", 0x7B: "{", 0x7C: "|", 0x7D: "}", 0x7E: "∼",
    0xA0: "€", 0xA1: "ϒ", 0xA2: "′", 0xA3: "≤", 0xA4: "⁄", 0xA5: "∞", 0xA6: "ƒ", 0xA7: "▪",
    0xA8: "♦", 0xA9: "♥", 0xAA: "♠", 0xAB: "↔", 0xAC: "←", 0xAD: "↑", 0xAE: "→", 0xAF: "↓",
    0xB0: "°", 0xB1: "±", 0xB2: "″", 0xB3: "≥", 0xB4: "×", 0xB5: "∝", 0xB6: "∂", 0xB7: "•",
    0xB8: "÷", 0xB9: "≠", 0xBA: "≡", 0xBB: "≈", 0xBC: "…", 0xBD: "⏐", 0xBE: "⎯", 0xBF: "↵",
    0xC0: "ℵ", 0xC1: "ℑ", 0xC2: "ℜ", 0xC3: "℘", 0xC4: "⊗", 0xC5: "⊕", 0xC6: "∅", 0xC7: "∩",
    0xC8: "∪", 0xC9: "⊃", 0xCA: "⊇", 0xCB: "⊄", 0xCC: "⊂", 0xCD: "⊆", 0xCE: "∈", 0xCF: "∉",
    0xD0: "∠", 0xD1: "∇", 0xD2: "®", 0xD3: "©", 0xD4: "™", 0xD5: "∏", 0xD6: "√", 0xD7: "⋅",
    0xD8: "¬", 0xD9: "∧", 0xDA: "∨", 0xDB: "⇔", 0xDC: "⇐", 0xDD: "⇑", 0xDE: "⇒", 0xDF: "⇓",
    0xE0: "◊", 0xE1: "〈", 0xE2: "®", 0xE3: "©", 0xE4: "™", 0xE5: "∑", 0xE6: "⎛", 0xE7: "⎜",
    0xE8: "⎝", 0xE9: "⎡", 0xEA: "⎢", 0xEB: "⎣", 0xEC: "⎧", 0xED: "⎨", 0xEE: "⎩", 0xEF: "⎪",
    0xF1: "〉", 0xF2: "∫", 0xF3: "⌠", 0xF4: "⎮", 0xF5: "⌡", 0xF6: "⎞", 0xF7: "⎟", 0xF8: "⎠",
    0xF9: "⎤", 0xFA: "⎥", 0xFB: "⎦", 0xFC: "⎫", 0xFD: "⎬", 0xFE: "⎭",
}
# Excepciones vistas en los exámenes: Wingdings 0xA7 es una viñeta (no ♣), 0x8E sale en reacciones
# químicas como flecha y 0x22 en Biología es la flecha de «5´→3´».
_SYMBOL.update({0xA7: "▪", 0x8E: "→", 0x22: "→"})

_TABLE = {0xF000 + k: v for k, v in _SYMBOL.items()}
_TABLE.update({
    0xF001: "fi", 0xF002: "fl",
    # Adobe Symbol en su propia zona privada (extensores y piezas de delimitadores)
    0xF8E5: "‾", 0xF8E6: "⏐", 0xF8E7: "—", 0xF8E8: "®", 0xF8E9: "©", 0xF8EA: "™",
    0xF8EB: "⎛", 0xF8EC: "⎜", 0xF8ED: "⎝", 0xF8EE: "⎡", 0xF8EF: "⎢", 0xF8F0: "⎣",
    0xF8F1: "⎧", 0xF8F2: "⎨", 0xF8F3: "⎩", 0xF8F4: "⎪", 0xF8F5: "⎮", 0xF8F6: "⎞",
    0xF8F7: "⎟", 0xF8F8: "⎠", 0xF8F9: "⎤", 0xF8FA: "⎥", 0xF8FB: "⎦", 0xF8FC: "⎫",
    0xF8FD: "⎬", 0xF8FE: "⎭",
})

_PUA = re.compile("[-]")
# Ligaduras (ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ) y letras matemáticas (𝑥, 𝐀, 𝟏…): sólo esas, con NFKC
_COMPAT = re.compile("[ﬀ-ﬆ\U0001d400-\U0001d7ff]")


def fix_glyphs(s):
    """Texto con los glifos de zona privada traducidos o quitados."""
    if not s:
        return s
    if _PUA.search(s):
        s = _PUA.sub(lambda m: _TABLE.get(ord(m.group()), ""), s)
        # Lo que queda tras quitar glifos sin equivalente (p. ej. partituras): sin líneas vacías
        s = re.sub(r"[ \t]{2,}", " ", s)
        s = re.sub(r"\n[ \t]*(?=\n)", "", s).strip()
    if _COMPAT.search(s):
        s = _COMPAT.sub(lambda m: unicodedata.normalize("NFKC", m.group()), s)
    return s


def fix_tree(obj):
    """Aplica fix_glyphs a todas las cadenas de una estructura JSON."""
    if isinstance(obj, str):
        return fix_glyphs(obj)
    if isinstance(obj, list):
        return [fix_tree(x) for x in obj]
    if isinstance(obj, dict):
        return {k: fix_tree(v) for k, v in obj.items()}
    return obj


def main():
    data = Path(__file__).resolve().parent.parent / "web" / "data"
    changed = 0
    for f in sorted([*data.glob("ex/*.json"), *data.glob("text/*.json")]):
        raw = f.read_text(encoding="utf-8")
        new = json.dumps(fix_tree(json.loads(raw)), ensure_ascii=False, separators=(",", ":"))
        if new != raw:
            f.write_text(new, encoding="utf-8")
            changed += 1
            print("  arreglado", f.relative_to(data))
    print(f"Listo: {changed} archivos cambiados.")
    sys.exit(0)


if __name__ == "__main__":
    main()
