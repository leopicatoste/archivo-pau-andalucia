// Cloudflare Pages Function para /files/*.
//
// El sitio público no aloja los exámenes. Cada archivo se saca de su ZIP oficial en la web
// de la Junta: data/zmap.json (lo escribe tools/export_public.py) dice en qué ZIP está, dónde
// empiezan sus datos y cómo están comprimidos. Se piden sólo esos bytes con una cabecera Range,
// se descomprimen al vuelo y la respuesta queda en la caché de Cloudflare, que la borra sola
// al caducar. Sólo se sirven rutas que están en el mapa: no es un proxy abierto.

const TTL = 30 * 24 * 3600; // 30 días: los exámenes antiguos no cambian

const TYPES = {
  pdf: 'application/pdf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', wma: 'audio/x-ms-wma',
  mid: 'audio/midi', midi: 'audio/midi',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp',
  zip: 'application/zip', txt: 'text/plain; charset=utf-8',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

let zmap = null;
function loadMap(env, base) {
  if (!zmap) {
    zmap = env.ASSETS.fetch(new URL('/data/zmap.json', base))
      .then((r) => { if (!r.ok) throw new Error('zmap.json: ' + r.status); return r.json(); });
    zmap.catch(() => { zmap = null; });
  }
  return zmap;
}

const text = (status, msg, extra = {}) =>
  new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

export async function onRequest({ request, env, waitUntil }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Método no permitido', { Allow: 'GET, HEAD' });

  const url = new URL(request.url);
  const cacheKey = url.origin + url.pathname; // sin query: ?v=… no crea copias nuevas
  const cache = caches.default;
  // cache.match respeta la cabecera Range de la petición (responde 206), útil para <audio> y pdf.js
  const hit = await cache.match(new Request(cacheKey, { headers: request.headers }));
  if (hit) return request.method === 'HEAD' ? new Response(null, hit) : hit;

  let path;
  try { path = decodeURIComponent(url.pathname).replace(/^\/+/, ''); } catch { return text(400, 'Ruta no válida'); }
  const map = await loadMap(env, request.url);
  const entry = map.f[path];
  if (!entry) return text(404, 'No encontrado');
  const [zi, start, csize, method, size] = entry;
  const [src, total] = map.z[zi];

  const name = path.split('/').pop();
  const headers = {
    'Content-Type': TYPES[name.split('.').pop().toLowerCase()] || 'application/octet-stream',
    'Content-Length': String(size),
    'Content-Disposition': `inline; filename="${name.replace(/["\\]/g, '_')}"`,
    'Cache-Control': `public, max-age=${TTL}`,
    'X-Content-Type-Options': 'nosniff',
  };
  if (request.method === 'HEAD') return new Response(null, { headers });

  const up = await fetch(src, { headers: { Range: `bytes=${start}-${start + csize - 1}` } });
  // Si el ZIP oficial ya no mide lo mismo, las posiciones del mapa no valen: mejor fallar que servir basura
  if (up.status !== 206 || !(up.headers.get('Content-Range') || '').endsWith('/' + total)) {
    await up.body?.cancel();
    return text(502, `El archivo oficial ha cambiado o no responde (${up.status}). Descárgalo de la Junta: ${src}`);
  }

  let body = up.body;
  if (method === 8) body = body.pipeThrough(new DecompressionStream('deflate-raw'));
  if (typeof FixedLengthStream !== 'undefined') {
    // En Workers, con longitud fija se envía Content-Length en vez de chunked
    const fixed = new FixedLengthStream(size);
    body.pipeTo(fixed.writable).catch(() => {});
    body = fixed.readable;
  }

  const res = new Response(body, { headers });
  waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}
