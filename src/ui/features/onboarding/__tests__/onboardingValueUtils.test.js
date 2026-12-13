import { describe, expect, it } from "vitest";
import {
  buildImmediateRecurringPreview,
  buildOrganizationDescription,
  formatLocalIsoDate,
  parseMoneyInput,
} from "../onboardingValueUtils.js";
import { userTodayYmd } from "../../../time/useUserToday.js";

describe("onboardingValueUtils", () => {
  it("converte valores monetários brasileiros com milhar", () => {
    expect(parseMoneyInput("5.000,00")).toBe(5000);
    expect(parseMoneyInput("2.200,50")).toBe(2200.5);
    expect(parseMoneyInput("")).toBeNull();
  });

  it("gera data local ISO sem depender de UTC", () => {
    expect(formatLocalIsoDate(new Date(2026, 2, 24, 23, 30, 0))).toBe("2026-03-24");
  });

  it("gera preview imediato da recorrência com próximo vencimento correto", () => {
    expect(buildImmediateRecurringPreview({
      temRec: "sim",
      recDesc: "Salário",
      recVal: "2.200,00",
      recDia: "10",
      recTipo: "fixo",
    }, "2026-03-24")).toMatchObject({
      desc: "Salário",
      val: 2200,
      dia: 10,
      proximo: "10/04/2026",
      inicio: "Mar 2026",
      valorTipo: "fixo",
    });
  });

  it("T22: o aparelho já está em 01/04, mas o fuso escolhido no resumo ainda está em 31/03 — a prévia parte de 31/03", () => {
    const now = new Date("2026-04-01T01:00:00Z"); // aparelho (UTC) = 01/04; São Paulo = 31/03
    const todayYmd = userTodayYmd({ now, userTimezone: "America/Sao_Paulo" });
    expect(todayYmd).toBe("2026-03-31");
    const preview = buildImmediateRecurringPreview({ temRec: "sim", recVal: "1.000,00", recDia: "31" }, todayYmd);
    expect(preview).toMatchObject({ proximo: "31/03/2026", inicio: "Mar 2026" });
  });

  it("sem o dia do fuso escolhido não há prévia (nunca o relógio do aparelho)", () => {
    expect(buildImmediateRecurringPreview({ temRec: "sim", recVal: "1.000,00", recDia: "10" })).toBeNull();
    expect(buildImmediateRecurringPreview({ temRec: "sim", recVal: "1.000,00", recDia: "10" }, null)).toBeNull();
  });

  it("gera descrição coerente para o tipo de organização selecionado", () => {
    expect(buildOrganizationDescription("couple")).toBe("Organizacao de casal criada no onboarding");
    expect(buildOrganizationDescription("casal")).toBe("Organizacao de casal criada no onboarding");
    expect(buildOrganizationDescription("business")).toBe("Organizacao de negocio criada no onboarding");
    expect(buildOrganizationDescription("negocio")).toBe("Organizacao de negocio criada no onboarding");
    expect(buildOrganizationDescription("personal")).toBe("Organizacao pessoal criada no onboarding");
    expect(buildOrganizationDescription("outro")).toBe("Organizacao pessoal criada no onboarding");
  });
});
