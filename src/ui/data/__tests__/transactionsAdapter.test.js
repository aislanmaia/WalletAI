import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../api/transactions", () => ({
  listTransactions: vi.fn(),
}));

import { listTransactions } from "../../../api/transactions";
import {
  buildEditBaselineFromUi,
  editDateIso,
  installmentEditDateFields,
  buildCreateTransactionPayload,
  buildUpdateTransactionPayload,
  buildTransactionsSummaryQuery,
  buildTransactionsQuery,
  expandExpenseTxToAttributedParts,
  fetchRefundCandidates,
  mapApiTransactionToUi,
} from "../transactionsAdapter.js";

afterEach(() => {
  vi.clearAllMocks();
});

describe("transactionsAdapter", () => {
  it("mapeia transacao parcelada da API para o formato usado na UI", () => {
    const mapped = mapApiTransactionToUi({
      id: 21,
      organization_id: "org-1",
      type: "expense",
      description: "MacBook Pro 14pol",
      category: null,
      tags: {
        categoria: [{ id: "tag-cat", name: "Compras" }],
        contexto: [{ id: "tag-ctx", name: "trabalho" }],
      },
      value: 300,
      payment_method: "Crédito",
      // Occurrence-based: an installment IS a transaction; its date is the due date.
      date: "2026-04-10T00:00:00",
      status: "pending",
      recurring: false,
      created_at: "2026-03-18T10:00:00",
      updated_at: "2026-03-18T10:00:00",
      credit_card_id: 10,
      series_id: "series-1",
      installment_info: [
        {
          installment_number: 1,
          total_installments: 12,
          due_date: "2026-04-10",
          amount: 300,
        },
      ],
    });

    expect(mapped).toMatchObject({
      id: 21,
      desc: "MacBook Pro 14pol",
      cat: "Compras",
      categoryTagId: "tag-cat",
      date: "10/04/2026",
      val: -300,
      valAbsForEdit: 3600,
      method: "Crédito",
      status: "pendente",
      rec: false,
      tags: ["trabalho"],
      parcela: {
        atual: 1,
        total: 12,
        valParcela: 300,
        cartao: "",
        vencimento: "10/04/2026",
        valorTotal: 3600,
      },
    });
    // "Já pago" por parcela não é derivável de uma linha só: o campo antigo
    // assumia "as N primeiras parcelas estão pagas". Não pode voltar.
    expect(mapped.parcela).not.toHaveProperty("valorPago");
    expect(mapped.parcela).not.toHaveProperty("valorResidual");
  });

  describe("data da compra na edição de parcela", () => {
    const parcel = (extra = {}) => ({
      id: 22,
      organization_id: "org-1",
      type: "expense",
      description: "Sofá",
      tags: { categoria: [{ id: "tag-cat", name: "Compras" }] },
      value: 30,
      payment_method: "credit_card",
      date: "2026-11-10T00:00:00",
      status: "confirmed",
      recurring: false,
      created_at: "2026-10-10T10:00:00",
      updated_at: "2026-10-10T10:00:00",
      credit_card_id: 10,
      series_id: "series-1",
      installment_info: [
        { installment_number: 2, total_installments: 3, due_date: "2026-11-10", amount: 30, ...extra },
      ],
    });

    it("o formulário mostra a data da compra, não o vencimento da parcela", () => {
      // um só construtor dos campos de data do modal
      expect(installmentEditDateFields(mapApiTransactionToUi(parcel({ purchase_date: "2026-10-10" })))).toEqual({ dateIso: "2026-10-10T12:00:00", purchaseDateEdit: true, dueDateLabel: "10/11/2026" });
      const mapped = mapApiTransactionToUi(parcel({ purchase_date: "2026-10-10" }));
      expect(editDateIso(mapped)).toBe("2026-10-10T12:00:00");
      expect(mapped.parcela.vencimento).toBe("10/11/2026");
      expect(buildEditBaselineFromUi(mapped).dateIso).toBe("2026-10-10T12:00:00");
    });

    it("sem purchase_date (backend antigo) mantém a data da linha", () => {
      const mapped = mapApiTransactionToUi(parcel());
      expect(mapped.purchaseDateIso).toBeNull();
      expect(editDateIso(mapped)).toBe(mapped.dateIsoForEdit);
    });
  });

  it("traduz categoria e tag detalhe cruas do seed vindas de GET /transactions (regressão #77)", () => {
    // Payload real: `categoria` e `detalhe` chegam com os nomes do seed em inglês
    // (fincla-api/seed_default_tags.py), não já traduzidos.
    const mapped = mapApiTransactionToUi({
      id: 99,
      organization_id: "org-1",
      type: "expense",
      description: "Compras da semana",
      category: null,
      tags: {
        categoria: [{ id: "cat-food", name: "Food & Groceries", icon_key: "shopping-cart" }],
        detalhe: [
          {
            id: "det-grocery",
            name: "grocery",
            parent_category_tag_id: "cat-food",
            is_active: true,
            is_default: true,
          },
          {
            id: "det-mercado-custom",
            name: "mercado",
            parent_category_tag_id: "cat-food",
            is_active: true,
            is_default: false,
          },
        ],
      },
      value: 120,
      payment_method: "pix",
      date: "2026-04-10T00:00:00",
      status: "paid",
      recurring: false,
      created_at: "2026-04-10T10:00:00",
      updated_at: "2026-04-10T10:00:00",
    });

    expect(mapped.cat).toBe("Alimentação");
    // Duas tags diferentes (seed "grocery" traduzida + tag do usuário já
    // chamada "mercado") sobrevivem ambas ao dedupe por ID (não pelo rótulo
    // já traduzido) — mas o texto exibido precisa se desambiguar, senão os
    // dois chips "#mercado" idênticos se leem como bug de duplicação
    // (regressão #100, achado 3). A tag seed leva o nome cru entre
    // parênteses; a tag do usuário (cujo nome cru já É o rótulo) fica limpa.
    // `detailTagMetaById`/`detailTagDisplayById` (pré-preenchimento do modal
    // de edição) usam a MESMA desambiguação de `tags` (achado 5, rodada 3):
    // sem isso, a linha da transação mostrava "mercado (grocery)" enquanto
    // reabrir pra editar voltava a mostrar dois chips "mercado" idênticos.
    expect(mapped.tags).toEqual(["mercado (grocery)", "mercado"]);
    expect(mapped.detailTagMetaById["det-grocery"].name).toBe("mercado (grocery)");
    expect(mapped.detailTagMetaById["det-mercado-custom"].name).toBe("mercado");
    expect(mapped.detailTagDisplayById["det-grocery"]).toBe("mercado (grocery)");
    expect(mapped.detailTagDisplayById["det-mercado-custom"]).toBe("mercado");
  });

  it("prefere o rótulo localizado da API para categorias personalizadas", () => {
    const mapped = mapApiTransactionToUi({
      id: 100,
      organization_id: "org-1",
      type: "expense",
      description: "Almoço",
      category: "Food & Groceries",
      tags: {
        categoria: [
          {
            id: "cat-food",
            name: "Food & Groceries",
            label: "Mercado e Refeições",
            icon_key: "lucide-utensils",
            is_default: true,
          },
        ],
      },
      value: 50,
      payment_method: "pix",
      date: "2026-09-23T00:00:00",
      status: "paid",
      recurring: false,
      created_at: "2026-09-23T00:00:00",
      updated_at: "2026-09-23T00:00:00",
    });

    expect(mapped.cat).toBe("Mercado e Refeições");
  });

  it("crédito à vista 1/1x: coluna de data usa a data da compra (não o vencimento da fatura)", () => {
    const mapped = mapApiTransactionToUi({
      id: 493,
      organization_id: "org-1",
      type: "expense",
      description: "assinatura chatgpt",
      category: "Subscriptions & Software",
      tags: {},
      value: "95.99",
      payment_method: "credit_card",
      date: "2026-03-16T00:00:00",
      recurring: false,
      created_at: "2026-03-03T02:53:43.647040",
      updated_at: "2026-03-03T02:53:43.647040",
      credit_card_charge: {
        charge: {
          id: 330,
          organization_id: "org-1",
          card_id: 3,
          transaction_id: 493,
          total_amount: "95.99",
          installments_count: 1,
          modality: "cash",
          purchase_date: "2026-03-16",
        },
        card: {
          id: 3,
          organization_id: "org-1",
          last4: "2919",
          brand: "Visa",
          due_day: 10,
          description: "Visa - Azul",
        },
      },
      installment_info: [
        {
          installment_number: 1,
          total_installments: 1,
          due_date: "2026-04-10",
          amount: "95.99",
        },
      ],
    });

    expect(mapped.date).toBe("16/03/2026");
  });

  it("expandExpenseTxToAttributedParts: occurrence-based, cada parcela na sua própria data", () => {
    // Modelo occurrence: cada parcela é uma transação própria, atribuída à sua data.
    const installmentTx = {
      type: "expense",
      value: 300,
      date: "2026-04-10T00:00:00",
      credit_card_id: 5,
      series_id: "series-1",
      installment_info: [
        { installment_number: 1, total_installments: 12, due_date: "2026-04-10", amount: 300 },
      ],
    };
    expect(expandExpenseTxToAttributedParts(installmentTx)).toEqual([
      { date: "2026-04-10", amount: 300 },
    ]);

    const cashTx = {
      type: "expense",
      value: 95.99,
      date: "2026-03-16T00:00:00",
      credit_card_id: 5,
      series_id: "series-2",
      installment_info: [
        { installment_number: 1, total_installments: 1, due_date: "2026-03-16", amount: 95.99 },
      ],
    };
    expect(expandExpenseTxToAttributedParts(cashTx)).toEqual([
      { date: "2026-03-16", amount: 95.99 },
    ]);
  });

  it("período custom envia só date_start quando apenas De está definido", () => {
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        period: "custom",
        customFrom: "2026-03-01",
        customTo: "",
        limit: 10,
      }),
    ).toEqual(
      expect.objectContaining({
        date_start: "2026-03-01",
      }),
    );
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        period: "custom",
        customFrom: "2026-03-01",
        customTo: "",
        limit: 10,
      }),
    ).not.toHaveProperty("date_end");
  });

  it("converte filtros da UI para query da API", () => {
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        search: "uber",
        filterType: "despesa",
        filterCat: "Alimentação",
        filterMethod: ["credit_card"],
        period: "custom",
        customFrom: "2026-03-01",
        customTo: "2026-03-31",
        sortBy: "val-desc",
        valueMin: 50,
        valueMax: 200,
        limit: 20,
      }),
    ).toEqual({
      organization_id: "org-1",
      description: "uber",
      type: "expense",
      category: ["Alimentação"],
      payment_method: ["credit_card"],
      date_start: "2026-03-01",
      date_end: "2026-03-31",
      value_min: 50,
      value_max: 200,
      page: 1,
      limit: 20,
      sort_by: "value",
      sort_order: "desc",
    });
  });

  it("envia várias formas de pagamento como array (param repetido no backend)", () => {
    const query = buildTransactionsQuery({
      organizationId: "org-1",
      filterMethod: ["pix", "credit_card"],
      limit: 10,
    });
    expect(query.payment_method).toEqual(["pix", "credit_card"]);
  });

  it("não inclui payment_method quando a seleção está vazia ou é 'todos'", () => {
    expect(
      buildTransactionsQuery({ organizationId: "org-1", filterMethod: [], limit: 10 }),
    ).not.toHaveProperty("payment_method");
    expect(
      buildTransactionsQuery({ organizationId: "org-1", filterMethod: "todos", limit: 10 }),
    ).not.toHaveProperty("payment_method");
  });

  it("usa tag_id quando o filtro de categoria é UUID", () => {
    const tagId = "123e4567-e89b-12d3-a456-426614174000";
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        filterCat: tagId,
        limit: 10,
      }),
    ).toEqual(
      expect.objectContaining({
        organization_id: "org-1",
        tag_id: [tagId],
      }),
    );
    expect(
      buildTransactionsSummaryQuery({
        organizationId: "org-1",
        filterCat: tagId,
      }),
    ).toEqual({
      organization_id: "org-1",
      tag_id: [tagId],
    });
  });

  it("manda a seleção INTEIRA de categorias, não só a primeira", () => {
    // O backend passou a aceitar `category` repetido casando com qualquer um
    // dos valores. Antes só `cats[0]` chegava à query e as outras marcações
    // ficavam acesas na tela filtrando nada.
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        filterCat: ["Alimentação", "Transporte"],
        limit: 10,
      }),
    ).toEqual(
      expect.objectContaining({ category: ["Alimentação", "Transporte"] }),
    );
  });

  it("separa nomes de categoria e UUIDs de tag em params distintos", () => {
    // Os dois params combinam por AND no backend, então categoria e tag podem
    // estar ativas ao mesmo tempo — o que aposentou a exclusão mútua na UI.
    const tagId = "123e4567-e89b-12d3-a456-426614174000";
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        filterCat: ["Alimentação", tagId],
        limit: 10,
      }),
    ).toEqual(
      expect.objectContaining({ category: ["Alimentação"], tag_id: [tagId] }),
    );
  });

  it("trata 'todas' e vazios como ausência de filtro", () => {
    expect(buildTransactionsSummaryQuery({ organizationId: "org-1", filterCat: [] })).toEqual({
      organization_id: "org-1",
    });
    expect(
      buildTransactionsSummaryQuery({ organizationId: "org-1", filterCat: ["todas"] }),
    ).toEqual({ organization_id: "org-1" });
  });

  it("recurring vai para a query da lista e do summary", () => {
    expect(
      buildTransactionsQuery({ organizationId: "org-1", recurring: true, limit: 10 }),
    ).toEqual(expect.objectContaining({ recurring: true }));
    expect(
      buildTransactionsSummaryQuery({ organizationId: "org-1", recurring: false }),
    ).toEqual({ organization_id: "org-1", recurring: false });
  });

  it("período Este mês: do dia 1 ao último dia do mês civil (não só até hoje)", () => {
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        period: "mes",
        limit: 10,
        today: "2026-04-05",
      }),
    ).toEqual(
      expect.objectContaining({
        date_start: "2026-04-01",
        date_end: "2026-04-30",
      }),
    );
  });

  it("os períodos relativos contam do hoje da ORGANIZAÇÃO (30/04), não do aparelho (já em 01/05)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 1, 12, 0, 0));
    const range = (period) => {
      const q = buildTransactionsQuery({ organizationId: "org-1", period, limit: 10, today: "2026-04-30" });
      return [q.date_start, q.date_end];
    };
    expect(range("hoje")).toEqual(["2026-04-30", "2026-04-30"]);
    expect(range("mes")).toEqual(["2026-04-01", "2026-04-30"]);
    expect(range("semana")).toEqual(["2026-04-23", "2026-04-30"]);
    vi.useRealTimers();
  });

  it("sem o dia da organização um período relativo não tem recorte, e 'tudo' e as datas escolhidas seguem como estão", () => {
    const q = buildTransactionsQuery({ organizationId: "org-1", period: "mes", limit: 10 });
    expect(q.date_start).toBeUndefined();
    expect(q.date_end).toBeUndefined();
    expect(buildTransactionsQuery({ organizationId: "org-1", period: "custom", customFrom: "2026-01-01", customTo: "2026-01-31", limit: 10 })).toEqual(
      expect.objectContaining({ date_start: "2026-01-01", date_end: "2026-01-31" }),
    );
  });

  it("período Este mês em fevereiro bissexto termina em 29", () => {
    expect(
      buildTransactionsQuery({
        organizationId: "org-1",
        period: "mes",
        limit: 10,
        today: "2024-02-15",
      }),
    ).toEqual(
      expect.objectContaining({
        date_start: "2024-02-01",
        date_end: "2024-02-29",
      }),
    );
  });

  it("gera query de summary sem paginação nem ordenação", () => {
    expect(
      buildTransactionsSummaryQuery({
        organizationId: "org-1",
        search: "freela",
        filterType: "receita",
        filterCat: "Receita",
        filterMethod: ["pix"],
        period: "custom",
        customFrom: "2026-03-01",
        customTo: "2026-03-31",
      }),
    ).toEqual({
      organization_id: "org-1",
      description: "freela",
      type: "income",
      category: ["Receita"],
      payment_method: ["pix"],
      date_start: "2026-03-01",
      date_end: "2026-03-31",
    });
  });

  it("POST create: nunca inclui card_last4; parcelado envia installments_count", () => {
    const cash = buildCreateTransactionPayload({
      organizationId: "org-1",
      tipo: "despesa",
      description: "Loja",
      value: 100,
      paymentMethodKey: "credito",
      categoryTagId: "cat-uuid",
      dateIso: "2026-04-01T12:00:00",
      cardId: 3,
      modality: "cash",
    });
    expect(cash).not.toHaveProperty("card_last4");
    expect(cash).toMatchObject({
      card_id: 3,
      modality: "cash",
      payment_method: "credit_card",
    });
    expect(cash).not.toHaveProperty("installments_count");

    const inst = buildCreateTransactionPayload({
      organizationId: "org-1",
      tipo: "despesa",
      description: "Parcelado",
      value: 600,
      paymentMethodKey: "credito",
      categoryTagId: "cat-uuid",
      dateIso: "2026-04-01T12:00:00",
      cardId: 3,
      modality: "installment",
      installmentsCount: 3,
    });
    expect(inst).not.toHaveProperty("card_last4");
    expect(inst).toMatchObject({
      modality: "installment",
      installments_count: 3,
    });
  });

  it("mapApiTransactionToUi: refund vira val positivo, ícone ↺ e preserva refund_of_transaction_id", () => {
    const mapped = mapApiTransactionToUi({
      id: 999,
      organization_id: "org-1",
      type: "refund",
      description: "Estorno Mercado Livre",
      tags: { categoria: [{ id: "tag-cat", name: "Compras" }] },
      value: 1299.9,
      payment_method: "credit_card",
      date: "2026-05-22T10:00:00",
      status: "confirmed",
      recurring: false,
      created_at: "2026-05-22T10:00:00",
      updated_at: "2026-05-22T10:00:00",
      refund_of_transaction_id: 42,
    });

    expect(mapped.type).toBe("refund");
    expect(mapped.val).toBe(1299.9); // dinheiro voltando = positivo
    expect(mapped.icon).toBe("↺");
    expect(mapped.refundOfTransactionId).toBe(42);
  });

  it("mapApiTransactionToUi: expõe refunds_summary quando há estornos linkados", () => {
    const mapped = mapApiTransactionToUi({
      id: 10,
      organization_id: "org-1",
      type: "expense",
      description: "Compra ML",
      tags: { categoria: [{ id: "tag-cat", name: "Compras" }] },
      value: 129.9,
      payment_method: "credit_card",
      date: "2026-05-09T10:00:00",
      status: "confirmed",
      recurring: false,
      created_at: "2026-05-09T10:00:00",
      updated_at: "2026-05-09T10:00:00",
      refunds_summary: { count: 1, total_value: 1299.9 },
    });

    expect(mapped.refundsSummary).toEqual({ count: 1, totalValue: 1299.9 });
  });

  it("mapApiTransactionToUi: refundsSummary é null quando não vem do backend", () => {
    const mapped = mapApiTransactionToUi({
      id: 11,
      organization_id: "org-1",
      type: "expense",
      description: "Sem estornos",
      tags: { categoria: [{ id: "tag-cat", name: "Compras" }] },
      value: 50,
      payment_method: "pix",
      date: "2026-05-09T10:00:00",
      status: "confirmed",
      recurring: false,
      created_at: "2026-05-09T10:00:00",
      updated_at: "2026-05-09T10:00:00",
    });
    expect(mapped.refundsSummary).toBeNull();
  });

  it("buildCreateTransactionPayload: tipo=estorno gera type=refund e propaga FK", () => {
    const payload = buildCreateTransactionPayload({
      organizationId: "org-1",
      tipo: "estorno",
      description: "Estorno ML",
      value: 1299.9,
      paymentMethodKey: "credito",
      categoryTagId: "cat-uuid",
      dateIso: "2026-05-22T12:00:00",
      cardId: 3,
      refundOfTransactionId: 42,
    });
    expect(payload.type).toBe("refund");
    expect(payload.refund_of_transaction_id).toBe(42);
    expect(payload.card_id).toBe(3);
    // refund em cartão: NÃO envia modality/installments_count — backend força
    expect(payload).not.toHaveProperty("modality");
    expect(payload).not.toHaveProperty("installments_count");
  });

  it("buildCreateTransactionPayload: tipo=estorno sem FK omite refund_of_transaction_id", () => {
    const payload = buildCreateTransactionPayload({
      organizationId: "org-1",
      tipo: "estorno",
      description: "Estorno solto",
      value: 50,
      paymentMethodKey: "pix",
      categoryTagId: "cat-uuid",
      dateIso: "2026-05-22T12:00:00",
    });
    expect(payload.type).toBe("refund");
    expect(payload).not.toHaveProperty("refund_of_transaction_id");
  });

  it("buildTransactionsQuery: filterType=estorno mapeia para type=refund", () => {
    const query = buildTransactionsQuery({
      organizationId: "org-1",
      filterType: "estorno",
      period: "tudo",
    });
    expect(query.type).toBe("refund");
  });

  it("PUT update: não inclui card_last4; cartão usa card_id e parcelas como no POST", () => {
    const body = buildUpdateTransactionPayload({
      tipo: "despesa",
      description: "Ajuste",
      value: 200,
      paymentMethodKey: "credito",
      categoryTagId: "cat-uuid",
      dateIso: "2026-04-10T12:00:00",
      cardId: 5,
      modality: "installment",
      installmentsCount: 6,
      recurring: false,
    });
    expect(body).not.toHaveProperty("card_last4");
    expect(body).toMatchObject({
      card_id: 5,
      modality: "installment",
      installments_count: 6,
      payment_method: "credit_card",
    });
  });
});

describe("fetchRefundCandidates", () => {
  it("pede uma janela de date_end no futuro, não 'hoje' — compra parcelada vence em faturas futuras", async () => {
    listTransactions.mockResolvedValue({ data: [] });
    const before = new Date();

    await fetchRefundCandidates({ organizationId: "org-1", query: "teste" });

    const params = listTransactions.mock.calls[0][0];
    const dateEnd = new Date(`${params.date_end}T00:00:00`);
    // Compra parcelada é filtrada pelo backend por due_date, não pela data da
    // compra — uma 3x feita hoje só tem parcela vencendo daqui a 1-3 faturas.
    // Um date_end raso demais (ex.: hoje) escondia a compra da busca até a
    // última parcela vencer.
    const oneYearOut = new Date(before.getTime() + 365 * 86400000);
    expect(dateEnd.getTime()).toBeGreaterThan(oneYearOut.getTime());
  });

  it("compra parcelada com due_date no futuro aparece como candidata", async () => {
    listTransactions.mockResolvedValue({
      data: [
        {
          id: 21191,
          type: "expense",
          description: "teste",
          value: 33.34,
          payment_method: "credit_card",
          date: "2026-12-10T00:00:00",
          credit_card_id: 1,
          tags: { categoria: [{ id: "cat-1", name: "Food & Groceries" }] },
        },
      ],
    });

    const candidates = await fetchRefundCandidates({
      organizationId: "org-1",
      query: "teste",
      cardId: 1,
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].desc).toBe("teste");
  });
});
