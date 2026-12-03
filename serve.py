#!/usr/bin/env python3
"""Arranca la web en http://localhost:8000 (Windows, macOS y Linux).

    python serve.py            # puerto 8000
    python serve.py 9000       # otro puerto
    python serve.py --lan      # también accesible desde el móvil en la misma wifi

Sin caché para la aplicación (el navegador siempre revalida), salvo files/ y packs/."""
import functools
import http.server
import socket
import sys
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith("--")]
port = int(args[0]) if args else 8000
lan = "--lan" in sys.argv
web = Path(__file__).resolve().parent / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "text/javascript", ".js": "text/javascript", ".woff2": "font/woff2", ".json": "application/json"}

    def end_headers(self):
        if not self.path.split("?")[0].startswith(("/files/", "/packs/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):  # silencioso
        pass


srv = http.server.ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), functools.partial(Handler, directory=str(web)))
print(f"Archivo PAU Andalucía → http://localhost:{port}")
if lan:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        print(f"Desde el móvil (misma wifi) → http://{s.getsockname()[0]}:{port}")
    except OSError:
        pass
print("Ctrl+C para parar")
try:
    srv.serve_forever()
except KeyboardInterrupt:
    pass
