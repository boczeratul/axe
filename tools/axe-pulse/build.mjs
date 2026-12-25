import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const here = import.meta.dirname;
const source = realpathSync(process.argv[2]);
const git = (...args) => execFileSync("git", args, { cwd: source, encoding: "utf8" }).trim();
const sha = git("rev-parse", "HEAD");
git("diff", "--exit-code", "HEAD", "--", "desktop/src", "packages");
const require = createRequire(join(source, "package.json"));
const { build } = await import(require.resolve("vite"));
const { output } = await build({
  root: source, configFile: false, logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      upstream: join(source, "desktop/src/renderer"),
      quiet: join(source, "packages/ui/src"),
      "@axe-os/ui": join(here, "ui.js"),
      "../../workspace-store": join(here, "workspace.jsx"),
      "../../link-router": join(here, "workspace.jsx"),
      "../link-context": join(here, "workspace.jsx"),
      "./node-runtimes": join(here, "runtimes.jsx"),
    },
  },
  build: {
    write: false, cssCodeSplit: false, target: "es2022", minify: true,
    rollupOptions: { input: join(here, "mount.jsx"), preserveEntrySignatures: "strict",
      output: { format: "es", codeSplitting: false } },
  },
});
const js = output.find(x => x.type === "chunk");
const css = output.find(x => x.fileName.endsWith(".css"));
if (output.length !== 2 || !js || !css || js.imports.length || js.dynamicImports.length || /url\(/.test(css.source))
  throw Error("Expected one self-contained module and inline styles");
const dir = join(here, "widget");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "index.js"), js.code + "\nconst pulseStyles = " + JSON.stringify(css.source) + ";\n");
const schema = { type: "object", properties: {}, additionalProperties: false };
writeFileSync(join(dir, "manifest.json"), JSON.stringify({
  schemaVersion: "canvas.widget.v1", source: "store", id: "axe-pulse", title: "Pulse (preview)",
  version: "0.1.0", defaults: {}, bindingsSchema: schema, configSchema: schema,
  sizing: { minWidth: 320, minHeight: 220 },
  requestedCapabilities: ["tasks.list", "task.detail", "nodes.list", "bots.list", "runtimes.list",
    "node.metrics", "services.list", "routines.list", "stats.cost", "stats.history", "stats.attention"]
    .map(view => ({ view, access: "read" })),
}, null, 2));
console.log(sha);
