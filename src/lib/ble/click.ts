// Zwift Click V2: two independent controllers («pomelli»), each its own Bluetooth device. Pure byte decoding, testable.
// The right one (+ A B Y Z) talks to any app; the left one is locked by Zwift after about a minute, so it is not used.
// The protocol is not published by Zwift. Facts from two MIT projects that read it from the device:
// github.com/Johannes11833/zwift-cog-v2 and github.com/thomaschampagne/zwiftboard. A firmware update can change it.

export const CLICK = {
  /** Company in the advertisement, and the first byte of its data for the right controller (0x0b is the left one). */
  company: 0x094a,
  rightPrefix: 0x0a,
  /** The same characteristics are under either service, depending on the firmware. */
  services: [0xfc82, "00000001-19ca-4651-86e5-fa29dcdd09d1"] as (number | string)[],
  /** Notify: button frames. */
  buttons: "00000002-19ca-4651-86e5-fa29dcdd09d1",
  /** Write: handshake and commands. */
  command: "00000003-19ca-4651-86e5-fa29dcdd09d1",
  /** Indicate: answers. */
  answer: "00000004-19ca-4651-86e5-fa29dcdd09d1",
  battery: 0x180f,
  batteryLevel: 0x2a19,
} as const;

/** «RideOn» + 2, 3: without it the controller sends nothing. */
export const CLICK_HELLO = new Uint8Array([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e, 0x02, 0x03]);
/** Restarts the controller: it drops the link and is back in about a second. */
export const CLICK_RESTART = new Uint8Array([0x18]);

export type ClickButton = "plus" | "a" | "b" | "y" | "z";

/** Bits of the button map; a bit at 0 means pressed. */
const BITS: Record<ClickButton, number> = { a: 0x10, b: 0x20, y: 0x40, z: 0x80, plus: 0x1000 };
const BUTTONS = Object.keys(BITS) as ClickButton[];

export type ClickFrame = { kind: "buttons"; pressed: ClickButton[] } | { kind: "hello" } | { kind: "locked" } | { kind: "other" };

/** One varint: its low 32 bits and where the next byte is; null when the frame is cut short. */
function varint(v: DataView, i: number): { value: number; next: number } | null {
  let value = 0;
  for (let k = 0; k < 10; k++) {
    if (i + k >= v.byteLength) return null;
    const b = v.getUint8(i + k);
    if (k < 5) value = (value | ((b & 0x7f) << (7 * k))) >>> 0;
    if (b < 0x80) return { value, next: i + k + 1 };
  }
  return null;
}

/** Field 1 (the button map) of the small protobuf message in a button frame. */
function buttonMap(v: DataView): number | null {
  let i = 1;
  while (i < v.byteLength) {
    const key = varint(v, i);
    if (!key) return null;
    i = key.next;
    const wire = key.value & 7;
    if (wire === 0) {
      const x = varint(v, i);
      if (!x) return null;
      if (key.value >>> 3 === 1) return x.value;
      i = x.next;
    } else if (wire === 2) {
      const len = varint(v, i);
      if (!len) return null;
      i = len.next + len.value;
    } else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else return null;
  }
  return null;
}

export function parseClickFrame(v: DataView): ClickFrame {
  if (v.byteLength >= 6 && [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e].every((b, i) => v.getUint8(i) === b)) return { kind: "hello" };
  if (v.byteLength < 2) return { kind: "other" };
  const op = v.getUint8(0);
  // Only the left controller asks to be unlocked (ff 03) or reports its lock (ff 05 00 ea).
  if (op === 0xff && (v.getUint8(1) === 0x03 || (v.getUint8(1) === 0x05 && v.byteLength > 3 && v.getUint8(3) === 0xea))) return { kind: "locked" };
  if (op === 0x23) {
    const map = buttonMap(v);
    if (map !== null) return { kind: "buttons", pressed: BUTTONS.filter((b) => (map & BITS[b]) === 0) };
  }
  return { kind: "other" };
}
