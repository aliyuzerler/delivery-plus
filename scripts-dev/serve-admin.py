#!/usr/bin/env python3
"""Expo statik derlemesi için SPA geri düşüşlü dosya sunucusu (admin panel duman testi).

Doğrudan URL yolları (/dashboard, /restaurant/:id) için .html eşleşmesi ya da index.html
geri düşüşü uygular. Kullanım: python3 scripts-dev/serve-admin.py [port] [dizin]
"""
import http.server
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8086
ROOT = Path(sys.argv[2] if len(sys.argv) > 2 else "../admin-app/dist").resolve()


class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):  # noqa: N802
        path = urlparse(self.path).path
        candidate = (ROOT / path.lstrip("/")).resolve()
        if path != "/" and candidate.is_file():
            self.path = path
        elif path != "/" and (ROOT / f"{path.lstrip('/')}.html").is_file():
            self.path = f"{path}.html"
        else:
            self.path = "/index.html"
        return super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    print(f"SPA sunucusu: http://localhost:{PORT} → {ROOT}")
    http.server.ThreadingHTTPServer(("", PORT), SpaHandler).serve_forever()
