import { describe, expect, it } from "vitest";

import { mobileTopConfig, mobileTopMode } from "../mobileRoutes.js";
import { cardHomeTarget } from "../../routing/cardNav.js";

describe("mobileTopConfig (what the phone top shows per route)", () => {
  it.each([
    ["/dashboard", "Início"],
    ["/", "Início"],
    ["/transactions", "Transações"],
    ["/transactions/abc", "Transações"],
    ["/planning/budgets", "Planejar"],
    ["/recurring", "Recorrências"],
    ["/rhythm", "Ritmo de gastos"],
    ["/accounts", "Minhas Contas"],
    ["/investments", "Meus Investimentos"],
    ["/cards", "Cartões"],
    ["/reports", "Relatórios"],
    ["/profile/account", "Meu Perfil"],
  ])("%s is a main screen titled %s (large title, compact on scroll)", (path, title) => {
    expect(mobileTopConfig(path)).toEqual({ kind: "main", title });
  });

  it("a card screen is an inner screen whose back button names the screen above", () => {
    expect(mobileTopConfig("/cards/c1/transactions")).toMatchObject({ kind: "inner", back: { label: "Cartões", ...cardHomeTarget("c1") } });
    expect(mobileTopConfig("/cards/c1/commitments")).toMatchObject({ kind: "inner", back: { label: "Cartões", ...cardHomeTarget("c1") } });
    expect(mobileTopConfig("/cards/c1/reconcile")).toMatchObject({ kind: "inner", title: "Conciliar fatura" });
  });

  it("'‹ Cartões' leva à tela inicial com o cartão escolhido: /cards?card=<id> (SPEC §6 Voltar)", () => {
    expect(mobileTopConfig("/cards/c9/commitments").back).toEqual({ label: "Cartões", to: "/cards", search: { card: "c9" } });
    expect(mobileTopConfig("/cards/c9/invoices/2026/11").back).toEqual({ label: "Cartões", to: "/cards", search: { card: "c9" } });
  });

  it("a fatura é uma tela de dentro; a rota por fatura do Extrato saiu e não tem mais título próprio", () => {
    expect(mobileTopConfig("/cards/c1/invoices/2026/11/transactions").title).not.toBe("Lançamentos da fatura");
    expect(mobileTopConfig("/cards/c1/invoices/2026/11")).toMatchObject({ kind: "inner", title: "Fatura", back: { label: "Cartões", to: "/cards" } });
  });

  it("resuming an import is still the reconcile screen; only /undo is the undo screen", () => {
    expect(mobileTopConfig("/cards/c1/reconcile/imp9")).toMatchObject({ title: "Conciliar fatura" });
    expect(mobileTopConfig("/cards/c1/reconcile/imp9/undo")).toMatchObject({ title: "Desfazer importação" });
    expect(mobileTopConfig("/accounts/a1/reconcile/imp9")).toMatchObject({ title: "Conciliar extrato" });
    expect(mobileTopConfig("/accounts/a1/reconcile/imp9/undo")).toMatchObject({ title: "Desfazer importação" });
  });

  it("an account reconciliation is an inner screen", () => {
    expect(mobileTopConfig("/accounts/a1/reconcile")).toMatchObject({ kind: "inner", title: "Conciliar extrato", back: { label: "Minhas Contas", to: "/accounts" } });
  });
});

describe("mobileTopMode (the space the shell reserves above the content)", () => {
  it("a main screen reserves only the safe area (large title), even if it scrolls by itself or is selecting", () => {
    expect(mobileTopMode({ kind: "main" })).toBe("large");
  });
  it("an inner screen has the compact bar always visible, so it reserves the bar too", () => {
    expect(mobileTopMode({ kind: "inner" })).toBe("compact");
  });
});

describe("profile on the phone", () => {
  it.each(["/profile/account", "/profile/organization", "/profile/integrations", "/profile/billing", "/profile/security"])("%s is a main screen: large title 'Meu Perfil' that collapses into the 44px bar", (path) => {
    expect(mobileTopConfig(path)).toEqual({ kind: "main", title: "Meu Perfil" });
    expect(mobileTopMode(mobileTopConfig(path))).toBe("large");
  });
});

describe("mobileTopConfig: Carteira de Investimentos (SPEC-telas A7)", () => {
  it("o lote é tela de dentro com '‹' sem rótulo e Cancelar (CF-M1)", () => {
    expect(mobileTopConfig("/investments/check")).toEqual({
      kind: "inner", title: "Conferir valores", back: { label: "", to: "/investments" }, action: { label: "Cancelar", to: "/investments" },
    });
  });

  it.each(["/investments/new/quick", "/investments/new/complete", "/investments/idle/acc1"])("%s usa o molde do cadastro de Dívidas (CR-M1)", (path) => {
    expect(mobileTopConfig(path)).toEqual({ kind: "inner", title: "", back: { label: "", to: "/investments" }, action: { label: "Cancelar", to: "/investments" } });
  });

  it("o detalhe do investimento tem título grande que sobe para a barra e volta para a lista (DI-M1)", () => {
    expect(mobileTopConfig("/investments/pos1")).toEqual({ kind: "inner", title: "", back: { label: "Investimentos", to: "/investments" }, largeTitle: true });
    expect(mobileTopMode(mobileTopConfig("/investments/pos1"))).toBe("compact");
  });

  it("o detalhe da conta (/accounts/$id) é tela de dentro com título grande (DC-M1); conciliar continua 'Conciliar extrato'", () => {
    expect(mobileTopConfig("/accounts/acc1")).toEqual({ kind: "inner", title: "", back: { label: "Minhas Contas", to: "/accounts" }, largeTitle: true });
    expect(mobileTopConfig("/accounts/acc1/reconcile")).toMatchObject({ kind: "inner", title: "Conciliar extrato" });
    expect(mobileTopConfig("/accounts/acc1/reconcile/imp1")).toMatchObject({ kind: "inner", title: "Conciliar extrato" });
    expect(mobileTopConfig("/accounts/acc1/reconcile/imp1/undo")).toMatchObject({ kind: "inner", title: "Desfazer importação" });
  });
});

describe("mobileTopConfig: maiúsculas nas rotas da Carteira (o roteador não diferencia)", () => {
  it("/investments/Check, /New e /IDLE têm o mesmo topo das minúsculas", () => {
    expect(mobileTopConfig("/investments/Check")).toEqual(mobileTopConfig("/investments/check"));
    expect(mobileTopConfig("/investments/NEW/quick")).toEqual(mobileTopConfig("/investments/new/quick"));
    expect(mobileTopConfig("/investments/Idle/a1")).toEqual(mobileTopConfig("/investments/idle/a1"));
    expect(mobileTopConfig("/investments/Check").title).toBe("Conferir valores");
  });
});
