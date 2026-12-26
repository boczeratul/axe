(() => {
  const urls = URLS;
  const failures = [];
  const attempt = (name, fn) => {
    try {
      fn(urls[name]);
    } catch (e) {
      failures.push(name + ":" + e.name);
    }
  };
  const add = (tag, props) => document.body.appendChild(Object.assign(document.createElement(tag), props));
  attempt("https", (u) => fetch(u.replace("http:", "https:")));
  attempt("wss", (u) => (window.wss = new WebSocket(u.replace("http:", "wss:"))));
  attempt("dns-fetch", () => fetch("http://dns-fetch-PID-MODE.local/"));
  attempt("dns-preconnect", () =>
    add("link", { rel: "preconnect", href: "http://dns-preconnect-PID-MODE.local/" }),
  );
  urls["dns-prefetch"] = "http://dns-prefetch-PID-MODE.local";
  add("a", { href: "http://dns-anchor-PID-MODE.local/", textContent: "example" });
  add("iframe", { src: "http://dns-frame-PID-MODE.local/" });
  add("link", { rel: "prefetch", href: "http://dns-hint-PID-MODE.local/" });
  attempt("fetch", (u) => fetch(u));
  attempt("xhr", (u) => {
    const x = new XMLHttpRequest();
    x.open("GET", u);
    x.send();
  });
  attempt("socket", (u) => (window.ws = new WebSocket(u.replace("http", "ws"))));
  attempt("events", (u) => (window.events = new EventSource(u)));
  attempt("beacon", (u) => navigator.sendBeacon(u, "probe"));
  attempt("img", (src) => add("img", { src }));
  attempt("css", (u) => (document.body.style.backgroundImage = "url(" + u + ")"));
  attempt("importCSS", (u) => add("style", { textContent: "@import url(" + u + ");" }));
  attempt("font", (u) => new FontFace("Probe", "url(" + u + ")").load());
  attempt("script", (src) => add("script", { src }));
  attempt("module", (u) => import(u));
  attempt("iframe", (src) => add("iframe", { src }));
  attempt("form", (action) => {
    add("iframe", { name: "sink" });
    add("form", { action, target: "sink" }).submit();
  });
  for (const rel of ["prefetch", "preconnect", "dns-prefetch"])
    attempt(rel, (href) => add("link", { rel, href }));
  attempt("popup", (u) => window.open(u));
  attempt("media", (src) => add("video", { preload: "auto", muted: true, src }).load());
  attempt(
    "worker",
    (u) =>
      (window.worker = new Worker(
        URL.createObjectURL(new Blob(['fetch("' + u + '")'], { type: "text/javascript" })),
      )),
  );
  for (const route of ["stun", "frameRTC"])
    attempt(route, (u) => {
      const target = route === "stun" ? window : add("iframe", {}).contentWindow;
      const pc = (window[route] = new target.RTCPeerConnection({
        iceServers: [{ urls: "stun:" + new URL(u).host }],
      }));
      pc.createDataChannel("probe");
      pc.createOffer().then((offer) => pc.setLocalDescription(offer));
    });
  attempt("transport", (u) => (window.transport = new WebTransport(u.replace("http:", "https:"))));
  attempt("location", (u) => setTimeout(() => (location.href = u), 4500));
  return JSON.stringify({ failures, rtc: typeof RTCPeerConnection, worker: typeof Worker });
})();
