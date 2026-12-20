import { describe, expect, it } from "vitest";
import { FC, FC_MODAL } from "../searchContract.js";
import { parseFinclaRootSearch } from "../finclaRootSearchSchema.js";

describe("finclaRootSearchSchema", () => {
  it("round 4: `suggestion` (deep link da notificação de sugestão) é um id público; o resto é descartado", () => {
    const id = "00000000-0000-4000-8000-000000000009";
    expect(parseFinclaRootSearch({ suggestion: id }).suggestion).toBe(id);
    for (const bad of ["x", "", "7", null]) expect(parseFinclaRootSearch({ suggestion: bad }).suggestion).toBeUndefined();
  });

  it("aceita somente modalidade de fatura suportada no deep link", () => {
    expect(parseFinclaRootSearch({ fc_invoice_modality: "refund" }).fc_invoice_modality).toBe("refund");
    expect(parseFinclaRootSearch({ fc_invoice_modality: "installment" }).fc_invoice_modality).toBe("installment");
    expect(parseFinclaRootSearch({ fc_invoice_modality: "recurring" }).fc_invoice_modality).toBeUndefined();
  });
  it("aceita o identificador público do cartão no Hub e descarta IDs inválidos", () => {
    const publicId = "00000000-0000-4000-8000-000000000001";
    expect(parseFinclaRootSearch({ card: ` ${publicId} ` })).toMatchObject({ card: publicId });
    expect(parseFinclaRootSearch({ view: "new", card: ` ${publicId} ` }).view).toBeUndefined();
    expect(parseFinclaRootSearch({ card: "2abc" }).card).toBeUndefined();
    expect(parseFinclaRootSearch({ card: "2" }).card).toBeUndefined();
  });
  it("aceita new=card (abre o diálogo de novo cartão) e descarta qualquer outro valor", () => {
    expect(parseFinclaRootSearch({ new: "card" }).new).toBe("card");
    expect(parseFinclaRootSearch({ new: " card " }).new).toBe("card");
    for (const bad of ["account", "CARD", "1", "", true, ["card"], "Budget"]) expect(parseFinclaRootSearch({ new: bad }).new).toBeUndefined();
    // `budget` abre o novo orçamento em /planning/budgets (com fc_category = a categoria).
    expect(parseFinclaRootSearch({ new: "budget", fc_category: "t1" })).toMatchObject({ new: "budget", fc_category: "t1" });
  });
  it("keeps the optional debt id (Completar termos: /debts/new/complete?debt=)", () => {
    expect(parseFinclaRootSearch({ debt: " 7c1f0c52-0a5e-4a53-9b53-1f1d8f1a0001 " }).debt).toBe("7c1f0c52-0a5e-4a53-9b53-1f1d8f1a0001");
    expect(parseFinclaRootSearch({}).debt).toBeUndefined();
    for (const bad of [123, ["a"], { x: 1 }, ""]) expect(parseFinclaRootSearch({ debt: bad }).debt).toBeUndefined();
  });
  it("action aceita só record-balance (Dívidas) e os dois fluxos de e-mail; qualquer outro valor some", () => {
    expect(parseFinclaRootSearch({ action: "record-balance" }).action).toBe("record-balance");
    expect(parseFinclaRootSearch({ action: " record-balance " }).action).toBe("record-balance");
    for (const bad of ["record_balance", "Record-Balance", "settle", "", 1]) expect(parseFinclaRootSearch({ action: bad }).action).toBeUndefined();
  });
  it("remove chaves fora da allowlist", () => {
    const out = parseFinclaRootSearch({
      invite_token: "abc",
      utm_source: "evil",
      foo: "bar",
    });
    expect(out).toEqual({ invite_token: "abc" });
    expect(out.utm_source).toBeUndefined();
  });

  it("preserva fluxo convite (aliases de token)", () => {
    expect(
      parseFinclaRootSearch({
        invitation_token: "  tok  ",
      }),
    ).toEqual({ invitation_token: "tok" });
    expect(
      parseFinclaRootSearch({
        action: "accept_invite",
        token: "x",
      }),
    ).toEqual({ action: "accept_invite", token: "x" });
  });

  it("preserva reset_token e fluxo reset via action", () => {
    expect(parseFinclaRootSearch({ reset_token: "  r  " })).toEqual({
      reset_token: "r",
    });
    expect(
      parseFinclaRootSearch({
        action: "reset_password",
        token: "t",
      }),
    ).toEqual({ action: "reset_password", token: "t" });
  });

  it("normaliza strings vazias para ausência de campo", () => {
    expect(
      parseFinclaRootSearch({
        invite_token: "   ",
        reset_token: "",
      }),
    ).toEqual({});
  });

  it("aceita fc_modal válido e rejeita valor inválido", () => {
    expect(
      parseFinclaRootSearch({ [FC.MODAL]: FC_MODAL.NEW_RECURRING }),
    ).toEqual({ [FC.MODAL]: FC_MODAL.NEW_RECURRING });
    expect(
      parseFinclaRootSearch({ [FC.MODAL]: FC_MODAL.EDIT_TRANSACTION }),
    ).toEqual({ [FC.MODAL]: FC_MODAL.EDIT_TRANSACTION });
    expect(
      parseFinclaRootSearch({ [FC.MODAL]: FC_MODAL.NEW_REFUND }),
    ).toEqual({ [FC.MODAL]: FC_MODAL.NEW_REFUND });
    expect(parseFinclaRootSearch({ [FC.MODAL]: "hack" })).toEqual({});
  });

  it("fc_tx com UUID inválido vira ausência do campo", () => {
    expect(
      parseFinclaRootSearch({
        [FC.TX]: "not-a-uuid",
        invite_token: "ok",
      }),
    ).toEqual({ invite_token: "ok" });
  });

  it("preserva fc_category e fc_sim_item permitidos", () => {
    expect(
      parseFinclaRootSearch({
        [FC.CATEGORY]: "  Moradia  ",
        [FC.SIM_OPEN]: "1",
        [FC.SIM_ITEM]: "recurring_expense",
      }),
    ).toEqual({
      [FC.CATEGORY]: "Moradia",
      [FC.SIM_OPEN]: "1",
      [FC.SIM_ITEM]: "recurring_expense",
    });
  });

  it("aceita fc_add e fc_sim_open como número 1 (query coerced)", () => {
    expect(parseFinclaRootSearch({ [FC.ADD]: 1 })).toEqual({ [FC.ADD]: "1" });
    expect(parseFinclaRootSearch({ [FC.SIM_OPEN]: 1 })).toEqual({
      [FC.SIM_OPEN]: "1",
    });
  });

  describe("deep link de Lançamentos (fc_from/fc_to/fc_type/fc_status)", () => {
    it("aceita valores válidos", () => {
      expect(
        parseFinclaRootSearch({ fc_from: "2026-10-01", fc_to: "2026-10-31", fc_type: "expense", fc_status: "paid" }),
      ).toEqual({ fc_from: "2026-10-01", fc_to: "2026-10-31", fc_type: "expense", fc_status: "paid" });
      expect(parseFinclaRootSearch({ fc_type: "income", fc_status: "to_pay" })).toEqual({ fc_type: "income", fc_status: "to_pay" });
    });

    it.each(["2026-02-31", "2026-13-01", "2026-10-1", "26-10-01", "2026-10-01T00:00", "abc", "", "9999-99-99"])(
      "descarta data inválida %j",
      (bad) => {
        expect(parseFinclaRootSearch({ fc_from: bad, fc_to: bad }).fc_from).toBeUndefined();
        expect(parseFinclaRootSearch({ fc_from: bad, fc_to: bad }).fc_to).toBeUndefined();
      },
    );

    it("aceita 29/02 só em ano bissexto", () => {
      expect(parseFinclaRootSearch({ fc_from: "2028-02-29" }).fc_from).toBe("2028-02-29");
      expect(parseFinclaRootSearch({ fc_from: "2026-02-29" }).fc_from).toBeUndefined();
    });

    it.each(["transfer", "refund", "EXPENSE", "despesa", "expense,income", "", "1"])("descarta fc_type %j", (bad) => {
      expect(parseFinclaRootSearch({ fc_type: bad }).fc_type).toBeUndefined();
    });

    it.each(["settled", "pagas", "PAID", "unpaid", "paid,to_pay", ""])("descarta fc_status %j", (bad) => {
      expect(parseFinclaRootSearch({ fc_status: bad }).fc_status).toBeUndefined();
    });

    it("não derruba o parse: inválidos somem e o resto (inclusive fc_category) segue", () => {
      expect(parseFinclaRootSearch({ fc_from: "x", fc_type: "zzz", fc_status: {}, fc_category: "Alimentação" })).toEqual({
        fc_category: "Alimentação",
      });
    });
  });
});

describe("finclaRootSearchSchema: atalhos do Extrato do cartão (FE-F07)", () => {
  const publicId = "00000000-0000-4000-8000-000000000001";
  it("?card= da tela inicial vale sozinho, sem view=new", () => {
    expect(parseFinclaRootSearch({ card: publicId }).card).toBe(publicId);
    expect(parseFinclaRootSearch({ card: "7" }).card).toBeUndefined();
  });
  it("categoria, busca e fatura continuam; semana e linha em destaque entram", () => {
    const out = parseFinclaRootSearch({
      fc_inv: "2026-11", fc_lcat: publicId, fc_q: "  Drogasil ", fc_wk: "2026-11-09..2026-11-15", fc_row: "123",
    });
    expect(out).toMatchObject({ fc_inv: "2026-11", fc_lcat: publicId, fc_q: "Drogasil", fc_wk: "2026-11-09..2026-11-15", fc_row: "123" });
  });
  it("semana só vale com duas datas reais e em ordem", () => {
    for (const bad of ["2026-11-15..2026-11-09", "2026-02-31..2026-03-02", "2026-11-09", "2026-11-09..", "..2026-11-09", "abc"]) {
      expect(parseFinclaRootSearch({ fc_wk: bad }).fc_wk, bad).toBeUndefined();
    }
  });
  it("linha em destaque só aceita id de transação (inteiro ou uuid)", () => {
    expect(parseFinclaRootSearch({ fc_row: publicId }).fc_row).toBe(publicId);
    for (const bad of ["abc", "1; drop", "-3", ""]) expect(parseFinclaRootSearch({ fc_row: bad }).fc_row, bad).toBeUndefined();
  });
});

describe("panel (janela aberta nas telas de Cartões)", () => {
  it.each(["showcase", "limit", "edit-limit", "settings", "all-invoices", "export-invoice", "alerts", "payable"])("aceita %s", (value) => {
    expect(parseFinclaRootSearch({ panel: value }).panel).toBe(value);
  });
  it("valor desconhecido, caixa diferente ou vazio vira undefined sem derrubar o resto", () => {
    expect(parseFinclaRootSearch({ panel: "banana", card: undefined }).panel).toBeUndefined();
    expect(parseFinclaRootSearch({ panel: "Limit" }).panel).toBeUndefined();
    expect(parseFinclaRootSearch({ panel: "" }).panel).toBeUndefined();
  });
});

describe("F37 · chaves da Carteira (account, amount, from, edit)", () => {
  const uuid = "7c1f0c52-0a5e-4a53-9b53-1f1d8f1a0001";

  it("sobrevivem ao parse, com espaço aparado", () => {
    expect(parseFinclaRootSearch({ account: ` ${uuid} `, amount: " 1500.50 ", from: "account", edit: uuid })).toMatchObject({ account: uuid, amount: 1500.5, from: "account", edit: uuid });
  });

  it("valor inválido some, sem derrubar o resto da URL", () => {
    for (const bad of ["abc", "", 123, ["a"], { x: 1 }, "2abc"]) {
      expect(parseFinclaRootSearch({ account: bad }).account).toBeUndefined();
      expect(parseFinclaRootSearch({ edit: bad }).edit).toBeUndefined();
    }
    for (const bad of ["-5", "0", "0.00", "abc", "1,5", "1e3", "", null, ["1"], { x: 1 }]) expect(parseFinclaRootSearch({ amount: bad }).amount).toBeUndefined();
    expect(parseFinclaRootSearch({ from: " investments " }).from).toBe("investments");
    for (const bad of ["Account", "list", "", true, ["account"], ["investments"], 1]) expect(parseFinclaRootSearch({ from: bad }).from).toBeUndefined();
    expect(parseFinclaRootSearch({ amount: "-5", account: uuid })).toMatchObject({ account: uuid });
  });

  it("o `validateSearch` do roteador de verdade mantém as chaves (não só o schema solto)", { timeout: 60000 }, async () => {
    const { finclaRouter } = await import("../finclaRouter.jsx");
    const found = finclaRouter.routesById.__root__.options.validateSearch;
    const validate = typeof found === "function" ? found : (input) => found.parse(input);
    expect(validate({ account: uuid, amount: "10.5", from: "account", edit: uuid })).toMatchObject({ account: uuid, amount: 10.5, from: "account", edit: uuid });
    expect(validate({ from: "investments" })).toMatchObject({ from: "investments" });
    expect(validate({ amount: "-1", from: "x", account: "no" })).toMatchObject({ amount: undefined, from: undefined, account: undefined });
  });
});

describe("D1 · ?amount= sai como número (a URL não ganha aspas)", () => {
  it("o schema devolve número, sem perder “9999999999.99”", () => {
    expect(parseFinclaRootSearch({ amount: "1234.56" }).amount).toBe(1234.56);
    expect(parseFinclaRootSearch({ amount: 1234.56 }).amount).toBe(1234.56);
    expect(parseFinclaRootSearch({ amount: "9999999999.99" }).amount).toBe(9999999999.99);
    expect(String(parseFinclaRootSearch({ amount: "9999999999.99" }).amount)).toBe("9999999999.99");
  });

  it("no roteador de verdade, navegar com amount 1234.56 dá exatamente ?amount=1234.56 (e digitar na mão também)", { timeout: 60000 }, async () => {
    const { finclaRouter } = await import("../finclaRouter.jsx");
    const found = finclaRouter.routesById.__root__.options.validateSearch;
    const validate = typeof found === "function" ? found : (input) => found.parse(input);
    const { stringifySearch, parseSearch } = finclaRouter.options;
    expect(stringifySearch(validate({ amount: 1234.56 }))).toBe("?amount=1234.56");
    expect(stringifySearch(validate(parseSearch("?amount=1234.56")))).toBe("?amount=1234.56");
  });
});
