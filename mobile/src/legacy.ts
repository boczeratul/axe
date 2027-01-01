import type { Writing } from "./writing";
import { requireOptionalNativeModule } from "expo";
import { parseAddress, validKey } from "./address";
import type { Server } from "./session";

export const legacy = requireOptionalNativeModule<{ read(): Promise<Server | null>; forget(): Promise<void> }>("LegacyConnection");

/** Only the previous app's origin and key, never its portal cookie or draft identifier. */
export async function importConnection(read: () => Promise<Server | null>, save: (server: Server) => Promise<void>) {
  const old = await read();
  if (!old || !/^https?:\/\//i.test(old.url) || !validKey(old.key)) return null;
  const address = parseAddress(old.url);
  if (!address || (address.typedHttp && !address.local)) return null;
  const server = { url: (address.typedHttp ? "http://" : "https://") + address.host, key: old.key };
  await save(server);
  return server;
}

/** Import plain, unsent text only. A sent key, quote or upload cannot safely be
 * reconstructed in a different outbox. Never overwrite a newer local draft. */
export function importDrafts(raw: string, writing: Pick<Writing, "has" | "setDraft" | "flush">) {
  const entries = JSON.parse(raw);
  if (!entries || typeof entries !== "object") return;
  for (const [id, value] of Object.entries(entries)) {
    const d = value as { text?: unknown; key?: unknown; quote?: unknown; attachments?: unknown };
    if (typeof d?.text !== "string" || !d.text.trim() || d.key || d.quote || !Array.isArray(d.attachments) || d.attachments.length) continue;
    const box = /^chat-[1-9]\d*$/.test(id) ? Number(id.slice(5)) : /^todo-[bmt][1-9]\d*$/.test(id) ? "todo." + id.slice(5) : null;
    if (box !== null && !writing.has(box)) writing.setDraft(box, d.text);
  }
  writing.flush();
}
