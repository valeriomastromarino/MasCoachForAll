// The Bluetooth link underneath the devices: Web Bluetooth in a browser, Android's own Bluetooth in the app
// (Capacitor + @capacitor-community/bluetooth-le). The app exists because Chrome on Android drops Garmin watches,
// forgets the chosen device and cannot pair; the native side has none of those limits.
import { Capacitor } from "@capacitor/core";

/** A device the user picked in this session (devices are never remembered: see devices.ts). */
export type GattDevice = { id: string; name: string | null; raw: unknown };

/** The device does not offer this service. */
export class ServiceMissing extends Error {}
/** The user closed the chooser. */
export class ChooserCancelled extends Error {}

/** 16-bit UUID (0x180d…), or a full one in lower case for a maker's own service. */
export type Uuid = number | string;
/** Finds a device by its maker's data in the advertisement: company and first byte. */
export type MakerFilter = { company: number; prefix: number };

/** A connected device. */
export interface Gatt {
  /** Throws ServiceMissing when the device has no such service. */
  need(service: Uuid): Promise<void>;
  read(service: Uuid, characteristic: Uuid): Promise<DataView>;
  notify(service: Uuid, characteristic: Uuid, on: (value: DataView) => void): Promise<void>;
  /** Write with response. */
  write(service: Uuid, characteristic: Uuid, bytes: Uint8Array): Promise<void>;
  /** Write without response where the characteristic takes it, with response otherwise. */
  send(service: Uuid, characteristic: Uuid, bytes: Uint8Array): Promise<void>;
}

export interface BleTransport {
  readonly native: boolean;
  /** Why Bluetooth cannot work here, or null when it can. */
  problem(): string | null;
  /** Opens the chooser (inside a tap). `any` lists every nearby device instead of those advertising `main` (or `maker`, when given). */
  choose(main: Uuid, extra: Uuid[], any: boolean, maker?: MakerFilter): Promise<GattDevice>;
  connect(device: GattDevice, onDrop: () => void): Promise<Gatt>;
  disconnect(device: GattDevice): void;
}

// ── Web Bluetooth ───────────────────────────────────────────────────────────────────────────────────

const dropHandlers = new WeakMap<BluetoothDevice, () => void>();
const valueHandlers = new WeakMap<BluetoothRemoteGATTCharacteristic, (e: Event) => void>();

function wrapWeb(d: BluetoothDevice): GattDevice {
  return { id: d.id, name: d.name ?? null, raw: d };
}

function webSession(server: BluetoothRemoteGATTServer): Gatt {
  const characteristic = async (service: Uuid, characteristic: Uuid) => {
    try {
      return await (await server.getPrimaryService(service)).getCharacteristic(characteristic);
    } catch (e) {
      throw e instanceof DOMException && e.name === "NotFoundError" ? new ServiceMissing(String(service)) : e;
    }
  };
  return {
    async need(service) {
      try {
        await server.getPrimaryService(service);
      } catch (e) {
        throw e instanceof DOMException && e.name === "NotFoundError" ? new ServiceMissing(String(service)) : e;
      }
    },
    async read(service, c) {
      return (await characteristic(service, c)).readValue();
    },
    async notify(service, c, on) {
      const ch = await characteristic(service, c);
      // The browser keeps the same characteristic object across reconnections: drop the old listener or every beat arrives twice.
      const old = valueHandlers.get(ch);
      if (old) ch.removeEventListener("characteristicvaluechanged", old);
      const handler = (e: Event) => {
        const v = (e.target as BluetoothRemoteGATTCharacteristic).value;
        if (v) on(v);
      };
      valueHandlers.set(ch, handler);
      ch.addEventListener("characteristicvaluechanged", handler);
      await ch.startNotifications();
    },
    async write(service, c, bytes) {
      await (await characteristic(service, c)).writeValueWithResponse(bytes as BufferSource);
    },
    async send(service, c, bytes) {
      const ch = await characteristic(service, c);
      if (ch.properties.writeWithoutResponse) await ch.writeValueWithoutResponse(bytes as BufferSource);
      else await ch.writeValueWithResponse(bytes as BufferSource);
    },
  };
}

const web: BleTransport = {
  native: false,
  problem() {
    if (typeof navigator === "undefined" || !("bluetooth" in navigator)) {
      return "Questo browser non ha il Bluetooth per le pagine web: usa Chrome o Edge su Windows o Android.";
    }
    if (typeof window !== "undefined" && !window.isSecureContext) return "Il Bluetooth funziona solo con un indirizzo https.";
    return null;
  },
  async choose(main, extra, any, maker) {
    try {
      const filter = maker ? { manufacturerData: [{ companyIdentifier: maker.company, dataPrefix: new Uint8Array([maker.prefix]) }] } : { services: [main] };
      const d = await navigator.bluetooth.requestDevice(
        any ? { acceptAllDevices: true, optionalServices: [main, ...extra] } : { filters: [filter], optionalServices: [main, ...extra] },
      );
      return wrapWeb(d);
    } catch (e) {
      // Closing the chooser is not an error (Chrome reports it as NotFoundError too, with "cancelled").
      if (e instanceof DOMException && e.name === "NotFoundError" && /cancel/i.test(e.message)) throw new ChooserCancelled();
      throw e;
    }
  },
  async connect(device, onDrop) {
    const raw = device.raw as BluetoothDevice;
    const old = dropHandlers.get(raw);
    if (old) raw.removeEventListener("gattserverdisconnected", old);
    dropHandlers.set(raw, onDrop);
    raw.addEventListener("gattserverdisconnected", onDrop);
    return webSession(await raw.gatt!.connect());
  },
  disconnect(device) {
    try {
      (device.raw as BluetoothDevice).gatt?.disconnect();
    } catch {
      // Already gone.
    }
  },
};

// ── Android (native) ────────────────────────────────────────────────────────────────────────────────

const full = (n: Uuid) => (typeof n === "string" ? n : `0000${n.toString(16).padStart(4, "0")}-0000-1000-8000-00805f9b34fb`);
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

let bleReady: Promise<typeof import("@capacitor-community/bluetooth-le").BleClient> | null = null;
function client() {
  bleReady ??= import("@capacitor-community/bluetooth-le").then(async ({ BleClient }) => {
    await BleClient.initialize({ androidNeverForLocation: true });
    return BleClient;
  });
  // A failed start (Bluetooth off, permission refused) must be retried at the next tap.
  bleReady.catch(() => (bleReady = null));
  return bleReady;
}

/**
 * The plugin runs every call, of every device, in one queue: a connection that waits up to 20 s for a sleeping Zwift
 * Click would hold back the trainer's commands. Devices found by maker (the Click, the only one that reconnects by
 * itself) use a second client, with a queue of its own.
 */
const OWN_QUEUE = "own-queue";
type Client = Awaited<ReturnType<typeof client>>;
let ownClient: Client | null = null;
async function clientOf(device: GattDevice): Promise<Client> {
  const shared = await client();
  if (device.raw !== OWN_QUEUE) return shared;
  return (ownClient ??= new (shared.constructor as new () => Client)());
}

const native: BleTransport = {
  native: true,
  problem: () => null,
  async choose(main, extra, any, maker) {
    const ble = await client();
    try {
      const optionalServices = [main, ...extra].map(full);
      const by = maker ? { manufacturerData: [{ companyIdentifier: maker.company, dataPrefix: view(new Uint8Array([maker.prefix])) }] } : { services: [full(main)] };
      const d = await ble.requestDevice(any ? { optionalServices } : { ...by, optionalServices });
      return { id: d.deviceId, name: d.name ?? null, raw: maker ? OWN_QUEUE : null };
    } catch (e) {
      if (e instanceof Error && /cancel|dismiss|no device selected/i.test(e.message)) throw new ChooserCancelled();
      throw e;
    }
  },
  async connect(device, onDrop) {
    const ble = await clientOf(device);
    await ble.connect(device.id, () => onDrop(), { timeout: 20000 });
    return {
      async need(service) {
        const services = await ble.getServices(device.id);
        if (!services.some((s) => s.uuid.toLowerCase() === full(service))) throw new ServiceMissing(String(service));
      },
      read: (service, c) => ble.read(device.id, full(service), full(c)),
      notify: (service, c, on) => ble.startNotifications(device.id, full(service), full(c), on),
      write: (service, c, bytes) => ble.write(device.id, full(service), full(c), view(bytes)),
      async send(service, c, bytes) {
        const found = (await ble.getServices(device.id)).find((s) => s.uuid.toLowerCase() === full(service));
        const quick = found?.characteristics.find((x) => x.uuid.toLowerCase() === full(c))?.properties.writeWithoutResponse;
        await (quick ? ble.writeWithoutResponse : ble.write).call(ble, device.id, full(service), full(c), view(bytes));
      },
    };
  },
  disconnect(device) {
    void clientOf(device)
      .then((ble) => ble.disconnect(device.id))
      .catch(() => {
        // Not connected, or Bluetooth is off: nothing to close.
      });
  },
};

/** Android's Bluetooth inside the app, Web Bluetooth everywhere else. */
export function transport(): BleTransport {
  return Capacitor.isNativePlatform() ? native : web;
}
