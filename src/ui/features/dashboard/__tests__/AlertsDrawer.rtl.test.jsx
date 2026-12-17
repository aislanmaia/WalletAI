/** @vitest-environment jsdom */

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AlertsDrawer } from "../AlertsDrawer.jsx";

afterEach(cleanup);

const URGENT = { id: "a1", level: "urgent", type: "budget_exceeded", category: { tag_id: "t1", name: "Delivery" }, budget: { limit: 100, spent: 240, over_by: 140, usage_percent: 240 } };

function open(response) {
  render(<AlertsDrawer response={response} alertId={null} isMobile={false} onSelect={vi.fn()} onClose={vi.fn()} onNav={vi.fn()} />);
}

const ATT = { id: "a2", level: "attention", type: "budget_near_limit", category: { tag_id: "t2", name: "Lazer" }, budget: { limit: { amount: "600", currency: "BRL" }, spent: { amount: "516", currency: "BRL" }, remaining: { amount: "84", currency: "BRL" }, over_by: null, usage_percent: 86, days_remaining: 10, per_day: { amount: "8", currency: "BRL" } } };
const RESULT = { id: "r1", level: "on_track", type: "result_on_track", result: { income: { amount: "6500", currency: "BRL" }, expenses: { amount: "4420", currency: "BRL" }, result: { amount: "2080", currency: "BRL" } } };
const NO_INCOME = { id: "no_income", level: "urgent", type: "no_income", category: null, budget: null };
const BOM = {
  id: "rhythm",
  level: "on_track",
  parts: [{ text: "Gastou " }, { text: "R$ 613", bold: true }, { text: " a menos que o previsto até hoje" }],
  detailParts: [{ text: "Mês deve fechar dentro da renda" }],
  // `forecast` e `growth` chegam prontos do servidor (`pace.forecast`, `pace.growth`): 1387 ÷ 15 × 30 = 2774 de previsão.
  detail: {
    spent: 1387, expected: 2000, diff: -613, points: -15.325, monthlyIncome: 4000, periodIncome: 4000, currency: "BRL", tone: "green", fullMonth: true, elapsedDays: 15, periodDays: 30, range: { start: "2026-04-01", end: "2026-04-30" },
    forecast: { projected: 2774, projectedRound: 2774, incomeRound: 4000, diff: -1226, surplus: 1226, spentPerDay: 92.47, overIncome: 0, remainingDays: 15, target: null },
    growth: [],
  },
};
const CATS = { id: "c1", level: "on_track", type: "categories_on_track", on_track_baseline_months: [], on_track_categories: [] };
const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();

function mount(response, props = {}) {
  const handlers = { onSelect: vi.fn(), onClose: vi.fn(), onNav: vi.fn(), onNewTx: vi.fn() };
  const ui = (alertId) => <AlertsDrawer response={response} alertId={alertId} isMobile={false} {...handlers} {...props} />;
  const utils = render(ui(props.alertId ?? null));
  return { ...handlers, rerender: (alertId) => utils.rerender(ui(alertId)) };
}

describe("AlertsDrawer — lista (F-22, F-28)", () => {
  it("sem nada em dia o grupo Em dia não aparece; e nunca afirma que nada pede atenção", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 1, attention: 0, on_track: 0 }, highest_budget_usage_percent: 40, alerts: [URGENT] });
    expect(screen.queryByTestId("alerts-group-on_track")).toBeNull();
    expect(screen.queryByText("Nada pede atenção hoje")).toBeNull();
    expect(screen.queryByText(/abaixo de 70%/)).toBeNull();
  });

  it("o 'Bom' do ritmo que o card mostra também está na lista, antes do resultado do mês", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 1, attention: 0, on_track: 1 }, alerts: [URGENT, RESULT] }, { rhythm: BOM });
    const rows = within(screen.getByTestId("alerts-group-on_track")).getAllByTestId("alerts-row").map(norm);
    expect(rows).toEqual(["BomGastou R$ 613 a menos que o previsto até hoje", "BomResultado do mês +R$ 2.080"]);
  });

  it("tudo em dia: o positivo do card (orçamentos abaixo de 70%) é repetido no Em dia", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 0, attention: 0, on_track: 1 }, highest_budget_usage_percent: 55, alerts: [RESULT] }, { rhythm: BOM });
    const rows = within(screen.getByTestId("alerts-group-on_track")).getAllByTestId("alerts-row").map(norm);
    expect(rows).toEqual([
      "BomGastou R$ 613 a menos que o previsto até hoje",
      "BomTodos os orçamentos abaixo de 70%",
      "BomResultado do mês +R$ 2.080",
    ]);
  });

  it("só as linhas que têm detalhe são tocáveis (sem botão sem função)", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 0, attention: 0, on_track: 1 }, highest_budget_usage_percent: 55, alerts: [RESULT] }, { rhythm: BOM });
    const rows = screen.getAllByTestId("alerts-row");
    expect(rows.map((r) => r.getAttribute("role"))).toEqual(["button", "button", "button"]);
    expect(rows.every((r) => r.querySelector("svg") !== null)).toBe(true);
  });

  it("o positivo neutro ('Nada pede atenção hoje') não tem detalhe: a linha não é tocável", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 0, attention: 0, on_track: 0 }, highest_budget_usage_percent: null, alerts: [] });
    const row = screen.getByTestId("alerts-row");
    expect(row).not.toHaveAttribute("role");
    expect(row.querySelector("svg")).toBeNull();
  });

  it("linhas tocáveis respondem ao toque e ao hover (P7: classe fincla-press)", () => {
    mount({ as_of_date: "2026-04-15", counts: { urgent: 1, attention: 0, on_track: 0 }, alerts: [URGENT] });
    expect(screen.getByTestId("alerts-row")).toHaveClass("fincla-press");
  });

  it("tocar numa linha pede o detalhe dela", () => {
    const { onSelect } = mount({ as_of_date: "2026-04-15", counts: { urgent: 1, attention: 0, on_track: 0 }, alerts: [URGENT] });
    fireEvent.click(screen.getByTestId("alerts-row"));
    expect(onSelect).toHaveBeenCalledWith("a1");
  });
});

describe("AlertsDrawer — formato da gaveta (F-24, F-25)", () => {
  const response = { as_of_date: "2026-11-20", counts: { urgent: 0, attention: 1, on_track: 0 }, alerts: [ATT] };

  it("a lista tem título, o subtítulo logo abaixo e o ✕ do casco de Nova transação (sem caixa, topo com linha)", () => {
    mount(response);
    expect(screen.getByRole("heading", { level: 2, name: "Avisos de novembro" })).toBeInTheDocument();
    expect(screen.getByText("Toque num aviso para ver o detalhe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fechar" }).style.padding).toBe("14px 16px 0px");
    expect(screen.getByTestId("alerts-drawer-header").style.borderBottom).toContain("1px solid");
  });

  it("o detalhe não repete o topo: só '‹ Avisos', e o título do aviso tem 20 px", () => {
    mount(response, { alertId: "a2" });
    expect(screen.queryByTestId("alerts-drawer-header")).toBeNull();
    expect(screen.queryByText("Toque num aviso para ver o detalhe")).toBeNull();
    const detail = screen.getByTestId("alert-detail");
    const title = within(detail).getByRole("heading", { level: 3 });
    expect(title).toHaveTextContent("Lazer em 86% do orçamento");
    expect(title.querySelector("span").style.fontSize).toBe("20px");
    expect(within(detail).getByRole("button", { name: "Avisos" })).toBeInTheDocument();
  });
});

describe("AlertsDrawer — lista ↔ detalhe desliza (P3)", () => {
  const response = { as_of_date: "2026-11-20", counts: { urgent: 0, attention: 1, on_track: 0 }, alerts: [ATT] };
  const view = () => screen.getByTestId("alerts-view");

  it("aberta na lista não desliza; ao ir para o detalhe vem da direita; ao voltar, da esquerda", () => {
    const { rerender } = mount(response);
    expect(view()).not.toHaveAttribute("data-dir");
    rerender("a2");
    expect(view()).toHaveAttribute("data-dir", "fwd");
    expect(view()).toContainElement(screen.getByTestId("alert-detail"));
    rerender(null);
    expect(view()).toHaveAttribute("data-dir", "back");
    expect(within(view()).getByTestId("alerts-row")).toBeInTheDocument();
  });

  it("aberta direto no detalhe, o conteúdo não desliza (a gaveta entrando já o carrega)", () => {
    mount(response, { alertId: "a2" });
    expect(view()).not.toHaveAttribute("data-dir");
  });

  it("a rolagem volta ao topo ao trocar de visão", () => {
    const { rerender } = mount(response);
    const body = screen.getByTestId("alerts-drawer-body");
    body.scrollTop = 200;
    rerender("a2");
    expect(body.scrollTop).toBe(0);
  });
});

describe("AlertsDrawer — detalhe de 'sem receita' (F-21)", () => {
  const response = { as_of_date: "2026-11-20", counts: { urgent: 1, attention: 0, on_track: 0 }, alerts: [NO_INCOME] };

  it("não fica vazio: traz a ação 'Registrar receita', que fecha a gaveta e abre o lançamento de receita", () => {
    const { onNewTx, onClose } = mount(response, { alertId: "no_income" });
    const actions = screen.getByTestId("alert-actions");
    expect(within(actions).getAllByRole("button").map(norm)).toEqual(["Registrar receita"]);
    fireEvent.click(within(actions).getByRole("button", { name: "Registrar receita" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNewTx).toHaveBeenCalledWith({ tipo: "receita" });
  });

  it("sem o gancho de nova transação a ação não aparece", () => {
    mount(response, { alertId: "no_income", onNewTx: undefined });
    expect(screen.queryByTestId("alert-actions")).toBeNull();
  });
});

describe("AlertsDrawer — positivo da lista", () => {
  it("com só um aviso Urgente, não afirma que nada pede atenção", () => {
    open({ as_of_date: "2026-04-15", counts: { urgent: 1, attention: 0, on_track: 0 }, highest_budget_usage_percent: null, alerts: [URGENT] });
    expect(screen.queryByText("Nada pede atenção hoje")).toBeNull();
  });

  it("sem Urgente nem Atenção, mostra o positivo", () => {
    open({ as_of_date: "2026-04-15", counts: { urgent: 0, attention: 0, on_track: 0 }, highest_budget_usage_percent: null, alerts: [] });
    expect(screen.getByText("Nada pede atenção hoje")).toBeInTheDocument();
  });
});


describe("AlertsDrawer — detalhe do ritmo", () => {
  const response = { as_of_date: "2026-04-15", period_start: "2026-04-01", period_end: "2026-04-30", counts: { urgent: 0, attention: 0, on_track: 1 }, highest_budget_usage_percent: null, alerts: [RESULT] };

  it("verde: título, previsão (gasto ÷ dias passados × dias do mês), renda e Sobra", () => {
    mount(response, { alertId: "rhythm", rhythm: BOM });
    const detail = screen.getByTestId("alert-detail");
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent("Mês deve fechar dentro da renda");
    expect(within(detail).getByTestId("alert-forecast")).toHaveTextContent("R$ 2.774");
    expect(within(detail).getByTestId("alert-income")).toHaveTextContent("R$ 4.000");
    expect(within(detail).getByTestId("alert-diff").parentElement).toHaveTextContent("SobraR$ 1.226");
    expect(within(detail).getByTestId("alert-note")).toHaveTextContent("a média diária deste mês, repetida até o fim do mês");
  });

  it("a ação 'Ver lançamentos do período' abre Transações no período do card e fecha a gaveta", () => {
    const { onNav, onClose } = mount(response, { alertId: "rhythm", rhythm: BOM });
    fireEvent.click(screen.getByRole("button", { name: "Ver lançamentos do período" }));
    expect(onNav).toHaveBeenCalledWith("transactions", { txFrom: "2026-04-01", txTo: "2026-04-30" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("âmbar: título do gasto acima do previsto, 'Diferença' e 'Para fechar dentro da renda'", () => {
    const over = { ...BOM, level: "attention", detailParts: [{ text: "Gasto acima do previsto até hoje" }], detail: { ...BOM.detail, spent: 2100, diff: 100, points: 2.5, tone: "amber", forecast: { projected: 4200, projectedRound: 4200, incomeRound: 4000, diff: 200, surplus: 0, spentPerDay: 140, overIncome: 0, remainingDays: 15, target: 127 } } };
    mount(response, { alertId: "rhythm", rhythm: over });
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Gasto acima do previsto até hoje");
    expect(screen.getByTestId("alert-diff").parentElement).toHaveTextContent("DiferençaR$ 200");
    expect(screen.getByText("Para fechar dentro da renda")).toBeInTheDocument();
  });
});

describe("AlertsDrawer — resumo do Em dia mostra os itens", () => {
  const response = { as_of_date: "2026-04-15", counts: { urgent: 0, attention: 1, on_track: 2 }, alerts: [ATT, RESULT, CATS] };

  it("'2 pontos em dia' abre a lista dos itens, e tocar num abre o detalhe dele", () => {
    const { onSelect } = mount(response, { alertId: "ontrack_summary" });
    const detail = screen.getByTestId("alert-detail");
    expect(within(detail).getByRole("heading", { level: 3 })).toHaveTextContent("2 pontos em dia");
    const rows = within(detail).getAllByTestId("alert-summary-item");
    expect(rows.map(norm)).toEqual(["Resultado do mês +R$ 2.080", "0 categorias no nível de sempre"]);
    fireEvent.click(rows[0]);
    expect(onSelect).toHaveBeenCalledWith("r1");
  });
});
