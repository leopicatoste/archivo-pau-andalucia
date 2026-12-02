#!/usr/bin/env sh
# Arranca la web en http://localhost:8000 (sin caché: el navegador siempre revalida los archivos)
cd "$(dirname "$0")" || exit 1
PORT="${1:-8000}"
echo "Archivo PAU Andalucía → http://localhost:$PORT"
exec python3 - "$PORT" <<'PY'
import sys, functools, http.server
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        if not self.path.split('?')[0].startswith(('/files/', '/packs/')):
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
H.extensions_map.update({'.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2'})
srv = http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), functools.partial(H, directory='web'))
try: srv.serve_forever()
except KeyboardInterrupt: pass
PY
