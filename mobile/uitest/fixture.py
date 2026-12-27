"""Authenticating simulator fixture. All ports and keys are disposable."""

import hashlib
import http.client
import http.server
import json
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
import urllib.request

from overviews import Samples, seed
samples = Samples() if "--overviews" in sys.argv or "--widgets" in sys.argv else None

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
a {{display:block;padding:12px 0}} h1 {{font-size:28px}}</style>
<h1>{title}</h1><p>Coastal walk &middot; Saturday</p>
<a href="http://localhost:{outside.server_port}/north">Explore north</a>
<a target="_blank" href="{local}/file-checks">Trail files</a>
<a target="_blank" href="{local}/tunnel/auth?tunnel=coast">Tide forecast</a>
<p id="stamp"></p><script>if (performance.getEntriesByType('navigation')[0].type === 'reload')
document.getElementById('stamp').textContent = 'Updated ' + document.querySelector('h1').textContent</script>""".encode())


outside = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Outside)
threading.Thread(target=outside.serve_forever, daemon=True).start()
external = f"http://127.0.0.1:{outside.server_port}"
# The relay supplies test pages and a node log. The real server handles
# authentication, file bytes, ranges and document exports.
log = [
    {
        "type": "item.completed",
        "item": {
            "id": "1",
            "type": "command_execution",
            "command": "read trail notes",
            "aggregated_output": "Four stops checked.",
            "exit_code": 0,
            "status": "completed",
        },
    },
    {
        "type": "item.completed",
        "item": {
            "id": "2",
            "type": "agent_message",
            "text": "The coastal route is ready. Meet at the lighthouse at 9 AM.",
        },
    },
]


refresh = "--refresh" in sys.argv
boards_ready = threading.Event()
boards_ready.set()


class Relay(http.server.BaseHTTPRequestHandler):
    # No buffered read-ahead when passing the HTTP upgrade to the real server.
    rbufsize = 0

    def handle_one_request(self):
        first = self.rfile.readline()
        if not first:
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
        if not samples and path == "/api/fixture/answer-card":
            with sqlite3.connect(work / "fixture.db") as db:
                db.execute("UPDATE bot_messages SET flags=json_set(flags,'$.answered',json(?)) WHERE id=1",
                           (json.dumps({"label": "West", "data": "w"}),))
            self.wfile.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}")
            return
        if not samples and method == "POST" and path == "/api/chats/2/messages":
            self.rfile.read(int(headers.get("Content-Length", 0)))
            self.wfile.write(b"HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\n\r\n")
            return
        if refresh and path in ("/api/fixture/hold", "/api/fixture/release"):
            if path.endswith("/hold"):
                boards_ready.clear()
            else:
                boards_ready.set()
            self.wfile.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}")
            return
        if refresh and path.endswith("/board"):
            boards_ready.wait(10)
        elif not samples and path == "/api/bots/cedar/board":
            self.wfile.write(b"HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\n\r\n")
            return
        if samples and path.startswith("/api/fixture/"):
            name = path.split("/")[-1]
            if name == "update":
                fixture("doc", "set", "widgets/distance/manifest.json", text=(work / "updated.json").read_text())
            elif name == "remove":
                fixture("doc", "rm", "widgets/distance/manifest.json")
            samples.advance(name)
            self.wfile.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}")
            return
        if samples and headers.get("Authorization") == "Bearer " + key:
            value = samples.read(target)
            if value is not None:
                data = json.dumps(value).encode()
                self.wfile.write(f"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {len(data)}\r\n\r\n".encode() + data)
                return
        if path == "/routines" and not (work / "expired").exists():
            # Only this test owns this disposable database. Revoke its current
            # browser session and let the real portal detect the expiry.
            with sqlite3.connect(work / "fixture.db") as db:
                db.execute(
                    "UPDATE tokens SET revoked_at=? WHERE kind='session' AND revoked_at IS NULL",
                    (int(time.time()),),
                )
            (work / "expired").touch()
        if not samples and path in ("/file-checks", "/sandbox-check"):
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
        if path == "/api/runs/1/log" and headers.get("Authorization") == "Bearer " + key:
            result = {
                "run": run,
                "log_complete": True,
                "page": {
                    "generation": "sample",
                    "start": 0,
                    "end": 200,
                    "size": 200,
                    "lines": [
                        {
                            "text": json.dumps(item),
                            "start": i * 100,
                            "end": (i + 1) * 100,
                            "fragment": False,
                        }
                        for i, item in enumerate(log)
                    ],
                },
            }
            data = json.dumps(result).encode()
            self.wfile.write(
                f"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {len(data)}\r\n\r\n".encode()
                + data
            )
            return
        with socket.create_connection(("127.0.0.1", port)) as upstream:
            upstream.sendall(
                first + b"".join(f"{k}: {v}\r\n".encode() for k, v in headers.items()) + b"\r\n"
            )
            stream = samples and headers.get("Upgrade", "").lower() == "websocket"
            sent = samples.seq if stream else 0
            while True:
                if stream and samples.offline:
                    return
                if stream and sent != samples.seq:
                    sent = samples.seq
                    self.connection.sendall(samples.frame())
                ready, _, _ = select.select([upstream, self.connection], [], [], 0.2 if stream else 90)
                if not ready:
                    if stream:
                        continue
                    return
                for source in ready:
                    data = source.recv(65536)
                    if not data:
                        return
                    (self.connection if source == upstream else upstream).sendall(data)


relay = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Relay)
fixture("bot", "add", "cedar")
if refresh:
    fixture("chat", "send", "cedar", "Meet by the lake at noon")
    (work / "relay").write_text(str(relay.server_port))
    relay.serve_forever()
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
with sqlite3.connect(work / "fixture.db") as db:
    db.execute("""INSERT INTO runs(id,task_id,agent,mode,claim,started_at,ended_at,exit_code,log_path)
        VALUES(1,1,'codex','task','sample','2026-05-10T08:00:00Z','2026-05-10T08:01:00Z',0,'sample')""")
    db.execute("UPDATE tasks SET runs=1 WHERE id=1")
run = json.load(
    urllib.request.urlopen(
        urllib.request.Request(
            f"http://127.0.0.1:{port}/api/runs?task=1", headers={"Authorization": "Bearer " + key}
        )
    )
)[0]
image = work / "Trail.png"
image.write_bytes(
    (pathlib.Path(__file__).resolve().parents[2] / "desktop/build/icons/512x512.png").read_bytes()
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
if not samples:
    fixture("bot", "add", "birch")
    fixture("chat", "send", "birch", "Shelter plans")
    with sqlite3.connect(work / "fixture.db") as db:
        db.execute("""INSERT INTO bot_messages(id,bot_id,direction,chat_id,message_id,kind,text,flags,at)
            SELECT 1,id,'out',10,50,'text','Which shelter works best?',?, '2026-05-10T08:00:00Z'
            FROM bots WHERE name='birch'""", (json.dumps({"buttons": [["South", "s"], ["West", "w"]]}),))
    fixture("bot", "board", "add", "--bot", "birch", "--ref", "card:1", "--section", "Decide", "Choose a shelter")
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
<nav style="display:flex;flex-wrap:wrap">
<a href="/routines">Visit routines</a><a href="/goals">Visit goals</a>
<a href="/services">Visit services</a><a target="_blank" href="/redirect">Visit redirect</a>
<a href="/settings">Visit settings</a></nav>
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
  const doc = await fetch('/api/docs/file?path=trail.md&download=1');
  if (!doc.headers.get('Content-Disposition')?.startsWith('attachment;') ||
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
if samples:
    seed(fixture, work)
(work / "relay").write_text(str(relay.server_port))
relay.serve_forever()
