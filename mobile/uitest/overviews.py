"""Synthetic operations on the loopback relay. No worker or live instance."""
import datetime
import os
from pathlib import Path
import json
import time
import urllib.parse


def stamp(minutes=0):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def seed(fixture, work):
    for title in ["Confirm the ferry times", "Check the footbridge", "Write the route notes"]:
        fixture("task", "add", "--owner", "bot:cedar", "--title", title)
    for name, title, js in [
        ("distance", "Trail distance", "export function mount(root) {root.textContent='Twelve miles'}"),
        ("unsafe", "Untrusted example", """export function mount(root) {
            root.textContent='Blocked requests';
            fetch('/widget-network').catch(()=>{});
            window.top.postMessage({type:'hub_action', payload:'x'.repeat(70000)}, '*');
            window.location.href = '/widget-navigation';
        }"""),
    ]:
        file = work / (name + ".js")
        file.write_text(js)
        sha = fixture("blob", "add", str(file))
        with (work / "widget-hashes").open("a") as out:
            print(sha, file=out)
        manifest = dict(schemaVersion="canvas.widget.v1", id=name, version="1.0.0", title=title,
                        source="store", entry=dict(kind="blob", ref="blob:" + sha),
                        sizing=dict(minWidth=200, minHeight=120), requestedCapabilities=[],
                        configSchema=dict(type="object"), bindingsSchema=dict(type="object"), defaults={})
        fixture("doc", "set", "widgets/" + name + "/manifest.json", text=json.dumps(manifest))
        if name == "distance":
            (work / "updated.json").write_text(json.dumps(dict(manifest, version="1.1.0")))
    if os.getenv("AXE_WIDGET_FIXTURES"):
        folder = Path(os.environ["AXE_WIDGET_FIXTURES"])
        for name in ("svcmap", "axe-pulse"):
            raw = (folder / (name + ".json")).read_text()
            sha = fixture("blob", "add", str(folder / (name + ".js")))
            assert json.loads(raw)["entry"]["ref"] == "blob:" + sha
            fixture("doc", "set", "widgets/" + name + "/manifest.json", text=raw)
        nodes = [dict(id=i, kind=k, name=n, st="ok", why="Sample reading", m=dict(cpu=25, mem=42, disk=38))
                 for i,k,n in [("edge", "edge", "Trail gateway"), ("host:core","host","Atlas"),
                               ("host:backoffice","host","Harbor"), ("host:ridge","host","Ridge"),
                               ("store","db","Trail archive")]]
        links = [dict(st="ok", basis="measured", **{"from":a, "to":b}) for a,b in
                 [("edge","host:core"), ("edge","host:backoffice"), ("host:core","host:ridge"), ("host:ridge","store")]]
        data = dict(at=stamp(), envs={k:dict(nodes=nodes, links=links) for k in ("prod","dev","staging")})
        fixture("doc", "set", os.environ["AXE_WIDGET_MAP_DOC"], text=json.dumps(data))
        fixture("chat", "send", "cedar", "Sample widgets", "--ref", "widget:svcmap", "--ref", "widget:axe-pulse")
    fixture("chat", "send", "cedar", "Trail tools", "--ref", "widget:distance", "--ref", "widget:unsafe")


class Samples:
    def __init__(self):
        self.changed = set()
        self.seq = 1000000
        self.offline = False

    def advance(self, name):
        if name in ("offline", "online"):
            self.offline = name == "offline"
            return
        self.changed.add(name)
        self.seq += 1

    def frame(self):
        data = json.dumps(dict(type="topics_changed", seq=self.seq, topics=["*"])).encode()
        assert len(data) < 126
        return bytes([129, len(data)]) + data

    def read(self, target):
        url = urllib.parse.urlsplit(target)
        path = url.path.removeprefix("/api/")
        params = urllib.parse.parse_qs(url.query)
        changed = self.changed
        if path == "tasks":
            title = "Map the headland trail" if "tasks" in changed else "Map the coastal trail"
            names = [title, "Confirm the ferry times", "Check the footbridge", "Write the route notes"]
            rows = [dict(id=i, title=t, state=state, status=state, owner="bot:cedar",
                         labels=[label], created_at=stamp(240), updated_at=stamp(i*8),
                         deps=dict(blocks=[], blocked_by=[]), pinned_node="ridge", waiting_on=[])
                    for i, (t, state, label) in enumerate(zip(names,
                      ["in_progress", "escalated", "waiting", "pending"],
                      ["maps", "travel", "safety", "maps"]), 1)]
            return [r for r in rows if r["state"] in params.get("state", [r["state"]])
                    and r["owner"] in params.get("owner", [r["owner"]])
                    and params.get("label", [r["labels"][0]])[0] in r["labels"]]
        if path == "runs" and "task" not in params:
            return [dict(id=1, task_id=1, live=True, agent="atlas", started_at=stamp(18),
                         current_activity="Checking paths" if "runs" in changed else "Reading map")]
        if path == "bot-runs":
            return [dict(id=7, bot="cedar", agent="atlas", context="background", live=False,
                         started_at=stamp(60), ended_at=stamp(56), exit_code=0, stop_reason="exit")]
        if path == "asks":
            return [dict(id="a", task=2, kind="escalation", category="decision", bot="cedar",
                         at=stamp(37), question="Take the morning ferry?" if "attention" in changed else "Which ferry?"),
                    dict(id="b", task=None, kind="card", category="digest", bot="cedar",
                         at=stamp(19), question="The weather looks clear until sunset.")]
        if path == "services":
            return [dict(name="trail-feed", bot="cedar", node="node:ridge", enabled=True,
                         status=dict(state="running", started_at=stamp(100), restarts=int("services" in changed))),
                    dict(name="tide-table", bot="cedar", node="node:ridge", enabled=True,
                         schedule=dict(cron="0 6 * * *", timezone="UTC"),
                         status=dict(state="scheduled", next_run_at=stamp(-120)))]
        if path == "services/trail-feed/logs":
            return dict(text="Loaded 24 waypoints\nRoute data is up to date.")
        if path == "nodes":
            return [dict(name="ridge", connected=True, state="active")]
        if path == "node/metrics":
            sample = dict(load1=1.2, load5=1.1, load15=1.0, cpu_percent=38, cpu_cores=8, mem_used_bytes=7*2**30, mem_total_bytes=16*2**30,
                          disk_total_bytes=128*2**30, disk_free_bytes=72*2**30, node_version="1.2.0",
                          runs=dict(task={"bot:cedar": 1}, bot={"bot:cedar": int("pulse" in changed)}))
            return dict(node="ridge", current=sample, points=[], server_version="1.2.0")
        if path == "runtimes":
            return dict(runtimes=[dict(name="atlas", state="ok", harness="claude", in_use=1,
                                       quota=dict(window="five_hour", utilization=0.24),
                                       model_limits=[dict(model="Fable", utilization=1, held=True,
                                                          resets_at=int(time.time())+3600),
                                                     dict(model="Sonnet", utilization=None, held=False)]),
                                  dict(name="delta", state="needs_login" if "fleet" in changed else "ok")])
        if path == "goals":
            return [dict(id=1, name="Coastal guide", state="active", bots=["cedar"], owner="bot:cedar",
                         intent="Publish a walking guide for the bay." if "goals" in changed else "Draft a guide.",
                         budget=dict(cost_week=25, cost_spent=8.4, attention_week=5, attention_spent=2)),
                    dict(id=2, name="Winter walks", state="proposed", bots=["cedar"], intent="Find sheltered routes for windy days.")]
        if path == "routines":
            return [dict(id=1, name="Morning tides", cron="0 7 * * *", title="Check tide times",
                         next_at=int(time.time())+2700, enabled=True, latest_task=1, owner="bot:cedar")]
        if path == "stats/cost":
            amount = 12.50 if "cost" in changed else 10.25
            days = {"7d":7, "30d":30, "24h":1}.get(params.get("since", [""])[0], 14)
            weights = [(i*5)%9+1 for i in range(days)]
            buckets = [dict(start=int(time.time())-(days-1-i)*86400, runs=w,
                            cost=amount*w/sum(weights), splits=dict(owner={"cedar":amount*w/sum(weights)}))
                       for i,w in enumerate(weights)]
            return dict(total=dict(cost=amount, runs=sum(weights)+1, unknown_runs=1),
                        finished=dict(tasks=5, cost_per_task=amount/5), series=dict(buckets=buckets),
                        breakdowns={k:[dict(key=name, runs=sum(weights), cost=amount)]
                                    for k,name in [("model","Summit"),("runtime","atlas"),("owner","cedar")]})
        return None
