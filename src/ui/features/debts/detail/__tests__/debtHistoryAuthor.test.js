import { describe, expect, it } from "vitest";
import { eventText } from "../debtHistoryModel.js";

describe("histórico: autoria da consultoria", () => {
  const debt = { currency: "BRL" };
  const opened = (role) => ({ type: "OPENED", payload: {}, recorded_by: { name: "Ricardo Mendes", role } });
  it("consultoria: “{nome} · consultoria”", () => {
    expect(eventText(opened("consultant"), debt).detail).toContain("por Ricardo Mendes · consultoria");
    expect(eventText(opened("consultant"), debt).detail).not.toContain("(consultora)");
  });
  it("dono: só o nome", () => {
    expect(eventText(opened("owner"), debt).detail).toContain("por Ricardo Mendes");
    expect(eventText(opened("owner"), debt).detail).not.toContain("consultoria");
  });
});
