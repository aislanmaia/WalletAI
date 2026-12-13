// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { smallTouchTargets } from "../../../../test/touchTargets.js";
import { ALERTS, ITEMS, TODAY_DATE, byInvoiceWire, cardWire, futureWire, ok, recurringWire, routesFor } from "./commitmentsFixture.js";
import { labelledBars } from "../CommitmentsByInvoiceChart.jsx";
import { centsOf, mountMobile, text } from "./mobileMount.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let view;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); view?.http.uninstall(); vi.useRealTimers(); });
const mount = (opts = {}) => { view = mountMobile({ routes: routesFor(opts.routes), ...opts, routes: routesFor(opts.routes) }); return view; };
const groupOf = (title) => screen.getByRole("region", { name: title });
const rowsOf = (group) => [...group.querySelectorAll("[data-row]")];

describe("Compromissos no celular, filtro Tudo (CC.01–CC.50)", () => {
  it("a ordem dos blocos é a de CC: avisos, resumo, gráfico, média, assinaturas, parcelas", async () => {
    mount();
    await screen.findByText("Parcelas neste cartão · 2");
    const headings = screen.getAllByRole("heading").map((h) => text(h));
    expect(headings).toEqual(["Merece atenção · 5", "Resumo", "Compromissos por fatura", expect.stringMatching(/^Média por categoria · /), "Assinaturas neste cartão · 5", "Parcelas neste cartão · 2"]);
  });

  it("chips de filtro: Tudo escolhido, Parcelas · 2 e Assinaturas · 5; sem o desktop (nenhum segmentado 'Mostrar')", async () => {
    mount();
    await screen.findByText("Parcelas neste cartão · 2");
    const chips = within(screen.getByRole("group", { name: "Mostrar" })).getAllByRole("button");
    expect(chips.map((c) => text(c))).toEqual(["Tudo", "Parcelas · 2", "Assinaturas · 5"]);
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
  });

  it("topo: 'Fatura de dezembro · já prevista' R$ 1.201,17 e a legenda Parcelas 764,07 · Assinaturas 238,10 · Plano anual 199,00", async () => {
    mount();
    const top = await screen.findByTestId("forecast-card");
    expect(text(within(top).getByTestId("forecast-label"))).toBe("Fatura de dezembro · já prevista");
    expect(text(within(top).getByTestId("forecast-total"))).toBe("R$ 1.201,17");
    const legend = [...top.querySelectorAll("li")].map((li) => text(li).replace(/\s*R\$\s*/, " R$ ").replace(/\s+/g, " ").trim().replace("R$ ", "R$ "));
    expect(legend).toEqual(["Parcelas R$ 764,07", "Assinaturas R$ 238,10", "Plano anual R$ 199,00"]);
    expect(legend.reduce((s, l) => s + centsOf(l.split("R$")[1]), 0)).toBe(120117);
  });

  it("Merece atenção: ordem N55, detalhe e selo de cada tipo, '›' em cada linha", async () => {
    mount();
    const group = await screen.findByRole("region", { name: "Merece atenção · 5" });
    expect(rowsOf(group).map((r) => text(r).replace("›", "").trim())).toEqual([
      "NetflixR$ 44,90 → R$ 59,90 em novSubiu +R$ 15,00",
      "SpotifyR$ 34,90 em set, out e novNova assinatura",
      "Duolingo · anualR$ 199,00 em 12/12Renova em 15 dias",
      "AcademiaR$ 43,80/mês · libera R$ 525,60/anoUso pouco",
      "HuluÚltima R$ 29,90 em ago · faltou em set e outParou de cobrar?".replace("Última", "última"),
    ]);
    for (const row of rowsOf(group)) expect(row.querySelector("[aria-hidden='true']")?.textContent.trim()).toBe("›");
  });

  it("com mais de 5 avisos: 5 linhas e 'Ver todos (6)'; o link mostra a 6ª e some", async () => {
    const extra = { ...ALERTS[3], id: "new:chatgpt:x", item_key: "chatgpt", name: "ChatGPT", item: ITEMS.chatgpt, amount: ITEMS.chatgpt.current_amount };
    mount({ routes: { recurring: recurringWire({ alerts: [...ALERTS, extra] }) } });
    const group = await screen.findByRole("region", { name: "Merece atenção · 6" });
    expect(rowsOf(group)).toHaveLength(5);
    fireEvent.click(within(group).getByRole("button", { name: "Ver todos (6)" }));
    expect(rowsOf(group)).toHaveLength(6);
    expect(within(group).queryByRole("button", { name: /Ver todos/ })).toBeNull();
  });

  it("Resumo: assinaturas, comprometimento 12,5% (sem selo, sem '›') e Quando alivia; '›' abre o filtro certo", async () => {
    mount();
    const group = await screen.findByRole("region", { name: "Resumo" });
    const [subs, ratio, relief] = rowsOf(group);
    expect(text(subs)).toContain("Você gasta em assinaturasR$ 3.056,20 por ano");
    expect(text(subs)).toContain("R$ 238,10/mês");
    expect(text(ratio)).toContain("Comprometimento mensal");
    expect(text(ratio)).toContain("R$ 1.002,17 do limite de R$ 8.000,00");
    expect(text(ratio)).toContain("12,5%");
    expect(ratio.textContent).not.toContain("Elevado");
    expect(ratio.textContent).not.toContain("›");
    expect(text(relief)).toContain("última parcela na fatura de jul/27");
    expect(text(relief)).toContain("ago/27");
    fireEvent.click(relief);
    expect(screen.getByRole("button", { name: "Parcelas · 2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("comprometimento a partir de 30%: selo '30,0% · Elevado' e o ⓘ com alvo 44 e a dica", async () => {
    mount({ routes: { cards: [{ ...(await import("./commitmentsFixture.js")).cardWire(), credit_limit: { amount: "3000.00", currency: "BRL" } }] } });
    const group = await screen.findByRole("region", { name: "Resumo" });
    const ratio = rowsOf(group)[1];
    expect(text(ratio)).toContain("33,4% · Elevado");
    const tip = within(ratio).getByRole("button", { name: "Por que elevado" });
    expect(tip.style.minHeight).toBe("44px");
    expect(tip.style.minWidth).toBe("44px");
    fireEvent.focus(tip);
    expect(await screen.findByText(/A partir de 30% do limite comprometido/)).toBeTruthy();
  });

  it("gráfico: chips de período, uma barra por fatura, 1º toque mostra o total e o 2º abre a fatura", async () => {
    const { navigate } = mount();
    const chart = await screen.findByTestId("commitments-chart");
    expect(within(chart).getByRole("button", { name: "Pagas: últimas 6 ▾" })).toBeTruthy();
    expect(within(chart).getByRole("button", { name: "Que vêm: próximas 12 ▾" })).toBeTruthy();
    const bars = within(chart).getAllByTestId("commitment-bar");
    expect(bars.map((b) => b.dataset.key)[0]).toBe("2026-6");
    expect(bars.at(-1).dataset.key).toBe("2027-11");
    const dec = bars.find((b) => b.dataset.key === "2026-12");
    expect(within(chart).queryByText("R$ 1.201,17")).toBeNull();
    fireEvent.click(dec);
    expect(within(chart).getByText("R$ 1.201,17")).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(dec);
    expect(navigate).toHaveBeenCalledWith({ to: expect.stringContaining("/invoices/2026/12") });
    expect(text(chart)).toContain("toque numa barra para ver");
  });

  it("média por categoria: maior primeiro, o que compõe cada uma e o toque leva ao filtro", async () => {
    mount();
    const group = await screen.findByRole("region", { name: /Média por categoria · jun a nov/ });
    const rows = rowsOf(group);
    const values = rows.map((r) => centsOf(r.textContent.match(/R\$ [\d.,]+/)[0]));
    expect(values).toEqual([...values].sort((a, b) => b - a));
    const byName = Object.fromEntries(rows.map((r) => [r.querySelector("span span")?.textContent, text(r)]));
    expect(byName["Compras pessoais"]).toContain("parcelas");
    expect(byName.Moradia).toContain("parcelas");
    expect(byName.Trabalho).toContain("assinaturas");
    fireEvent.click(rows.find((r) => text(r).startsWith("Trabalho")));
    expect(screen.getByRole("button", { name: "Assinaturas · 5" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("lista de assinaturas: maior por ano primeiro, detalhe de cada situação, data sob o valor e o rodapé", async () => {
    mount();
    const group = await screen.findByRole("region", { name: "Assinaturas neste cartão · 5" });
    expect(text(group)).toContain("R$ 238,10/mês");
    expect(rowsOf(group).map((r) => text(r).replace("›", "").trim())).toEqual([
      "ChatGPTtodo mês · próxima 05/12R$ 99,5005/12",
      "Netflixtodo mês · era R$ 44,90R$ 59,9005/12",
      "Academiatodo mês · uso poucoR$ 43,8005/12",
      "Spotifytodo mês · próxima 05/12R$ 34,9005/12",
      "Duolingoanual · renova 12/12R$ 199,0012/12",
    ]);
    expect(text(screen.getByTestId("subscriptions-footer"))).toBe("Só as cobradas neste cartão. Ver todas as recorrências (+2 em outras contas)");
  });

  it("lista de parcelas: termina antes primeiro, detalhe, valor, falta, e o controle de ordem troca a ordem", async () => {
    mount();
    const group = await screen.findByRole("region", { name: "Parcelas neste cartão · 2" });
    const rows = rowsOf(group);
    expect(text(rows[0])).toContain("Notebook Dell");
    expect(text(rows[0])).toContain("compra 17/09/26 · 3/10 · termina jun/27");
    expect(text(rows[0])).toContain("R$ 489,90");
    expect(text(rows[0])).toContain("falta R$ 3.429,30");
    expect(text(rows[1])).toContain("falta R$ 2.193,32");
    expect(rows[0].querySelector("[role=progressbar]").getAttribute("aria-valuenow")).toBe("30");
    fireEvent.click(within(group).getByRole("button", { name: "termina antes ▾" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Progresso" }));
    expect(text(rowsOf(group)[0])).toContain("Geladeira Brastemp");
    expect(within(group).getByRole("button", { name: "progresso ▾" })).toBeTruthy();
  });

  it("alvos de toque: nenhum controle da aba abaixo de 44", async () => {
    mount();
    await screen.findByText("Parcelas neste cartão · 2");
    expect(smallTouchTargets(screen.getByTestId("commitments-tab"))).toEqual([]);
  });

  it("não desenha o desktop (tabela, Escada, 'Ordenar por')", async () => {
    mount();
    await screen.findByText("Parcelas neste cartão · 2");
    expect(screen.queryByTestId("subscriptions-scroll")).toBeNull();
    expect(screen.queryByRole("group", { name: "Ver como" })).toBeNull();
  });

  it("sem dado de assinaturas, o comprometimento mostra '—' e nunca 0 (erro ≠ vazio)", async () => {
    mount({ routes: { recurring: () => ({ status: 500, data: {} }) } });
    await screen.findByText("Parcelas neste cartão · 2");
    const summary = screen.getByRole("region", { name: "Resumo" });
    const ratio = [...summary.querySelectorAll("[data-row]")].find((r) => text(r).startsWith("Comprometimento mensal"));
    expect(text(ratio)).toContain("—");
    expect(text(ratio)).not.toMatch(/0,0%|0%/);
    expect(document.body.textContent).not.toContain("R$ 0,00");
    expect(await screen.findAllByText("Não foi possível carregar as assinaturas.")).toHaveLength(1);
  });
});

describe("Revisão r1: quebra, rótulos vizinhos, moeda", () => {
  it("a meta do aviso quebra de linha (sem nowrap) e o selo fica fora da área do texto; nada de dinheiro cortado", async () => {
    mount();
    const group = await screen.findByRole("region", { name: "Merece atenção · 5" });
    const meta = within(group).getByText(/última R\$ 29,90 em ago/);
    expect(meta.style.whiteSpace).not.toBe("nowrap");
    expect(meta.style.textOverflow).not.toBe("ellipsis");
    const pill = within(group).getByText("Parou de cobrar?");
    expect(meta.contains(pill)).toBe(false);
    expect(meta.closest("[data-row]").firstElementChild.contains(pill)).toBe(false);
    const subs = await screen.findByRole("region", { name: "Assinaturas neste cartão · 5" });
    for (const el of within(subs).getAllByText(/^(todo mês|anual) · /)) expect(el.style.whiteSpace).not.toBe("nowrap");
  });

  it("os títulos do Resumo quebram a linha (não são cortados) e o valor da direita não encolhe", async () => {
    mount();
    const title = await screen.findByText("Você gasta em assinaturas");
    expect(title.style.whiteSpace).toBe("normal");
    expect(screen.getByText("Comprometimento mensal").style.whiteSpace).toBe("normal");
    expect(within(screen.getByRole("region", { name: "Resumo" })).getByText("R$ 238,10/mês").style.whiteSpace).toBe("nowrap");
  });

  it("rótulos de mês: o da atual fica, e nunca duas colunas vizinhas têm rótulo (a seguinte não cola)", async () => {
    mount();
    const chart = await screen.findByTestId("commitments-chart");
    const labels = within(chart).getAllByTestId("bar-month").map((el) => el.textContent);
    expect(labels[5]).toBe("nov");
    expect(labels[6]).toBe("");
    for (let i = 1; i < labels.length; i += 1) expect(Boolean(labels[i]) && Boolean(labels[i - 1])).toBe(false);
    expect(labels[0]).toBe("jun");
  });

  it("labelledBars: atual e seguinte lado a lado → só a atual; o próximo a cada 3", () => {
    const bars = Array.from({ length: 12 }, () => ({}));
    expect([...labelledBars(bars, 5)].sort((a, b) => a - b)).toEqual([0, 3, 5, 9]);
    expect([...labelledBars(bars, 0)].sort((a, b) => a - b)).toEqual([0, 3, 6, 9]);
    expect([...labelledBars(bars, 3)].sort((a, b) => a - b)).toEqual([0, 3, 6, 9]);
  });

  it("cartão em dólar: US$ no topo, no resumo, na lista, nas parcelas e no gráfico; nunca R$", async () => {
    const usd = (m) => ({ ...m, currency: "USD" });
    const by = byInvoiceWire().map((e) => ({ ...e, installments_amount: usd(e.installments_amount), recurring_posted_amount: usd(e.recurring_posted_amount), posted_amount: usd(e.posted_amount), expected_monthly_amount: usd(e.expected_monthly_amount), expected_annual_amount: usd(e.expected_annual_amount), expected_recurring_amount: usd(e.expected_recurring_amount), projected_total: usd(e.projected_total) }));
    mount({ routes: { cards: [cardWire({ currency: "USD" })], future: futureWire({ by_invoice: by }) } });
    expect(text(await screen.findByTestId("forecast-total"))).toBe("US$ 1.201,17");
    const summary = await screen.findByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("US$ 238,10/mês");
    expect(text(summary)).toContain("US$ 1.002,17 do limite de US$ 8.000,00");
    const subs = await screen.findByRole("region", { name: "Assinaturas neste cartão · 5" });
    expect(text(subs)).toContain("US$ 99,50");
    const parc = await screen.findByRole("region", { name: "Parcelas neste cartão · 2" });
    expect(text(parc)).toContain("US$ 489,90");
    expect(text(parc)).toContain("falta US$ 3.429,30");
    for (const bar of within(screen.getByTestId("commitments-chart")).getAllByTestId("commitment-bar")) expect(bar.getAttribute("aria-label")).toMatch(/US\$/);
    expect(document.body.textContent).not.toContain("R$");
    for (const el of document.body.querySelectorAll("[aria-label],[title]")) expect(`${el.getAttribute("aria-label")} ${el.getAttribute("title")}`).not.toContain("R$");
  });
});
void ok;
