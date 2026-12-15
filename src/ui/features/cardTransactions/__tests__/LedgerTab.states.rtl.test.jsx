// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { hold, installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ORG, PUB, ROWS, TODAY_DATE, filterRows, ledgerRoutes, money, summaryOf } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http?.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });
const waitRows = (n = 10) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const page = (rows) => ok({ data: rows, pagination: { total: rows.length, page: 1, limit: 30, pages: 1 } });

describe("Estados de carregamento (§5): as 5 situações da lista", () => {
  it("(1) 1ª visita: esqueleto de linhas com os filtros já na tela; nunca 'vazio' antes de chegar", async () => {
    const gate = hold();
    ctx = mountLedger({ routes: { list: async () => { await gate.reply(); return page(ROWS.slice(0, 2)); } } });
    expect(await screen.findByTestId("ledger-skeleton")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Buscar por descrição" })).toBeTruthy();
    expect(screen.queryByText("Nenhum lançamento neste recorte.")).toBeNull();
    gate.release();
    await waitRows(2);
  });

  it("(2) revisita: mostra a lista que já tinha, sem esqueleto, e atualiza por cima", async () => {
    ctx = mountLedger();
    await waitRows();
    cleanup(); ctx.http.uninstall();
    const gate = hold();
    ctx = mountLedger({ routes: { list: async () => { await gate.reply(); return page(ROWS.slice(0, 3)); } } });
    await waitRows(10);
    expect(screen.queryByTestId("ledger-skeleton")).toBeNull();
    gate.release();
    await waitRows(3);
  });

  it("(3) troca de fatura: a lista e o resumo vão a esqueleto; a barra de filtros e o chip ficam", async () => {
    const gate = hold();
    ctx = mountLedger({ routes: { list: async (call) => { if (call.params.invoice_id === 110) await gate.reply(); return page(filterRows(call.params)); } } });
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: /Recorte de tempo: Fatura de novembro/ }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "outubro 2026" }));
    expect(await screen.findByTestId("ledger-skeleton")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Recorte de tempo: Fatura de outubro/ })).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Buscar por descrição" })).toBeTruthy();
    gate.release();
    await waitRows(1);
    expect(screen.getByText("Extrato da fatura de outubro")).toBeTruthy();
  });

  it("(4) troca de organização com a resposta antiga atrasada: nada da organização anterior aparece", async () => {
    const slow = hold();

    ctx = { http: installHttp(ledgerRoutes({ list: async (call) => {
      if (call.params.organization_id === ORG) { await slow.reply(); return page(ROWS.slice(0, 2)); }
      return page(ROWS.slice(2, 3));
    } })) };
    window.history.replaceState({}, "", `/cards/${PUB}/transactions`);
    const props = { cardPublicId: PUB, tab: "ledger", year: null, month: null, navigate: vi.fn(), onNewItem: vi.fn(), onNewCardRefund: vi.fn() };
    const view = render(<CardDetailFrame {...props} organizationId={ORG} />);
    await screen.findByTestId("ledger-skeleton");
    view.rerender(<CardDetailFrame {...props} organizationId="org-2" />);
    await waitRows(1);
    expect(text(screen.getAllByTestId("ledger-row")[0])).toContain("Drogasil");
    await act(async () => { slow.release(); });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getAllByTestId("ledger-row")).toHaveLength(1);
    expect(screen.queryByText("iFood")).toBeNull();
  });

  it("(4b) troca de organização com o RESUMO antigo atrasado: total e legenda são os da organização nova, nunca o número da anterior", async () => {
    const slow = hold();
    const old = [{ ...ROWS[0], value: money(999.99) }];
    ctx = { http: installHttp(ledgerRoutes({
      list: (call) => page(call.params.organization_id === ORG ? old : ROWS.slice(2, 3)),
      summary: async (call) => {
        if (call.params.organization_id === ORG) { await slow.reply(); return ok(summaryOf(call.params, old)); }
        return ok(summaryOf(call.params, ROWS.slice(2, 3)));
      },
    })) };
    window.history.replaceState({}, "", `/cards/${PUB}/transactions`);
    const props = { cardPublicId: PUB, tab: "ledger", year: null, month: null, navigate: vi.fn(), onNewItem: vi.fn(), onNewCardRefund: vi.fn() };
    const view = render(<CardDetailFrame {...props} organizationId={ORG} />);
    await waitRows(1);
    view.rerender(<CardDetailFrame {...props} organizationId="org-2" />);
    await waitFor(() => expect(text(screen.getByTestId("recorte-total"))).toBe("R$ 82,97"));
    await act(async () => { slow.release(); });
    await new Promise((r) => setTimeout(r, 80));
    expect(text(screen.getByTestId("recorte-total"))).toBe("R$ 82,97");
    expect(within(screen.getByTestId("recorte-summary")).getByRole("button", { name: "Filtrar por Saúde" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("999,99");
  });

  it("(4c) o resumo da organização anterior JÁ estava no cache: trocar de organização com o resumo novo atrasado nunca mostra o número antigo", async () => {
    const slow = hold();
    const old = [{ ...ROWS[0], value: money(999.99) }];
    ctx = { http: installHttp(ledgerRoutes({
      list: (call) => page(call.params.organization_id === ORG ? old : ROWS.slice(2, 3)),
      summary: async (call) => {
        if (call.params.organization_id === ORG) return ok(summaryOf(call.params, old));
        await slow.reply();
        return ok(summaryOf(call.params, ROWS.slice(2, 3)));
      },
    })) };
    window.history.replaceState({}, "", `/cards/${PUB}/transactions`);
    const props = { cardPublicId: PUB, tab: "ledger", year: null, month: null, navigate: vi.fn(), onNewItem: vi.fn(), onNewCardRefund: vi.fn() };
    const view = render(<CardDetailFrame {...props} organizationId={ORG} />);
    await waitFor(() => expect(text(screen.getByTestId("recorte-total"))).toContain("999,99"));
    view.rerender(<CardDetailFrame {...props} organizationId="org-2" />);
    await new Promise((r) => setTimeout(r, 120));
    expect(document.body.textContent).not.toContain("999,99");
    await act(async () => { slow.release(); });
    await waitFor(() => expect(text(screen.getByTestId("recorte-total"))).toBe("R$ 82,97"));
    expect(document.body.textContent).not.toContain("999,99");
  });

  it("(5) recarga depois de salvar: a lista troca no lugar, sem esqueleto", async () => {
    let rows = ROWS;
    ctx = mountLedger({ routes: { list: (call) => page(filterRows(call.params, rows)), rows: undefined } });
    await waitRows();
    rows = ROWS.filter((r) => r.id !== 901);
    fireEvent.click(within(screen.getAllByTestId("ledger-row").find((r) => text(r).includes("iFood"))).getByRole("button", { name: "Excluir iFood" }));
    await waitRows(9);
    expect(screen.queryByTestId("ledger-skeleton")).toBeNull();
  });
});

describe("Ausência de dinheiro nunca vira zero", () => {
  it("linha sem valor mostra '—' e fica fora da soma da seleção (que diz quantas ficaram de fora)", async () => {
    const rows = ROWS.map((r) => (r.id === 901 ? { ...r, value: null } : r));
    ctx = mountLedger({ routes: { rows } });
    await waitRows();
    expect(text(screen.getAllByTestId("ledger-row").find((r) => text(r).includes("iFood")))).toMatch(/—Crédito|—$/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar iFood" }));
    expect(text(screen.getByTestId("ledger-count"))).toBe("1 selecionado · —");
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar Drogasil" })[0]);
    expect(text(screen.getByTestId("ledger-count"))).toBe("2 selecionados · R$ 50,97 · 1 sem valor");
  });

  it("resumo sem total conhecido mostra '—' (nunca R$ 0,00)", async () => {
    ctx = mountLedger({ routes: { summary: () => ok({ total_transactions: 10, by_currency: [], breakdown: { by_category: [], by_month: [], by_invoice: [], by_week: [] } }) } });
    await waitRows();
    expect(text(await screen.findByTestId("recorte-total"))).toBe("—");
  });
});

describe("Contagens com milhar", () => {
  it("o cabeçalho diz '1.235 lançamentos' (nunca '1235')", async () => {
    ctx = mountLedger({ routes: { list: () => ok({ data: ROWS, pagination: { total: 1235, page: 1, limit: 30, pages: 42 } }) } });
    await waitFor(() => expect(text(screen.getByTestId("ledger-count"))).toBe("1.235 lançamentos · R$ 1.638,25"));
    expect(text(screen.getByTestId("ledger-count"))).not.toContain("1235");
  });
});
