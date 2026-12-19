import { describe, expect, it } from "vitest";

import {
  checkedByText, checkedOnText, clientViewValue, emptyText, loadErrorText, parseInvestmentsPath, seenText,
} from "../ConsultantClientInvestmentsTab.jsx";

describe("R-AI3: autoria na coluna Conferido (computador) e na meta (celular)", () => {
  it("consultor com nome: “conferido por Ricardo”", () => {
    expect(checkedByText({ kind: "consultant", name: "Ricardo" })).toBe("conferido por Ricardo");
  });
  it("conector da cliente: “conferido por um assistente de IA conectado”", () => {
    expect(checkedByText({ kind: "connector", name: null, consultant: false })).toBe("conferido por um assistente de IA conectado");
  });
  it("consultor com conector: “conferido por Ricardo, com um assistente de IA”", () => {
    expect(checkedByText({ kind: "connector", name: "Ricardo", consultant: true })).toBe("conferido por Ricardo, com um assistente de IA");
  });
  it("consultor sem nome: “conferido por quem acompanha suas finanças” (P4)", () => {
    expect(checkedByText({ kind: "consultant", name: null })).toBe("conferido por quem acompanha suas finanças");
  });
  it("a própria pessoa grava sem nome: nada, nunca “por Camila”", () => {
    expect(checkedByText(null)).toBeNull();
    expect(checkedByText(undefined)).toBeNull();
    expect(checkedByText({ kind: "self", name: "Camila" })).toBeNull();
  });
  it("celular: “conferido em 30/11 · por Ricardo”; sem autoria só a data", () => {
    expect(checkedOnText("2026-11-30", "2026-12-15", { kind: "consultant", name: "Ricardo" })).toBe("conferido em 30/11 · por Ricardo");
    expect(checkedOnText("2026-11-30", "2026-12-15", null)).toBe("conferido em 30/11");
  });
});

describe("textos da aba", () => {
  it("R-AI10: Visto em dd/mm/aaaa · não muda com o período", () => {
    expect(seenText("2026-12-15")).toBe("Visto em 15/12/2026 · não muda com o período");
  });
  it("vazio e erro falam do cliente pelo primeiro nome; sem nome, “O cliente”", () => {
    expect(emptyText("Camila Andrade")).toBe("Camila ainda não informou investimentos");
    expect(emptyText("")).toBe("O cliente ainda não informou investimentos");
    expect(loadErrorText("Camila Andrade")).toBe("Não foi possível carregar os investimentos da Camila.");
    expect(loadErrorText(null)).toBe("Não foi possível carregar os investimentos do cliente.");
  });
});

describe("a visão do cliente que a aba entrega às telas da carteira", () => {
  it("é a do cliente: faixa e voz do consultor, sempre pronta, com a organização dele", () => {
    const view = clientViewValue({ organizationId: "org-a", clientName: "Camila Andrade" });
    expect(view).toMatchObject({ isClientView: true, status: "ready", organizationId: "org-a", clientOrganizationId: "org-a", clientName: "Camila Andrade", clientFirstName: "Camila", role: "consultant" });
  });
});

describe("caminhos da carteira que viram estado da aba", () => {
  it.each([
    ["/investments", { view: "list" }],
    ["/investments/new/quick", { view: "create", mode: "quick", accountId: null, from: null, editId: null }],
    ["/investments/new/complete?account=a1&from=account", { view: "create", mode: "complete", accountId: "a1", from: "account", editId: null }],
    ["/investments/new/complete?edit=p9", { view: "create", mode: "complete", accountId: null, from: null, editId: "p9" }],
    ["/investments/check", { view: "check" }],
    ["/investments/idle/a1?from=account&amount=5000.00", { view: "idle", accountId: "a1", from: "account", amount: "5000.00" }],
    ["/investments/p-7", { view: "position", positionId: "p-7" }],
    ["/accounts/a-2", { view: "institution", accountId: "a-2" }],
  ])("%s", (path, expected) => {
    expect(parseInvestmentsPath(path)).toEqual(expected);
  });
  it("caminho desconhecido não vira lista: é ignorado (nunca sai do relatório)", () => {
    expect(parseInvestmentsPath("/dashboard")).toBeNull();
    expect(parseInvestmentsPath("/investments")).toEqual({ view: "list" });
  });
});
