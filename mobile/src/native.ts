import { requireNativeModule } from "expo";

export type Credentials = { server: string; id: string };
export type LocalFile = { uri: string; mime: string; size: string; error?: string };

// Neither the hub nor a web view receives a bearer credential.
export const native = requireNativeModule<{
  restore(): Promise<Credentials | null>;
  connect(server: string, key: string, id: string, check: boolean): Promise<number>;
  disconnect(id: string): Promise<void>;
  request(
    id: string,
    path: string,
    method: string,
    body?: Uint8Array,
    mime?: string,
  ): Promise<{ status: number; body: string }>;
  file(id: string, hash: string, name: string): Promise<LocalFile>;
  tunnel(id: string, tunnel: string, next: string): Promise<string>;
  openSocket(id: string, after?: number): Promise<void>;
  closeSocket(id: string): Promise<void>;
  receive(id: string): Promise<{ text?: string; code?: string }>;
  ping(id: string): Promise<void>;
}>("AxeWeb");
