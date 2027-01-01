import { browser, webLink } from "./web-links";

const server = "https://portal.example:8443";
const hash = "a".repeat(64);
const route = (target: string) => webLink(target, server);

test.each([
  ["routine:3", "/routines/3"], ["goal:trail", "/goals/trail"], ["service:map", "/services/map"],
  ["page:nodes", "/nodes"], ["page:runtimes", "/settings?section=runtimes"], ["/settings?server=https://other.example", "/settings"],
  ["/login?next=%2Fservices", "/services"], ["/login?next=//other.example", "/"], ["/", "/"],
])("%s opens in the Control Plane", (target, path) => {
  expect(route(target)).toEqual({ kind: "portal", url: server + path });
});

test.each([
  "//other.example", "https://user@portal.example", "/api/session", "/api/blobs/bad", "/b/bad", "/d/%zz", "page:unknown",
  "javascript:alert(1)", "data:text/html,hi", "file:///private", "blob:https://x", "task:0", "chat:0", "task:x", "tunnel:../x",
  "/tunnel/auth?tunnel=../x", "/__axe_tunnel_auth?code=sample", "/login?next=/api/session", "/\\other.example",
])("refuses %s", (target) => expect(route(target).kind).toBe("denied"));

test("only the exact origin can open a portal or a native resource", () => {
  for (const host of ["http://portal.example:8443", "https://portal.example", "https://sub.portal.example:8443", "https://portal.example.evil.test:8443", "https://portal.example:8444"]) {
    for (const path of ["/tasks/9", "/d/plan", "/chats/2", "/settings", "/b/" + hash]) expect(route(host + path)).toEqual({ kind: "web", url: host + path });
  }
  for (const path of ["/api/blobs/", "/%61pi//blobs/", "/b/", "https://b.portal.example:8443/b/"]) {
    expect(route(path + hash + "/some%20file.html?download=1")).toEqual({ kind: "preset", widgetId: "axe.blob", bindings: { sha256: hash, name: "some file.html" } });
  }
  expect(route("/d/a%20b?version=old#notes")).toEqual({ kind: "preset", widgetId: "axe.doc", bindings: { path: "a b", version: "old" } });
  expect(route("/chats/1?thread=3")).toMatchObject({ widgetId: "axe.chat", bindings: { threadId: 3 } });
  expect(route("axe://thread/2")).toMatchObject({ widgetId: "axe.chat", bindings: { chatId: 2 } });
  expect(route("/tasks/2")).toMatchObject({ widgetId: "axe.task" });
  expect(route("/bots/cedar")).toEqual({ kind: "bot", bot: "cedar" });
});

test("sealed forms and phone links leave WebKit", () => {
  for (const url of ["/form/#sealed", "/forms/42", "/%66orm/", "https://example.org/axe/form/#sealed", "mailto:example@example.com", "tel:1", "sms:1"])
    expect(route(url)).toEqual({ kind: "external", url: new URL(url, server).href });
});

test("tunnel names, host addresses and handoffs", () => {
  for (const url of ["tunnel:demo", "/tunnel/auth?tunnel=demo&next=//evil.test", "https://t-demo.portal.example:8443/"])
    expect(route(url)).toEqual({ kind: "tunnel", tunnelId: "demo", next: "/" });
  expect(route("https://t-demo-portal.example:8443/path?q=yes#info")).toEqual({ kind: "tunnel", tunnelId: "demo", next: "/path?q=yes#info" });
  expect(browser.validateTunnelHandoffLocation("https://other.example/", "demo").ok).toBe(false);
  expect(browser.validateTunnelHandoffLocation("https://user@t-demo.example/", "demo").ok).toBe(false);
  expect(browser.validateTunnelHandoffLocation("http://localhost/__axe_tunnel_auth?code=sample", "demo").ok).toBe(true);
});
