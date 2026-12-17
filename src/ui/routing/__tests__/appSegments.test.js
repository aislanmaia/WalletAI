import { describe, expect, it } from "vitest";
import {
  AUTH_ROUTE_SEGMENTS,
  finclaMainOutletRemountKey,
  firstPathSegment,
  accountRouteParams,
  investmentRouteParams,
  isAuthRouteSegment,
} from "../appSegments.js";

describe("appSegments", () => {
  it("lista segmentos autenticados em inglês", () => {
    expect(AUTH_ROUTE_SEGMENTS).toContain("dashboard");
    expect(AUTH_ROUTE_SEGMENTS).toContain("rhythm");
    expect(AUTH_ROUTE_SEGMENTS).toContain("transactions");
    expect(AUTH_ROUTE_SEGMENTS).toContain("accounts");
  });

  it("firstPathSegment extrai o primeiro segmento", () => {
    expect(firstPathSegment("/dashboard")).toBe("dashboard");
    expect(firstPathSegment("/transactions/foo")).toBe("transactions");
    expect(firstPathSegment("/")).toBe("");
    expect(firstPathSegment("")).toBe("");
  });

  it("isAuthRouteSegment reconhece apenas rotas conhecidas", () => {
    expect(isAuthRouteSegment("dashboard")).toBe(true);
    expect(isAuthRouteSegment("rhythm")).toBe(true);
    expect(isAuthRouteSegment("typo")).toBe(false);
  });

  it("finclaMainOutletRemountKey mantém a mesma chave na lista e no detalhe de transação", () => {
    expect(finclaMainOutletRemountKey("/transactions")).toBe("/transactions");
    expect(finclaMainOutletRemountKey("/transactions/abc-uuid")).toBe(
      "/transactions",
    );
    expect(finclaMainOutletRemountKey("/transactions/123")).toBe(
      "/transactions",
    );
  });

  it("finclaMainOutletRemountKey usa pathname normalizado fora de transações", () => {
    expect(finclaMainOutletRemountKey("/dashboard")).toBe("/dashboard");
    expect(finclaMainOutletRemountKey("/rhythm")).toBe("/rhythm");
  });

  it("finclaMainOutletRemountKey não remonta ao trocar de fatura no mesmo cartão", () => {
    expect(finclaMainOutletRemountKey("/cards/7/invoices/2026/9")).toBe(
      finclaMainOutletRemountKey("/cards/7/invoices/2026/10"),
    );
    expect(finclaMainOutletRemountKey("/cards/7/invoices/2026/9")).not.toBe(
      finclaMainOutletRemountKey("/cards/8/invoices/2026/9"),
    );
    expect(finclaMainOutletRemountKey("/cards")).toBe("/cards");
  });

  it("a moldura do cartão fica montada ao trocar de aba: as 3 abas do mesmo cartão têm a mesma chave", () => {
    const k = finclaMainOutletRemountKey;
    const a = "00000000-0000-4000-8000-000000000007";
    const b = "00000000-0000-4000-8000-000000000008";
    expect(k(`/cards/${a}/invoices/2026/9`)).toBe(k(`/cards/${a}/transactions`));
    expect(k(`/cards/${a}/transactions`)).toBe(k(`/cards/${a}/commitments`));
    expect(k(`/cards/${a}/commitments/`)).toBe(k(`/cards/${a}/invoices/2026/10`));
    expect(k(`/cards/${a}/commitments`)).not.toBe(k(`/cards/${b}/commitments`));
    expect(k(`/cards/${a}/transactions`)).not.toBe(k(`/cards/${b}/invoices/2026/9`));
  });

  it("a conferência da fatura não entra na chave das abas", () => {
    const a = "00000000-0000-4000-8000-000000000007";
    expect(finclaMainOutletRemountKey(`/cards/${a}/reconcile`)).not.toBe(finclaMainOutletRemountKey(`/cards/${a}/transactions`));
  });

  it("finclaMainOutletRemountKey mantém a lista de dívidas montada ao abrir cadastro rápido ou completo", () => {
    expect(finclaMainOutletRemountKey("/debts")).toBe("/debts");
    expect(finclaMainOutletRemountKey("/debts/new/quick")).toBe("/debts");
    expect(finclaMainOutletRemountKey("/debts/new/complete")).toBe("/debts");
    expect(finclaMainOutletRemountKey("/debts/abc")).toBe("/debts/abc");
  });
});

describe("appSegments: Carteira de Investimentos (SPEC-telas A7)", () => {
  it("investments é segmento autenticado (o menu e o título do celular dependem disso)", () => {
    expect(AUTH_ROUTE_SEGMENTS).toContain("investments");
    expect(isAuthRouteSegment("investments")).toBe(true);
  });

  it("a lista e o cadastro compartilham a chave de remontagem (lista fica montada atrás no computador)", () => {
    const k = finclaMainOutletRemountKey;
    expect(k("/investments")).toBe("/investments");
    expect(k("/investments/new/quick")).toBe("/investments");
    expect(k("/investments/new/complete")).toBe("/investments");
    expect(k("/investments/new/quick/")).toBe("/investments");
  });

  it("lote, detalhe e 'O que tem aqui?' remontam (chave própria)", () => {
    const k = finclaMainOutletRemountKey;
    expect(k("/investments/check")).not.toBe(k("/investments"));
    expect(k("/investments/pos1")).not.toBe(k("/investments"));
    expect(k("/investments/idle/acc1")).not.toBe(k("/investments"));
    expect(k("/investments/new/other")).not.toBe(k("/investments"));
  });

  it("investmentRouteParams: id, modo, conta e lote; new, check e idle nunca são id", () => {
    const none = { positionId: null, mode: null, accountId: null, check: false };
    expect(investmentRouteParams("/investments")).toEqual(none);
    expect(investmentRouteParams("/investments/pos%201")).toEqual({ ...none, positionId: "pos 1" });
    expect(investmentRouteParams("/investments/new/quick")).toEqual({ ...none, mode: "quick" });
    expect(investmentRouteParams("/investments/new/COMPLETE")).toEqual({ ...none, mode: "complete" });
    expect(investmentRouteParams("/investments/check")).toEqual({ ...none, check: true });
    expect(investmentRouteParams("/investments/idle/acc1")).toEqual({ ...none, accountId: "acc1" });
    for (const bad of ["/investments/new", "/investments/new/other", "/investments/new/quick/x", "/investments/check/x", "/investments/idle", "/investments/idle/a/b", "/investments/p/extra", "/accounts/a", "/"]) {
      expect(investmentRouteParams(bad)).toEqual(none);
    }
  });

  it("accountRouteParams: só /accounts/{id}; conciliar e a lista não são o detalhe", () => {
    expect(accountRouteParams("/accounts/acc1")).toEqual({ accountId: "acc1" });
    expect(accountRouteParams("/accounts")).toEqual({ accountId: null });
    expect(accountRouteParams("/accounts/acc1/reconcile")).toEqual({ accountId: null });
    expect(accountRouteParams("/investments/acc1")).toEqual({ accountId: null });
  });

  it("um % literal no id não lança URIError (o pathname já chega decodificado): cai no segmento cru", () => {
    expect(accountRouteParams("/accounts/100%")).toEqual({ accountId: "100%" });
    expect(investmentRouteParams("/investments/abc%")).toMatchObject({ positionId: "abc%" });
    expect(investmentRouteParams("/investments/idle/abc%")).toMatchObject({ accountId: "abc%" });
  });
});
