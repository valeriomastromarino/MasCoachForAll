import { describe, expect, it } from "vitest";
import { type ClickButton, parseClickFrame } from "./click";

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);
const BIT: Record<ClickButton | "minus", number> = { a: 0x10, b: 0x20, y: 0x40, z: 0x80, plus: 0x1000, minus: 0x100 };

function frame(...pressed: (ClickButton | "minus")[]): number[] {
  let n = 0xffffffff;
  for (const p of pressed) n -= BIT[p];
  const out = [0x23, 0x08];
  while (n > 0x7f) {
    out.push((n % 128) | 0x80);
    n = Math.floor(n / 128);
  }
  return [...out, n];
}

describe("Zwift Click V2 frames", () => {
  it("reads the released frame captured from a controller", () => {
    expect(parseClickFrame(dv(0x23, 0x08, 0xff, 0xff, 0xff, 0xff, 0x0f))).toEqual({ kind: "buttons", pressed: [] });
  });

  it("reads each button of the right controller, and ignores those of the left one", () => {
    for (const b of ["plus", "a", "b", "y", "z"] as ClickButton[]) expect(parseClickFrame(dv(...frame(b)))).toEqual({ kind: "buttons", pressed: [b] });
    expect(parseClickFrame(dv(...frame("plus", "a", "minus")))).toEqual({ kind: "buttons", pressed: ["a", "plus"] });
  });

  it("skips the other fields and survives a frame cut short", () => {
    expect(parseClickFrame(dv(0x23, 0x1a, 0x02, 0x08, 0x00, ...frame("y").slice(1)))).toEqual({ kind: "buttons", pressed: ["y"] });
    expect(parseClickFrame(dv(0x23, 0x08, 0xff))).toEqual({ kind: "other" });
    expect(parseClickFrame(dv())).toEqual({ kind: "other" });
  });

  it("tells the handshake answer and the locked left controller", () => {
    expect(parseClickFrame(dv(0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e, 2, 3, 9))).toEqual({ kind: "hello" });
    expect(parseClickFrame(dv(0xff, 0x03, 0x00, 0x0a, 0x21))).toEqual({ kind: "locked" });
    expect(parseClickFrame(dv(0xff, 0x05, 0x00, 0xea, 0x05, 0x02, 0x10, 0x01))).toEqual({ kind: "locked" });
    expect(parseClickFrame(dv(0xff, 0x05, 0x00, 0xfa, 0x05))).toEqual({ kind: "other" });
  });
});
