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
