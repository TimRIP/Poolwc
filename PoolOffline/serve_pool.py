from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os

# Serve files from this script's directory, regardless of the terminal's cwd.
os.chdir(Path(__file__).resolve().parent)

class PoolHandler(SimpleHTTPRequestHandler):
    # Windows registry may override Python's normal .js MIME mapping.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript",
                      ".mjs": "text/javascript",
                      ".css": "text/css",
                      ".webmanifest": "application/manifest+json"}

    def guess_type(self, path):
        if path.lower().split("?", 1)[0].endswith((".js", ".mjs")):
            return "text/javascript"
        return super().guess_type(path)

if __name__ == "__main__":
    import urllib.request
    import threading
    import sys
    server = ThreadingHTTPServer(("127.0.0.1", 8773), PoolHandler)
    print("Pool Offline running at http://localhost:8773")
    print("Open http://localhost:8773/ instead of port 8000")
    print("Press Ctrl+C to stop the server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
