/** @vitest-environment jsdom */

import React, { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * "Criar orçamento para X" do detalhe do aviso: `/planning/budgets?new=budget&fc_category=<id da categoria>`.
 * O modal é CONTROLADO pela URL (mesmo padrão de `/cards?new=card`): fechar/salvar tira os parâmetros (replace), o "voltar"
 * do navegador (parâmetro some) fecha, recarregar reabre. Hook de dados REAL; o dublê fica nos leitores da API.
 */
const router = {
  search: {},
  calls: [],
  listeners: new Set(),
  set(next) { this.search = next; this.listeners.forEach((l) => l()); },
};
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => (opts) => {
    router.calls.push(opts);
    if (typeof opts?.search === "function") router.set(opts.search(router.search));
  },
  useSearch: () => useSyncExternalStore((l) => { router.listeners.add(l); return () => router.listeners.delete(l); }, () => router.search),
}));
// jsdom descarta `env()`: a área segura vira 7px e o teste confere que o respiro de baixo (32px) a SOMA (jsdom já resolve o calc: 39px).
vi.mock("../../layouts/safeArea.js", () => ({ SAFE_TOP: "0px", SAFE_BOTTOM: "7px" }));
vi.mock("../../features/budgets/BudgetHistoryChart.jsx", () => ({ BudgetHistoryChart: () => null }));
// A média de 3 meses por categoria vem dos avisos da Visão Geral (a mesma que o aviso mostra).
let alertsResponse = { alerts: [] };
let releaseAlerts = null; // deferred read: `{ promise, resolve }`
const getOverviewAlertsMock = vi.fn(() => {
  const answer = () => (alertsResponse instanceof Error ? Promise.reject(alertsResponse) : Promise.resolve(alertsResponse));
  return releaseAlerts ? releaseAlerts.promise.then(answer) : answer();
});
const deferAlerts = () => {
  let resolve;
  releaseAlerts = { promise: new Promise((r) => { resolve = r; }), resolve: () => resolve() };
  return releaseAlerts;
};
vi.mock("../../../api/overviewAlerts", async (importOriginal) => ({
  ...(await importOriginal()),
  getOverviewAlerts: (...a) => getOverviewAlertsMock(...a),
}));
const trendAlert = (tagId, name, average, currency = "BRL") => ({
  type: "category_above_average", level: "attention", id: `a-${tagId}`, budget: null,
  category: { tag_id: tagId, name, color: null },
  trend: { spent: { amount: "1500.00", currency }, average: { amount: average, currency }, increase_percent: 40, baseline_months: [] },
});
vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn(() => Promise.resolve({ id: "org-1", base_currency: "BRL" })) }));

const tag = (id, name) => ({ id, name, tag_type: { name: "categoria" }, sort_order: 1 });
const existing = { id: "b-fun", tag_id: "t-fun", tag_name: "Lazer", tag_type: { name: "categoria" }, amount: "600", base_amount: "600", spent_amount: "100", currency: "BRL", period_type: "monthly", is_active: true };
let budgets = [];
let releaseBudgets = null;
const createBudgetMock = vi.fn(() => Promise.resolve({}));
vi.mock("../../data/budgetsAdapter.js", async (importOriginal) => ({
  ...(await importOriginal()),
  listBudgetsForUi: () => (releaseBudgets ? releaseBudgets.promise.then(() => ({ budgets })) : Promise.resolve({ budgets })),
  listBudgetCategoryChoicesForUi: () => Promise.resolve([tag("t-food", "Alimentação"), tag("t-fun", "Lazer")]),
  listBudgetHistoryForUi: () => Promise.resolve({ months: [] }),
  createBudgetForUi: (...a) => createBudgetMock(...a),
}));

import { OrcamentosPage } from "../OrcamentosPage.jsx";
import { setMoney } from "../../money/__tests__/moneyTyping.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

beforeEach(() => { budgets = []; releaseBudgets = null; releaseAlerts = null; alertsResponse = { alerts: [] }; });
afterEach(() => { cleanup(); vi.clearAllMocks(); router.search = {}; router.calls = []; });
const page = () => render(<OrcamentosPage organizationId="org-1" dataMode="live" />);
const NEW = { new: "budget", fc_category: "t-food" };

describe("Orçamentos — o novo orçamento vem da URL", () => {
  it("abre 'Novo Orçamento' com a categoria escolhida e a média de 3 meses arredondada para cima (R$ 50); os parâmetros seguem na URL (recarregar reabre)", async () => {
    alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
    router.search = { ...NEW };
    page();
    expect(await screen.findByRole("dialog", { name: "Novo orçamento" })).toBeInTheDocument();
    expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("900,00");
    // The pill states the TRUE average (what the alert shows); only the automatic pre-fill is rounded up.
    expect(screen.getByRole("button", { name: /Sua média: R\$\s?873/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sua média: R\$\s?873/ }));
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("873,00");
    expect(router.search).toEqual(NEW);
    expect(router.calls).toHaveLength(0);
  });

  it("sem média conhecida para a categoria: campo VAZIO e sem atalho (nada de número inventado)", async () => {
    alertsResponse = { alerts: [trendAlert("t-other", "Outra", "500.00")] };
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
    expect(screen.queryByRole("button", { name: /Sua média/ })).toBeNull();
  });

  it("os avisos falharam: campo vazio, o modal abre do mesmo jeito", async () => {
    alertsResponse = new Error("boom");
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
    expect(screen.queryByRole("button", { name: /Sua média/ })).toBeNull();
  });

  it("média em outra moeda que a do orçamento novo (base BRL) não vira sugestão", async () => {
    alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "100.00", "USD")] };
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
  });

  it("escolha manual: ao escolher a categoria o campo recebe a média arredondada; o atalho preenche de novo depois de editar", async () => {
    alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
    router.search = {};
    page();
    fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
    fireEvent.click(await screen.findByText("Alimentação"));
    const field = screen.getByLabelText("Limite mensal");
    await waitFor(() => expect(field).toHaveValue("900,00"));
    setMoney(field, "12300");
    expect(field).toHaveValue("123,00");
    fireEvent.click(screen.getByRole("button", { name: /Sua média: R\$\s?873/ }));
    expect(field).toHaveValue("873,00");
  });

  it("escolha manual de categoria sem média: campo vazio", async () => {
    router.search = {};
    page();
    fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
    fireEvent.click(await screen.findByText("Alimentação"));
    expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
  });

  it("mesma categoria em BRL e USD nos avisos: o orçamento (base BRL) usa a média em BRL", async () => {
    alertsResponse = { alerts: [
      trendAlert("t-food", "Alimentação", "873.00", "BRL"),
      { type: "categories_on_track", level: "on_track", id: "ot", budget: null, category: null, on_track_categories: [{ category: { tag_id: "t-food", name: "Alimentação", color: null }, spent: { amount: "1.00", currency: "USD" }, average: { amount: "80.00", currency: "USD" } }] },
    ] };
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    await waitFor(() => expect(screen.getByLabelText("Limite mensal")).toHaveValue("900,00"));
  });

  describe("avisos que chegam depois (leitura adiada)", () => {
    it("(a)+(b) URL: a categoria é escolhida antes dos avisos; quando chegam, o campo vazio é preenchido", async () => {
      const gate = deferAlerts();
      alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
      router.search = { ...NEW };
      page();
      await screen.findByText(/Limite mensal — Alimentação/);
      expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
      expect(getOverviewAlertsMock).toHaveBeenCalled();
      gate.resolve();
      await waitFor(() => expect(screen.getByLabelText("Limite mensal")).toHaveValue("900,00"));
    });

    it("(c) URL: o que a pessoa digitou antes dos avisos NUNCA é sobrescrito", async () => {
      const gate = deferAlerts();
      alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
      router.search = { ...NEW };
      page();
      await screen.findByText(/Limite mensal — Alimentação/);
      setMoney(screen.getByLabelText("Limite mensal"), "32100");
      gate.resolve();
      await waitFor(() => expect(getOverviewAlertsMock).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 80));
      expect(screen.getByLabelText("Limite mensal")).toHaveValue("321,00");
    });

    it("(c) apagar o campo também é mexer: a média tardia não o reabastece", async () => {
      const gate = deferAlerts();
      alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
      router.search = { ...NEW };
      page();
      await screen.findByText(/Limite mensal — Alimentação/);
      const field = screen.getByLabelText("Limite mensal");
      fireEvent.change(field, { target: { value: "5" } });
      fireEvent.change(field, { target: { value: "" } });
      gate.resolve();
      await new Promise((r) => setTimeout(r, 80));
      expect(field).toHaveValue("");
    });

    it("avisos que nunca chegam não bloqueiam a escolha da categoria", async () => {
      deferAlerts();
      router.search = { ...NEW };
      page();
      expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
      expect(screen.getByLabelText("Limite mensal")).toHaveValue("");
    });

    it("(d) escolha manual antes dos avisos: quando chegam, preenchem a categoria escolhida", async () => {
      const gate = deferAlerts();
      alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
      router.search = {};
      page();
      fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
      fireEvent.click(await screen.findByText("Alimentação"));
      const field = screen.getByLabelText("Limite mensal");
      expect(field).toHaveValue("");
      gate.resolve();
      await waitFor(() => expect(field).toHaveValue("900,00"));
    });

    it("(d) escolha manual e digitação antes dos avisos: sem sobrescrever", async () => {
      const gate = deferAlerts();
      alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
      router.search = {};
      page();
      fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
      fireEvent.click(await screen.findByText("Alimentação"));
      setMoney(screen.getByLabelText("Limite mensal"), "4200");
      gate.resolve();
      await new Promise((r) => setTimeout(r, 80));
      expect(screen.getByLabelText("Limite mensal")).toHaveValue("42,00");
    });
  });

  it("recarregar (montar de novo com a mesma URL) reabre o mesmo modal com a mesma categoria", async () => {
    router.search = { ...NEW };
    const first = page();
    await screen.findByText(/Limite mensal — Alimentação/);
    first.unmount();
    page();
    expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
  });

  it("sem categoria no link abre a criação sem escolher nada", async () => {
    router.search = { new: "budget" };
    page();
    expect(await screen.findByText("Selecione a categoria")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText("Lazer").length).toBeGreaterThan(0));
    expect(screen.queryByText(/Limite mensal —/)).toBeNull();
  });

  it("sem `new=budget` não abre nada (nem com fc_category, nem com new=card)", async () => {
    router.search = { fc_category: "t-food" };
    const { rerender } = page();
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByRole("dialog")).toBeNull();
    router.set({ new: "card" });
    rerender(<OrcamentosPage organizationId="org-1" dataMode="live" />);
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("categoria que já tem orçamento: abre a EDIÇÃO desse orçamento (não a criação)", async () => {
    budgets = [existing];
    router.search = { new: "budget", fc_category: "t-fun" };
    page();
    const dialog = await screen.findByRole("dialog", { name: "Editar orçamento" });
    expect(dialog).toHaveTextContent("Lazer");
    expect(screen.queryByText("Selecione a categoria")).toBeNull();
  });

  it("espera o orçamento carregar para decidir criar × editar: nada abre antes, e a edição aparece no fim", async () => {
    budgets = [existing];
    let resolve;
    releaseBudgets = { promise: new Promise((r) => { resolve = r; }) };
    router.search = { new: "budget", fc_category: "t-fun" };
    page();
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByRole("dialog")).toBeNull();
    resolve();
    expect(await screen.findByRole("dialog", { name: "Editar orçamento" })).toBeInTheDocument();
    expect(screen.queryByText("Selecione a categoria")).toBeNull();
  });

  it("fechar (×) tira new e fc_category da URL com replace e mantém o resto", async () => {
    router.search = { ...NEW, keep: "1" };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    fireEvent.click(screen.getByText("×"));
    await waitFor(() => expect(router.search).toEqual({ keep: "1" }));
    expect(router.calls.every((c) => c.replace === true)).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("fechar a edição também tira os parâmetros", async () => {
    budgets = [existing];
    router.search = { new: "budget", fc_category: "t-fun" };
    page();
    await screen.findByRole("dialog", { name: "Editar orçamento" });
    fireEvent.click(screen.getByText("×"));
    await waitFor(() => expect(router.search).toEqual({}));
  });

  it("salvar o novo orçamento fecha o modal e tira os parâmetros", async () => {
    alertsResponse = { alerts: [trendAlert("t-food", "Alimentação", "873.00")] };
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    fireEvent.click(screen.getByRole("button", { name: /Criar orçamento/ }));
    await waitFor(() => expect(createBudgetMock).toHaveBeenCalled());
    await waitFor(() => expect(router.search).toEqual({}));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("o 'voltar' do navegador (os parâmetros somem da URL) fecha o modal", async () => {
    router.search = { ...NEW };
    page();
    await screen.findByText(/Limite mensal — Alimentação/);
    router.set({});
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("abrir pelo botão 'Novo' da tela não mexe na URL (só o link controla a URL)", async () => {
    router.search = {};
    page();
    fireEvent.click(await screen.findByRole("button", { name: /Novo/ }));
    expect(await screen.findByText("Selecione a categoria")).toBeInTheDocument();
    expect(router.calls).toHaveLength(0);
    fireEvent.click(screen.getByText("×"));
    expect(router.calls).toHaveLength(0);
  });
});

describe("Orçamentos — a folha do celular respeita a área segura de baixo", () => {
  const mobile = () => render(<OrcamentosPage organizationId="org-1" dataMode="live" isMobile />);
  const bottomPad = (dialog) => dialog.style.paddingBottom;

  it("novo orçamento: o respiro de baixo soma a área segura de baixo (SAFE_BOTTOM)", async () => {
    router.search = { ...NEW };
    mobile();
    const dialog = await screen.findByRole("dialog", { name: "Novo orçamento" });
    expect(bottomPad(dialog)).toBe("calc(39px)");
  });

  it("edição: idem", async () => {
    budgets = [existing];
    router.search = { new: "budget", fc_category: "t-fun" };
    mobile();
    const dialog = await screen.findByRole("dialog", { name: "Editar orçamento" });
    expect(bottomPad(dialog)).toBe("calc(39px)");
  });

  it("computador: sem área segura (o padding não muda)", async () => {
    router.search = { ...NEW };
    page();
    const dialog = await screen.findByRole("dialog", { name: "Novo orçamento" });
    expect(bottomPad(dialog)).toBe("22px");
  });
});
