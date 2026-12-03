# Archivo PAU Andalucía

Web local para **ver, analizar y estudiar** todos los exámenes de la PAU / PEvAU /
Selectividad de Andalucía (2010–2026). Los exámenes son los que publica la
[Junta de Andalucía](https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/?q=grados&d=g_b_examenes_anteriores.php).

## Arrancar

```sh
python serve.py          # o ./serve.sh (macOS/Linux)
python serve.py --lan    # también desde el móvil, en la misma wifi (muestra la dirección)
```

Abre <http://localhost:8000>. Hace falta un servidor: con `file://` no funciona.

## Qué incluye

La barra superior tiene cuatro secciones: **Hoy**, **Asignaturas**, **Entrenar** y **Progreso**. En móvil pasan a una barra
inferior. `Ctrl+K` o `/` abre la paleta de búsqueda (asignaturas, acciones y texto completo).

| Sección | Qué hace |
|---|---|
| **Hoy** | Cuenta atrás para la PAU, meta diaria (anillo), racha, nivel y XP, «Mis asignaturas», repasos pendientes, últimos exámenes abiertos y calendario de constancia. La primera vez pide elegir tus asignaturas. |
| **Asignaturas** | Catálogo con una baldosa por asignatura (color y glifo propios, progreso, repasos). La estrella la añade a «Mis asignaturas». |
| **Página de asignatura** | Cabecera con pestañas **Exámenes · Practicar · Simulacro · ¿Qué cae? · Buscar**. En Exámenes, el **mapa de exámenes** (una baldosa por examen y año, coloreada por convocatoria; se ilumina al marcarlo como hecho) y la lista detallada de los últimos años. |
| **Visor** | PDF con zoom, vista dividida examen/solución (`S`), notas, cronómetro, marcar como hecho (`D`), favorito (`F`), navegar con `←` `→`. En móvil: pellizco y doble toque para el zoom; deslizar pasa de documento (o de pestaña Examen/Solución). |
| **Entrenar** | Los cuatro modos de estudio con acceso directo a tus asignaturas. |
| **Practicar** | Repaso espaciado (cajas de Leitner) con marcador de sesión: meta del día, aciertos seguidos y XP. Atajos: `Espacio`, `1` `2` `3`, `S`, `P`. En móvil: tocar el ejercicio muestra la solución; deslizar ← salta; con la solución, → bien y ← mal. |
| **Simulacro** | Genera un examen nuevo con ejercicios reales de distintos exámenes, hueco a hueco, o monográfico de un tema. Cronómetro, soluciones y PDF. |
| **¿Qué cae?** | Tendencia por tema, años sin salir, Orientaciones del curso, mapa de calor de palabras y palabras más repetidas. |
| **Buscar** | Búsqueda de texto completo en exámenes y criterios (sin tildes; `"frases"`), abre el PDF en la página. |
| **Progreso** | Nivel y XP, rachas, calendario de actividad, avance por asignatura, ajustes (meta diaria, fecha de la PAU), favoritos, notas, simulacros, exportar/importar. Pestaña **Calcula tu nota**: nota de acceso y admisión con ponderaciones BOJA y notas de corte. |

Puntos: ejercicio bien +15, regular +10, mal +5, examen hecho +100, simulacro +30. La fecha de la PAU por defecto es
aproximada (1 de junio de 2027); cámbiala en Progreso → Ajustes. Todo se guarda en `localStorage`.

Cada ejercicio tiene su tema (reglas de palabras clave en `tools/topics.py`) y una lista de ejercicios
parecidos (TF-IDF + coseno, calculada al construir). Los dos se usan en Practicar, Simulacro y Análisis.

## Actualizar los exámenes

```sh
python3 -m venv .venv && .venv/bin/pip install pymupdf numpy truststore
.venv/bin/python tools/download.py   # baja lo nuevo a _raw_zips/
.venv/bin/python tools/build.py      # extrae, clasifica, indexa, segmenta, etiqueta temas y parecidos
.venv/bin/python tools/admision.py   # ponderaciones (BOJA) y notas de corte -> data/admision.json
.venv/bin/python tools/export_public.py --map   # mapa para la versión pública (ver «Publicar»)
```

En Windows (PowerShell) cambia `.venv/bin/` por `.venv\Scripts\` y `python3` por `python`.
`truststore` hace que Python use los certificados de Windows (sin él, la descarga de juntadeandalucia.es
falla con `CERTIFICATE_VERIFY_FAILED`).

`build.py` pasa el texto por `tools/glyphs.py`, que traduce los glifos de las fuentes Symbol/Wingdings
(zona privada de Unicode, salían como cuadrados) a su carácter real. Para arreglar datos ya generados sin
reconstruir: `python tools/glyphs.py`.

Para un curso nuevo, añade el BOJA de ponderaciones a `BOJA` y el año a `CORTES_YEARS` en `tools/admision.py`.

`build.py` usa caché (`.cache/`), así que las reconstrucciones tardan ~1 min.

## Publicar (versión pública)

La versión pública no aloja los exámenes (web/files y web/packs pesan ~23 GB). Cada archivo se saca
al vuelo de su ZIP oficial en la web de la Junta:

- `deploy/functions/files/[[path]].js` (Cloudflare Pages Function) atiende `/files/*`. Con una cabecera
  `Range` pide a la Junta sólo los bytes de ese archivo dentro del ZIP, los descomprime y los sirve.
  La respuesta queda 30 días en la caché de Cloudflare y luego caduca sola.
- `data/zmap.json` dice, para cada archivo, en qué ZIP está, dónde empiezan sus datos, el tamaño
  comprimido, el método y el tamaño final. Sólo se sirven las rutas del mapa.
- Vídeos (`.mp4`, `.mkv`) y packs enlazan directamente al ZIP oficial.
- Si la Junta cambia un ZIP (otro tamaño), la función responde 502 en vez de servir datos erróneos.
  Regenera el mapa (`export_public.py --map`).

El mapa se guarda en **`deploy/zmap.json`, que va en el repositorio**. Se genera así:

```sh
.venv/bin/python tools/export_public.py --map          # usa los ZIP de _raw_zips/ que haya; el resto, por Range
.venv/bin/python tools/export_public.py --map --remote # todo por Range desde la Junta (~5 min, sin descargar nada)
.venv/bin/python tools/export_public.py --map --verify # con ZIPs locales: comprueba además el CRC de cada archivo
```

Por Range sólo se leen el índice de cada ZIP y 30 bytes por archivo: no hacen falta los 23 GB. Basta con
`_raw_zips/sources.json` (en el repositorio). Regenéralo cuando cambie el catálogo (`build.py`) o la Junta
cambie un ZIP.

Con el mapa hecho, `python tools/export_public.py` (sin opciones) construye `deploy/dist/` (~50 MB) a partir
de `web/` y `deploy/zmap.json`: sin red, sin ZIPs y sin dependencias.

### Despliegue automático (GitHub Actions)

`.github/workflows/deploy.yml` publica en Cloudflare Pages en cada push a `main` que toque `web/`,
`deploy/` o `tools/export_public.py` (y a mano desde la pestaña *Actions* → *Run workflow*). Una vez:

1. Crea el proyecto de Pages (o haz un primer despliegue manual, abajo):
   `npx wrangler pages project create archivo-pau-andalucia --production-branch=main`
2. En Cloudflare → *My Profile* → *API Tokens*, crea un token con el permiso **Account · Cloudflare Pages · Edit**.
3. En GitHub → *Settings* → *Secrets and variables* → *Actions*, añade `CLOUDFLARE_API_TOKEN` (el token)
   y `CLOUDFLARE_ACCOUNT_ID` (el *Account ID* que aparece en la portada de tu panel de Cloudflare).

### Despliegue manual

```sh
.venv/bin/python tools/export_public.py
cd deploy
npx wrangler pages dev                      # prueba local en http://localhost:8788
npx wrangler pages deploy                   # publica (pide iniciar sesión en Cloudflare la primera vez)
```

Notas:

- Usa un dominio propio en Cloudflare: la caché (`caches.default`) puede no funcionar en `*.pages.dev`.
- Plan gratuito de Workers: 100 000 peticiones al día y 10 ms de CPU por petición. Los PDFs caben de sobra,
  pero los audios grandes (hasta 130 MB en `.wav`) pueden superar el límite de CPU al descomprimir.
  Si pasa, usa el plan de pago o enlaza esos audios al ZIP oficial (añade su extensión a `VIDEO_EXT`
  en `tools/export_public.py`).
- `_headers` lleva una CSP estricta con el hash de los scripts en línea de `index.html`. Se recalcula
  en cada exportación. No añadas atributos `onclick=`/`onsubmit=` en el HTML: la CSP los bloquea.

## Estructura

```
web/
  index.html, css/, js/      aplicación (JS sin dependencias de build)
    js/theme.js              color y glifo de cada asignatura, tipo de convocatoria
    js/progress.js           XP, niveles, racha, meta diaria, cuenta atrás
    js/fx.js                 confeti, anillos, calendario de actividad, animaciones
    js/gestures.js           deslizar con el dedo (práctica y visor)
  vendor/                    pdf.js 4.10, pdf-lib 1.17 y fuentes Atkinson Hyperlegible Next y Bricolage Grotesque (OFL), todo local
  data/catalog.json          catálogo de documentos
  data/text/<asig>.json      texto por página (buscador y análisis)
  data/ex/<asig>.json        ejercicios y bloques segmentados, con tema (tp) y parecidos (sm)
  data/admision.json         ponderaciones por grado y notas de corte
  files/<año>/<asig>/…       PDFs extraídos
  packs/                     ZIPs oficiales (enlaces duros a _raw_zips/)
tools/download.py, build.py, topics.py, admision.py
tools/glyphs.py              glifos Symbol/Wingdings → Unicode (lo usa build.py)
tools/export_public.py       mapa (deploy/zmap.json) y versión pública (deploy/dist/)
deploy/                      Cloudflare Pages: wrangler.toml, functions/, zmap.json
.github/workflows/deploy.yml publica en Cloudflare en cada push a main
serve.py                     servidor local (Windows, macOS, Linux)
```

## Limitaciones conocidas

- Las convocatorias se deducen del nombre de archivo. En 2011 el código del archivo da la convocatoria
  (1xx = Junio, 2xx = Septiembre). En 2012, 2015 y 2020 sólo se numeran los modelos y ni el nombre ni el
  texto dicen la convocatoria, así que aparecen como «Modelo N».
- Los ejercicios se segmentan automáticamente. Funciona muy bien en Matemáticas, Física, Química,
  Biología, Geografía, etc. En Dibujo Técnico cada lámina es un ejercicio. Falla en exámenes escaneados
  (Técnicas de Expresión Gráfico-Plástica). En esos casos, usa el examen completo.
- Las soluciones recortadas aparecen cuando los criterios siguen la numeración del examen o su texto se
  parece lo bastante. Si no, se enlaza a los criterios completos.
- Los temas se asignan por palabras clave: hay taxonomía para Matemáticas II y CCSS, Física, Química,
  Biología, Historia de España, Filosofía, Lengua, Geografía e Historia del Arte. Puede fallar en ejercicios
  que mezclan temas.
- La calculadora es una estimación: las notas de corte son las de la fase ordinaria del cupo general.
