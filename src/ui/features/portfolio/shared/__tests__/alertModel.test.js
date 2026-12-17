import { describe, expect, it } from "vitest";

import {
  alertAriaName,
  alertBadge,
  alertName,
  alertNoticeText,
  alertPrimaryLabel,
  alertSentence,
  alertErrorText,
  snoozeSheetTitle,
  snoozeOptionList,
  snoozedLineText,
  sortAlerts,
} from "../alertModel.js";

const TODAY = "2026-12-15";
const money = (amount, currency = "BRL") => ({ amount, currency });

const cdb = {
  alert_key: "maturity:p1:2027-01-09",
  kind: "maturity",
  subject_id: "p1",
  cycle_key: "2027-01-09",
  params: { position_id: "p1", position_name: "CDB XP 110% do CDI", account_id: "a1", account_name: "XP Investimentos", account_short_name: "XP", maturity_on: "2027-01-09", days_left: 25, status: "upcoming", value: money("34180.42"), checked_on: "2026-11-30" },
  open_target: { type: "position", id: "p1" },
  snooze_options: [
    { code: "in_7_days", until: "2026-12-22" },
    { code: "week_before_maturity", until: "2027-01-02" },
    { code: "on_maturity", until: "2027-01-09" },
  ],
};
const avenue = {
  alert_key: "stale:a5:2026-11",
  kind: "stale",
  subject_id: "a5",
  cycle_key: "2026-11",
  params: { account_id: "a5", account_name: "Avenue Securities", account_short_name: "Avenue", missing_month: "2026-11", last_value: money("1741.20", "USD"), last_checked_on: "2026-10-31", days_since: 45 },
  open_target: { type: "institution", id: "a5" },
  snooze_options: [
    { code: "in_7_days", until: "2026-12-22" },
    { code: "end_of_month", until: "2026-12-31" },
  ],
};
const text = (parts) => parts.map((p) => p.text).join("");

describe("alertModel · selo e frase do aviso (R-AV3, R-AV4, R-AV12)", () => {
  it("vencimento: selo por dias restantes (n ≥ 2, amanhã, hoje) e vencido com a data", () => {
    expect(alertBadge(cdb, TODAY).label).toBe("vence em 25 dias");
    expect(alertBadge({ ...cdb, params: { ...cdb.params, days_left: 1 } }, TODAY).label).toBe("vence amanhã");
    expect(alertBadge({ ...cdb, params: { ...cdb.params, days_left: 0, status: "due_today" } }, TODAY).label).toBe("vence hoje");
    expect(alertBadge({ ...cdb, params: { ...cdb.params, days_left: -3, status: "overdue", maturity_on: "2026-12-12" } }, TODAY).label).toBe("venceu em 12/12 · confira o valor");
  });

  it("sem atualizar: selo “falta conferir”", () => {
    expect(alertBadge(avenue, TODAY).label).toBe("falta conferir");
  });

  it("frase de vencimento com o ano de fora (09/01/2027) e o valor conferido", () => {
    expect(text(alertSentence(cdb, TODAY))).toBe("CDB XP 110% do CDI vence em 09/01/2027 · R$ 34.180,42 conferidos em 30/11");
    expect(alertSentence(cdb, TODAY)[0]).toEqual({ text: "CDB XP 110% do CDI", strong: true });
  });

  it("vencimento sem valor conferido: a frase sai sem o trecho (nunca R$ 0,00)", () => {
    const bare = { ...cdb, params: { ...cdb.params, value: null, checked_on: null } };
    expect(text(alertSentence(bare, TODAY))).toBe("CDB XP 110% do CDI vence em 09/01/2027");
  });

  it("sem atualizar: mês anterior ao de hoje → “em novembro”; mais antigo → “desde outubro”", () => {
    expect(text(alertSentence(avenue, TODAY))).toBe("Sem conferência em novembro: Avenue · último valor US$ 1.741,20 em 31/10");
    const older = { ...avenue, params: { ...avenue.params, missing_month: "2026-10", last_checked_on: "2026-09-30" } };
    expect(text(alertSentence(older, TODAY))).toBe("Sem conferência desde outubro: Avenue · último valor US$ 1.741,20 em 30/09");
  });

  it("sem atualizar sem último valor: frase sem o trecho", () => {
    const bare = { ...avenue, params: { ...avenue.params, last_value: null } };
    expect(text(alertSentence(bare, TODAY))).toBe("Sem conferência em novembro: Avenue");
  });

  it("virada de ano: dezembro de 2026 e hoje em janeiro → “em dezembro”", () => {
    const jan = { ...avenue, params: { ...avenue.params, missing_month: "2026-12" } };
    expect(text(alertSentence(jan, "2027-01-10"))).toContain("Sem conferência em dezembro: Avenue");
  });

  it("nome, ação principal e nome acessível por tipo (R-AV11)", () => {
    expect(alertName(cdb)).toBe("CDB XP 110% do CDI");
    expect(alertName(avenue)).toBe("Avenue");
    expect(alertPrimaryLabel(cdb)).toBe("Ver o investimento");
    expect(alertPrimaryLabel(avenue)).toBe("Conferir valor");
    expect(alertAriaName(cdb)).toBe("Abrir CDB XP 110% do CDI");
  });
});

describe("alertModel · ordem (R-AV1)", () => {
  it("vencimento (mais perto primeiro) antes de sem atualizar (mais antigo primeiro); empate por nome", () => {
    const later = { ...cdb, alert_key: "m2", params: { ...cdb.params, position_name: "LCI", days_left: 40 } };
    const sameA = { ...cdb, alert_key: "m3", params: { ...cdb.params, position_name: "Bravo", days_left: 25 } };
    const sameB = { ...cdb, alert_key: "m4", params: { ...cdb.params, position_name: "Alfa", days_left: 25 } };
    const oldStale = { ...avenue, alert_key: "s2", params: { ...avenue.params, account_short_name: "Zeta", last_checked_on: "2026-08-31" } };
    const order = sortAlerts([avenue, later, oldStale, sameA, sameB]).map((a) => a.alert_key);
    expect(order).toEqual(["m4", "m3", "m2", "s2", "stale:a5:2026-11"]);
  });

  it("não muda a lista original", () => {
    const input = [avenue, cdb];
    sortAlerts(input);
    expect(input[0]).toBe(avenue);
  });
});

describe("alertModel · opções de adiar (R-AV5: só as do servidor)", () => {
  it("traduz o código em rótulo com a data dd/mm e manda o until do servidor", () => {
    expect(snoozeOptionList(cdb, TODAY)).toEqual([
      { key: "in_7_days", label: "Em 7 dias (22/12)", until: "2026-12-22" },
      { key: "week_before_maturity", label: "7 dias antes de vencer (02/01)", until: "2027-01-02" },
      { key: "on_maturity", label: "No dia em que vence (09/01)", until: "2027-01-09" },
    ]);
    expect(snoozeOptionList(avenue, TODAY).map((o) => o.label)).toEqual(["Em 7 dias (22/12)", "No fim do mês (31/12)"]);
  });

  it("código desconhecido: só a data, nunca o código cru; sem opções → lista vazia", () => {
    const odd = { ...cdb, snooze_options: [{ code: "next_tuesday", until: "2026-12-22" }] };
    expect(snoozeOptionList(odd, TODAY)[0].label).toBe("22/12");
    expect(snoozeOptionList({ ...cdb, snooze_options: [] }, TODAY)).toEqual([]);
  });

  it("título da folha do celular", () => {
    expect(snoozeSheetTitle(cdb)).toBe("Adiar o aviso do CDB XP 110% do CDI");
    expect(snoozeSheetTitle(avenue)).toBe("Adiar o aviso de Avenue");
  });
});

describe("alertModel · linha de adiados (R-AV6, R-AV7)", () => {
  const item = (alert, until) => ({ action_id: `act-${alert.alert_key}`, alert, snooze_until: until });

  it("1 adiado: nome e data da volta; sem artigo antes da instituição (O5)", () => {
    expect(snoozedLineText({ count: 1, next_return_on: "2026-12-22", items: [item(cdb, "2026-12-22")] }, TODAY)).toBe("1 aviso adiado · o aviso do CDB XP 110% do CDI volta em 22/12");
    expect(snoozedLineText({ count: 1, next_return_on: "2026-12-22", items: [item(avenue, "2026-12-22")] }, TODAY)).toBe("1 aviso adiado · o aviso de Avenue volta em 22/12");
  });

  it("2 ou mais: o próximo volta em {data}; nenhum: sem linha", () => {
    expect(snoozedLineText({ count: 2, next_return_on: "2026-12-22", items: [] }, TODAY)).toBe("2 avisos adiados · o próximo volta em 22/12");
    expect(snoozedLineText({ count: 0, next_return_on: null, items: [] }, TODAY)).toBeNull();
    expect(snoozedLineText(null, TODAY)).toBeNull();
  });
});

describe("alertModel · avisos pretos e erros (R-AV9)", () => {
  it("adiar, dispensar vencimento, dispensar sem atualizar, trazer de volta", () => {
    expect(alertNoticeText("snooze", cdb, { today: TODAY, until: "2026-12-22" })).toBe("Aviso adiado para 22/12.");
    expect(alertNoticeText("dismiss", cdb, { today: TODAY })).toBe("Aviso do CDB XP 110% do CDI dispensado.");
    expect(alertNoticeText("dismiss", avenue, { today: TODAY })).toBe("Aviso dispensado: Avenue. Volta se passar mais um mês sem conferir.");
    expect(alertNoticeText("restore", cdb, { today: TODAY })).toBe("Aviso de volta.");
  });

  it("consultora: o adiar diz de quem é a conta", () => {
    expect(alertNoticeText("snooze", cdb, { today: TODAY, until: "2026-12-22", clientName: "Camila" })).toBe("Aviso adiado para 22/12 na conta de Camila.");
    expect(alertNoticeText("snooze", cdb, { today: TODAY, until: "2026-12-22", clientView: true, clientName: null })).toBe("Aviso adiado para 22/12.");
  });

  it("erros do servidor viram o texto da A8; o resto é “Não foi possível salvar”", () => {
    expect(alertErrorText("ALERT_NOT_ACTIVE")).toBe("Este aviso já mudou. A lista foi atualizada.");
    expect(alertErrorText("SNOOZE_DATE_INVALID")).toBe("Escolha uma das datas da lista.");
    expect(alertErrorText("INVESTMENT_BUSY")).toBe("Outra alteração está em andamento. Tente de novo em alguns segundos.");
    expect(alertErrorText("QUALQUER")).toBe("Não foi possível salvar");
    expect(alertErrorText(null)).toBe("Não foi possível salvar");
  });
});
