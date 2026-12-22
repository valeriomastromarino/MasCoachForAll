import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
// Like the plugin's BleClient: every call of one client waits for the one before. Connecting to «click» never answers.
vi.mock("@capacitor-community/bluetooth-le", () => {
  class FakeClient {
    private last: Promise<unknown> = Promise.resolve();
    private queue<T>(fn: () => T | Promise<T>): Promise<T> {
      const next = this.last.then(fn);
      this.last = next.catch(() => {});
      return next;
    }
    initialize = () => this.queue(() => {});
    requestDevice = (o: { manufacturerData?: unknown }) => this.queue(() => ({ deviceId: o.manufacturerData ? "click" : "rullo" }));
    connect = (id: string) =>
      this.queue(() => {
        calls.push(`connect ${id}`);
        if (id === "click") return new Promise<void>(() => {});
      });
    write = (id: string) => this.queue(() => void calls.push(`write ${id}`));
  }
  return { BleClient: new FakeClient() };
});

import { transport } from "./radio";

describe("Android Bluetooth", () => {
  it("keeps commanding the trainer while the Zwift Click does not answer", async () => {
    const t = transport();
    const gatt = await t.connect(await t.choose(0x1826, [], false), () => {});
    const click = await t.choose(0xfc82, [], false, { company: 0x094a, prefix: 0x0a });
    void t.connect(click, () => {});
    await vi.waitFor(() => expect(calls).toContain("connect click"));
    await gatt.write(0x1826, 0x2ad9, new Uint8Array([5, 200, 0]));
    expect(calls.at(-1)).toBe("write rullo");
  }, 2000);
});
