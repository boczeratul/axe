"""Authenticating simulator fixture. All ports and keys are disposable."""

import hashlib
import http.client
import http.server
import pathlib
import secrets
import select
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse

work = pathlib.Path(sys.argv[1])
port = int(sys.argv[2])
key = "axe_k_" + secrets.token_hex(22)[:43]
(work / "key").write_text(key)
with sqlite3.connect(work / "fixture.db") as db:
    db.execute(
        "INSERT INTO tokens(principal_id,kind,label,hash,created_at) VALUES('owner','api_key','fixture',?,?)",
        (hashlib.sha256(key.encode()).hexdigest(), int(time.time())),
    )


def fixture(*args, text=None):
    return subprocess.check_output(
        [work / "axe", *args],
        text=True,
        input=text,
        env={
            "HOME": str(work),
            "DO_NOT_TRACK": "1",
            "PATH": "/usr/bin:/bin",
            "AXE_CONFIG": str(work / "config.toml"),
            "AXE_DB": str(work / "fixture.db"),
            "AXE_SERVER": f"http://127.0.0.1:{port}",
            "AXE_TOKEN_FILE": str(work / "key"),
        },
    ).strip()


class Outside(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        clean = not any(self.headers.get(k) for k in ["Cookie", "Authorization"])
        with (work / "outside").open("a") as out:
            print("clean" if clean else "leak", file=out)
            if self.path == "/redirected":
                print("redirected", file=out)
        if self.path == "/__axe_tunnel_auth":
            self.send_response(302)
            self.send_header("Location", "/tide")
            self.end_headers()
            return
        local = f"http://127.0.0.1:{relay.server_port}"
        title = {"/tide": "Tide times", "/north": "North headland"}.get(self.path, "Public trail guide")
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(f"""<!doctype html><meta name="viewport" content="width=device-width">
<style>:root {{color-scheme:light dark}} body {{font:18px system-ui;margin:24px}}
a {{display:block;padding:12px 0;color:light-dark(#1766bb,#71b7ff)}} h1 {{font-size:28px}}</style>
<h1>{title}</h1><p>Coastal walk &middot; Saturday</p>
<a href="http://localhost:{outside.server_port}/north">Explore north</a>
<a target="_blank" href="{local}/file-checks">Trail files</a>
<a target="_blank" href="{local}/tunnel/auth?tunnel=coast">Tide forecast</a>
<p id="stamp"></p><script>
if (location.pathname === '/') localStorage.setItem('trail', 'local');
if (window.webkit?.messageHandlers?.axe || window.ReactNativeWebView ||
    (location.pathname === '/tide' && localStorage.getItem('trail')))
  document.querySelector('h1').textContent = 'Unexpected browser data';
if (performance.getEntriesByType('navigation')[0].type === 'reload')
document.getElementById('stamp').textContent = 'Updated ' + document.querySelector('h1').textContent</script>""".encode())


outside = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Outside)
threading.Thread(target=outside.serve_forever, daemon=True).start()
external = f"http://127.0.0.1:{outside.server_port}"
# The relay supplies test pages and an outside origin. The real server handles
# authentication, file bytes, ranges and document exports.
class Relay(http.server.BaseHTTPRequestHandler):
    # No buffered read-ahead when passing the HTTP upgrade to the real server.
    rbufsize = 0

    def handle_one_request(self):
        first = self.rfile.readline()
        if not first or first.startswith(b"\x16"):
            return
        method, target, _ = first.decode().split()
        headers = http.client.parse_headers(self.rfile)
        path = urllib.parse.urlsplit(target).path
        if not headers.get("Upgrade"):
            del headers["Connection"]
            headers["Connection"] = "close"
        if path.startswith("/"):
            with (work / "requests").open("a") as out:
                print(
                    method,
                    path,
                    "key" if headers.get("Authorization") else "-",
                    "cookie" if headers.get("Cookie") else "-",
                    file=out,
                )
        if path in ("/routines", "/goals") and not (work / path[1:]).exists():
            # Only this test owns this disposable database. Revoke its current
            # browser session and let the real portal detect the expiry.
            with sqlite3.connect(work / "fixture.db") as db:
                db.execute(
                    "UPDATE tokens SET revoked_at=? WHERE kind='session' AND revoked_at IS NULL",
                    (int(time.time()),),
                )
            (work / path[1:]).touch()
        if path in ("/file-checks", "/sandbox-check"):
            # Test WebKit's CSP handling on a frame independent of blob navigation policy.
            sandbox = path == "/sandbox-check"
            data = (
                b"<body>Sandbox loaded<script>document.body.textContent='Sandbox script ran'</script>"
                if sandbox else checks.encode()
            )
            policy = "Content-Security-Policy: sandbox\r\n" if sandbox else ""
            self.wfile.write(
                f"HTTP/1.1 200 OK\r\n{policy}Content-Type: text/html\r\nContent-Length: {len(data)}\r\n\r\n".encode()
                + data
            )
            return
        if path == "/tunnel/auth" and headers.get("Authorization") == "Bearer " + key:
            self.wfile.write(
                f"HTTP/1.1 302 Found\r\nLocation: {external}/__axe_tunnel_auth\r\nContent-Length: 0\r\n\r\n".encode()
            )
            return
        if path == "/redirect":
            if (work / "rejected").exists():
                data = b"<h1>Trail reopened</h1>"
                self.wfile.write(f"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {len(data)}\r\n\r\n".encode() + data)
                return
            (work / "rejected").touch()
            self.wfile.write(
                f"HTTP/1.1 302 Found\r\nLocation: {external}/redirected\r\nContent-Length: 0\r\n\r\n".encode()
            )
            return
        with socket.create_connection(("127.0.0.1", port)) as upstream:
            upstream.sendall(
                first + b"".join(f"{k}: {v}\r\n".encode() for k, v in headers.items()) + b"\r\n"
            )
            while True:
                ready, _, _ = select.select([upstream, self.connection], [], [], 90)
                if not ready:
                    return
                for source in ready:
                    data = source.recv(65536)
                    if not data:
                        return
                    (self.connection if source == upstream else upstream).sendall(data)


relay = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Relay)
fixture("bot", "add", "cedar")
fixture(
    "task",
    "add",
    "--owner",
    "bot:cedar",
    "--title",
    "Map the coastal trail",
    "--detail",
    "Check the trail before Saturday.\n\n- Mark the rest stops\n- Confirm the tide times",
)
image = work / "Trail.png"
image.write_bytes(
    (pathlib.Path(__file__).resolve().parents[3] / "desktop/build/icons/512x512.png").read_bytes()
)
sha = fixture("blob", "add", str(image))
fixture(
    "doc",
    "set",
    "trail.md",
    text=f"""# Coastal walk

Meet at the **lighthouse** at 9 AM. Follow the coast north to the old harbour.

## Packing list

- Water and a light jacket
- Lunch for the picnic stop
- A map of the headland

## Waymark

![Trail marker](blob:{sha})
""",
)
fixture(
    "chat",
    "send",
    "cedar",
    f"Saturday plans · [Public guide]({external})",
    "--ref",
    "doc:trail.md",
    "--ref",
    "task:1",
    "--file",
    str(image),
)
html = work / "sample.html"
html.write_text("""<!doctype html><title>Sample file</title><body>Stored markup
<script>
document.title = "Active sample";
document.body.textContent = document.title;
</script></body>""")
page = fixture("blob", "add", str(html))
(work / "html-hash").write_text(page)
# Two seconds of grayscale frames, generated with AVAssetWriter.
video = pathlib.Path(__file__).with_name("range.mp4")
movie = fixture("blob", "add", str(video))
checks = f"""<!doctype html><meta name="viewport" content="width=device-width">
<style>button, a {{display:block; padding:10px}} iframe {{height:52px}}</style>
<button onclick="location.href='/api/blobs/{page}'">Navigate to file</button>
<a href="/api/blobs/{page}">Open file</a>
<nav style="display:flex;flex-wrap:wrap">
<a href="/routines">Visit routines</a><a href="/goals">Visit goals</a>
<a href="/services">Visit services</a><a target="_blank" href="/redirect">Visit redirect</a>
<a href="/settings">Visit settings</a></nav>
<button onclick="location.href='/b/{page}/sample.html'">Navigate to named file</button>
<a download href="/api/docs/file?path=trail.md&download=1">Download trail</a>
<p id="result">Checking responses</p>
<button id="seek" disabled>Seek video</button>
<video id="clip" muted playsinline width="64" preload="metadata" src="/api/blobs/{movie}"></video>
<script>
const clip = document.getElementById('clip');
const seek = document.getElementById('seek');
clip.onloadedmetadata = () => seek.disabled = false;
seek.onclick = () => {{
  clip.play();
  clip.currentTime = 1;
}};
clip.onseeked = () => {{
  clip.pause();
  if (Math.abs(clip.currentTime - 1) < 0.25) seek.textContent = 'Video seek passed';
}};
</script>
<iframe src="/api/blobs/{page}"></iframe>
<iframe src="/sandbox-check"></iframe>
<script>
async function check() {{
  if (document.cookie || window.webkit?.messageHandlers?.axe) return 'Unexpected page credentials';
  const doc = await fetch('/api/docs/file?path=trail.md&download=1');
  if (doc.headers.has('Set-Cookie') || !doc.headers.get('Content-Disposition')?.startsWith('attachment;') ||
      !doc.headers.get('Content-Disposition').includes('trail.md') ||
      !(await doc.text()).startsWith('# Coastal walk')) return 'Export failed';
  const video = await fetch('/api/blobs/{movie}', {{headers: {{Range:'bytes=4-11'}}}});
  if (video.status !== 206 || video.headers.get('Content-Type') !== 'video/mp4' ||
      video.headers.get('Content-Range') !== 'bytes 4-11/{video.stat().st_size}' ||
      video.headers.get('Content-Length') !== '8' ||
      video.headers.get('Accept-Ranges') !== 'bytes' ||
      video.headers.get('Content-Security-Policy') !== 'sandbox' ||
      await video.text() !== 'ftypmp42')
    return 'Range failed';
  return 'Export and range passed';
}}
check().then(text => document.getElementById('result').textContent = text);
</script>"""
(work / "outside-port").write_text(str(outside.server_port))
(work / "relay").write_text(str(relay.server_port))
relay.serve_forever()
