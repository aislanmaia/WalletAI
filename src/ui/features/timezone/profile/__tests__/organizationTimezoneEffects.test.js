import { describe, expect, it } from "vitest";

import { T22, T_TOKYO } from "../../../../time/__tests__/instants.js";
import { describeTimezoneChange, isNoopTimezoneChange } from "../organizationTimezoneEffects.js";

const SP = "America/Sao_Paulo";
const TOKYO = "Asia/Tokyo";
const texts = (change) => change.items.map((item) => item.text);

describe("F-C2 effects of changing the organization zone", () => {
  it("later: SP -> Tokyo at T22 says 13/12 and that paid-on-13/12 starts counting now", () => {
    const change = describeTimezoneChange({ currentZone: SP, newZone: TOKYO, now: T22 });
    expect(change.kind).toBe("later");
    expect(texts(change)).toEqual([
      'O "hoje" da organização passa a ser 13/12, para todos os membros.',
      "O que já foi pago com data de 13/12 passa a contar no saldo agora.",
      "Nenhum lançamento muda de data.",
    ]);
  });

  it("earlier: Tokyo -> SP one hour after T_TOKYO says what leaves the balance until 13/12 arrives", () => {
    const now = new Date(T_TOKYO.getTime() + 3600_000);
    const change = describeTimezoneChange({ currentZone: TOKYO, newZone: SP, now });
    expect(change.kind).toBe("earlier");
    expect(texts(change)).toEqual([
      'O "hoje" da organização passa a ser 12/12, para todos os membros.',
      "O que foi pago, transferido ou ajustado com data de 13/12 sai do saldo de agora até 13/12 chegar lá. Nenhum lançamento é apagado.",
      "Nenhum lançamento muda de data.",
    ]);
  });

  it("same day (SP -> Manaus at T22): 'continua' plus the last line", () => {
    const change = describeTimezoneChange({ currentZone: SP, newZone: "America/Manaus", now: T22 });
    expect(change.kind).toBe("same");
    expect(texts(change)).toEqual(['O "hoje" da organização continua 12/12.', "Nenhum lançamento muda de data."]);
  });

  it("the dates are bold, the rest is not", () => {
    const change = describeTimezoneChange({ currentZone: SP, newZone: TOKYO, now: T22 });
    expect(change.items[0].parts.filter((part) => part.bold).map((part) => part.text)).toEqual(["13/12"]);
    expect(change.items[2].parts.some((part) => part.bold)).toBe(false);
  });

  it("the pair of cards shows short name, weekday, day and hour of each zone", () => {
    const change = describeTimezoneChange({ currentZone: SP, newZone: TOKYO, now: T22 });
    expect(change.current).toEqual({ name: "Brasília", line: "sáb, 12/12 · 22:00" });
    expect(change.next).toEqual({ name: "Tóquio", line: "dom, 13/12 · 10:00" });
  });
});

describe("F-C3 a pick that changes nothing closes without a dialog", () => {
  it("same id and equivalent zones are no-ops; different offsets are not", () => {
    expect(isNoopTimezoneChange(SP, SP, T22)).toBe(true);
    expect(isNoopTimezoneChange(SP, "America/Fortaleza", T22)).toBe(true);
    expect(isNoopTimezoneChange(SP, "America/Manaus", T22)).toBe(false);
    expect(isNoopTimezoneChange(SP, TOKYO, T22)).toBe(false);
  });
});
