// File pickers and the CLI can upload source files as application/octet-stream.
const source =
  /\.(?:txt|log|csv|tsv|jsonl?|ndjson|xml|ya?ml|toml|ini|conf|env|sql|graphql|html?|css|scss|less|[cm]?[jt]sx?|vue|svelte|py|rb|php|pl|lua|r|sh|bash|zsh|fish|ps1|swift|m|mm|[ch](?:pp|xx)?|cc|cs|java|kt[s]?|go|rs|dart|scala|exs?|zig|diff|patch)$/i;

export function textFormat(name: string, mime: string) {
  const type = mime.split(";")[0].trim().toLowerCase();
  if (/\.(?:md|markdown|mdown)$/i.test(name) || /^text\/(?:x-)?markdown$/.test(type)) return "markdown";
  if (
    type.startsWith("text/") ||
    /^application\/(?:[\w.-]+\+)?(?:json|xml|javascript|x-javascript|typescript|yaml)$/.test(type)
  )
    return "plain";
  if (source.test(name) || /^(?:Makefile|Dockerfile|CMakeLists\.txt)$/i.test(name)) return "plain";
}
