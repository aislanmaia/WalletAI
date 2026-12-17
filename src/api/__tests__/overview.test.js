/** @vitest-environment jsdom */
import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import exemplo from "../__fixtures__/overview.example.json";
import { getOverview, serializeSections } from "../overview";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const BASE = { organizationId: "org-1", dateStart: "2026-12-01", dateEnd: "2026-12-31" };

/** Registra o pedido recebido e responde com `corpo`. */
function responder(corpo, calls = []) {
  server.use(
    http.get("*/v1/overview", ({ request }) => {
      calls.push(new URL(request.url));
      return HttpResponse.json(corpo);
    }),
  );
  return calls;
}

describe("getOverview — pedido", () => {
  it("manda organização, período, recent_limit e upcoming_days na query", async () => {
    const calls = responder(exemplo.overview_current_month);
    await getOverview({ ...BASE, recentLimit: 4, upcomingDays: 14 });
    expect(calls).toHaveLength(1);
    expect(calls[0].pathname.endsWith("/v1/overview")).toBe(true);
    expect(Object.fromEntries(calls[0].searchParams)).toEqual({
      organization_id: "org-1",
      date_start: "2026-12-01",
      date_end: "2026-12-31",
      recent_limit: "4",
      upcoming_days: "14",
    });
  });

  it("sem sections, o parâmetro nem vai (o servidor devolve todas)", async () => {
    const calls = responder(exemplo.overview_current_month);
    await getOverview(BASE);
    expect(calls[0].searchParams.has("sections")).toBe(false);
    expect(calls[0].searchParams.has("recent_limit")).toBe(false);
  });

  it("sections vão separadas por vírgula, sem espaços", async () => {
    const calls = responder(exemplo.overview_sections_subset);
    await getOverview({ ...BASE, sections: ["balance", "invoices_due"] });
    expect(calls[0].searchParams.get("sections")).toBe("balance,invoices_due");
    expect(calls[0].search).toContain("sections=balance,invoices_due");
  });

  it("serializeSections: lista vazia = todas; string e array dão o mesmo fio", () => {
    expect(serializeSections(undefined)).toBeUndefined();
    expect(serializeSections([])).toBeUndefined();
    expect(serializeSections("")).toBeUndefined();
    expect(serializeSections(" a , b ")).toBe("a,b");
    expect(serializeSections(["a", "b"])).toBe("a,b");
  });

  it("não manda If-None-Match à mão: a revalidação é do navegador", async () => {
    let headers;
    server.use(
      http.get("*/v1/overview", ({ request }) => {
        headers = Object.fromEntries(request.headers);
        return HttpResponse.json(exemplo.overview_current_month);
      }),
    );
    await getOverview(BASE);
    expect(headers["if-none-match"]).toBeUndefined();
  });
});

describe("getOverview — normalização dos lançamentos recentes (como /transactions)", () => {
  it("value vira número e a moeda da linha fica em value_currency", async () => {
    responder(exemplo.overview_current_month);
    const lido = await getOverview(BASE);
    const bruto = exemplo.overview_current_month.recent_transactions.items;
    expect(lido.recent_transactions.items).toHaveLength(bruto.length);
    lido.recent_transactions.items.forEach((linha, i) => {
      expect(typeof linha.value).toBe("number");
      expect(linha.value).toBe(Number(bruto[i].value.amount));
      expect(linha.value_currency).toBe(bruto[i].value.currency);
    });
  });

  it("linha em outra moeda mantém a PRÓPRIA moeda (não herda a base)", async () => {
    const corpo = structuredClone(exemplo.overview_current_month);
    corpo.recent_transactions.items[0].value = { amount: "12.50", currency: "USD" };
    responder(corpo);
    const lido = await getOverview(BASE);
    expect(lido.recent_transactions.items[0].value).toBe(12.5);
    expect(lido.recent_transactions.items[0].value_currency).toBe("USD");
  });

  it("o resto da resposta fica em Money (nada de unwrap fora dos lançamentos)", async () => {
    responder(exemplo.overview_current_month);
    const lido = await getOverview(BASE);
    expect(lido.totals.income).toEqual({ amount: "4800.00", currency: "BRL" });
    expect(lido.balance.by_currency[0]).toEqual({ amount: "4620.55", currency: "BRL" });
  });

  it("sem recent_transactions (seção não pedida) nada é inventado", async () => {
    responder(exemplo.overview_sections_subset);
    const lido = await getOverview({ ...BASE, sections: ["balance"] });
    expect(Object.hasOwn(lido, "recent_transactions")).toBe(false);
  });

  it("recent_transactions null (seção que falhou) segue null", async () => {
    responder({ ...exemplo.overview_current_month, recent_transactions: null });
    const lido = await getOverview(BASE);
    expect(lido.recent_transactions).toBeNull();
  });
});

describe("getOverview — erros", () => {
  it("403 rejeita (a chamada inteira cai)", async () => {
    server.use(http.get("*/v1/overview", () => HttpResponse.json({ detail: "forbidden" }, { status: 403 })));
    await expect(getOverview(BASE)).rejects.toBeTruthy();
  });

  it("200 com section_errors NÃO rejeita: a resposta vem para a tela mostrar o resto", async () => {
    responder(exemplo.overview_closed_month);
    const lido = await getOverview(BASE);
    expect(lido.section_errors).toHaveLength(1);
  });
});
