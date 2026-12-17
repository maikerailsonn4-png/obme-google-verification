import { describe, expect, it } from "vitest";
import {
  parsePrintScreenState,
  printScreenBanSettingKey,
  printScreenSignalSettingKey,
  recordPrintScreenSignal,
} from "./_core/examCapturePolicy";

describe("exam capture deterrence policy", () => {
  it("blocks on the third distinct PrintScreen signal", () => {
    let state = parsePrintScreenState(null);
    for (const now of [10_000, 12_000]) {
      const result = recordPrintScreenSignal(state, now);
      expect(result.accepted).toBe(true);
      state = result.state;
    }
    const third = recordPrintScreenSignal(state, 14_000);
    expect(third.accepted).toBe(true);
    expect(third.state.count).toBe(3);
    expect(third.state.blocked).toBe(true);
    expect(recordPrintScreenSignal(third.state, 16_000).accepted).toBe(false);
  });

  it("debounces repeated browser events and parses malformed state safely", () => {
    const first = recordPrintScreenSignal(parsePrintScreenState(null), 10_000);
    const repeated = recordPrintScreenSignal(first.state, 11_000);
    expect(repeated.accepted).toBe(false);
    expect(repeated.state.count).toBe(1);
    expect(parsePrintScreenState("not-json")).toEqual({ count: 0, lastSignalAt: 0, blocked: false });
  });

  it("uses opaque, deterministic, keyed ban keys without embedding email", () => {
    const key = Buffer.alloc(32, 7);
    const first = printScreenBanSettingKey(" Person@Example.com ", key);
    expect(first).toBe(printScreenBanSettingKey("person@example.com", key));
    expect(first).not.toContain("person@example.com");
    expect(first).not.toBe(printScreenBanSettingKey("person@example.com", Buffer.alloc(32, 8)));
    expect(first.length).toBeLessThanOrEqual(80);
    expect(printScreenSignalSettingKey("12345678-1234-1234-1234-123456789abc").length).toBeLessThanOrEqual(80);
  });
});
