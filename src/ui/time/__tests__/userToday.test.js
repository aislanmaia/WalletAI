import { describe, expect, it } from "vitest";

import { T08, T22, T_LA } from "./instants.js";
import { userTodayYmd } from "../useUserToday.js";

describe("F-H3 userTodayYmd", () => {
  it("a Tokyo member at T22 gets 2026-12-13 even in an SP organization", () => {
    expect(userTodayYmd({ now: T22, userTimezone: "Asia/Tokyo", organizationTimezone: "America/Sao_Paulo" })).toBe("2026-12-13");
  });
  it("without an own zone it follows the organization (SP at T22 -> 2026-12-12)", () => {
    expect(userTodayYmd({ now: T22, userTimezone: null, organizationTimezone: "America/Sao_Paulo" })).toBe("2026-12-12");
  });
  it("without an organization it is São Paulo", () => {
    expect(userTodayYmd({ now: T22 })).toBe("2026-12-12");
    expect(userTodayYmd({ now: T_LA, userTimezone: null, organizationTimezone: null })).toBe("2026-12-13");
  });
  it("an own zone behind the organization gives the earlier day (LA user, Tokyo org, at T_LA)", () => {
    expect(userTodayYmd({ now: T_LA, userTimezone: "America/Los_Angeles", organizationTimezone: "Asia/Tokyo" })).toBe("2026-12-12");
    expect(userTodayYmd({ now: T08, userTimezone: "Asia/Tokyo", organizationTimezone: "America/Sao_Paulo" })).toBe("2026-12-12");
  });
  it("an invalid own zone falls back to the organization's, never to the device", () => {
    expect(userTodayYmd({ now: T22, userTimezone: "-03:00", organizationTimezone: "Asia/Tokyo" })).toBe("2026-12-13");
  });
});
