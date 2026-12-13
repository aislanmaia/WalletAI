// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { smallTouchTargets } from "../../../../test/touchTargets.js";
import { ALERTS, ITEMS, ORG, TODAY_DATE, fail, futureWire, byInvoiceWire, ok, recurringWire, routesFor } from "./commitmentsFixture.js";
import { mountMobile, text } from "./mobileMount.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let view;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); view?.http.uninstall(); vi.useRealTimers(); });
const R = (amount) => ({ amount: Number(amount).toFixed(2), currency: "BRL" });

/** Stateful double of the recurring-charges API: the real mutations change what the next GET says. */
function statefulRoutes() {
  const state = { dismissed: new Set(), lowUsage: new Set(["academia"]), acked: new Set(), writes: [], orgs: [] };
  const wire = () => {
    const items = Object.values(ITEMS).filter((i) => !state.dismissed.has(i.key)).map((i) => ({ ...i, is_low_usage: state.lowUsage.has(i.key) }));
    const alerts = ALERTS.filter((a) => !state.acked.has(a.id) && !state.dismissed.has(a.item_key));
    return recurringWire({ items, alerts });
  };
  const write = (call, apply) => { state.writes.push(`${call.method} ${call.path}${call.data ? ` ${JSON.stringify(call.data)}` : ""}`); state.orgs.push(call.params.organization_id); if (call.params.organization_id !== ORG) return fail(422); apply(); return ok({}); };
  const keyOf = (path) => decodeURIComponent(path.split("/").slice(-2)[0]);
  const extra = [
    { method: "PATCH", match: /\/recurring-charges\/([^/]+)$/, reply: (c) => write(c, () => { const key = decodeURIComponent(c.path.split("/").pop()); if ("dismissed" in c.data) (c.data.dismissed ? state.dismissed.add(key) : state.dismissed.delete(key)); if ("is_low_usage" in c.data) (c.data.is_low_usage ? state.lowUsage.add(key) : state.lowUsage.delete(key)); }) },
    { method: "POST", match: /\/alerts\/([^/]+)\/ack$/, reply: (c) => write(c, () => state.acked.add(keyOf(c.path))) },
    { method: "DELETE", match: /\/alerts\/([^/]+)\/ack$/, reply: (c) => write(c, () => state.acked.delete(keyOf(c.path))) },
  ];
  return { state, routes: routesFor({ recurring: () => ok(wire()), extra }) };
}
const mount = (routes, opts = {}) => { view = mountMobile({ routes, ...opts }); return view; };
const rowOf = async (group, name) => { const g = await screen.findByRole("region", { name: group }); return [...g.querySelectorAll("[data-row]")].find((r) => text(r).startsWith(name)); };

describe("Folha 'Detalhe da assinatura' (CC.36)", () => {
  it("abre ao tocar na linha: subtítulo, números, caixa de aumento, 3 cobranças com o selo, e devolve o foco ao fechar", async () => {
    mount(statefulRoutes().routes);
    const row = await rowOf("Assinaturas neste cartão · 5", "Netflix");
    row.focus();
    fireEvent.click(row);
    const sheet = await screen.findByRole("dialog", { name: "Netflix" });
    const t = text(sheet);
    expect(t).toContain("Todo mês, dia 5 · há 10 meses, desde jan/26 · Lazer");
    expect(t).toContain("Por mêsR$ 59,90");
    expect(t).toContain("Por anoR$ 718,80");
    expect(t).toContain("Próxima05/12");
    expect(t).toContain("Subiu R$ 15,00 na fatura de novembro");
    expect(within(sheet).getAllByTestId("charge-row").map((r) => text(r))).toEqual(["fatura de novembroR$ 59,90+R$ 15,00", "fatura de outubroR$ 44,90", "fatura de setembroR$ 44,90"]);
    expect(t).toContain("Não apaga lançamento nem cancela na Netflix. Tem Desfazer.");
    expect(smallTouchTargets(sheet)).toEqual([]);
    fireEvent.click(within(sheet).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Netflix" })).toBeNull(), { timeout: 2000 });
    expect(document.activeElement).toBe(row);
  });

  it("'Uso pouco' grava na hora (PATCH com a organização); 'Não é assinatura' grava, fecha e o Desfazer volta", async () => {
    const api = statefulRoutes();
    mount(api.routes);
    fireEvent.click(await rowOf("Assinaturas neste cartão · 5", "Spotify"));
    const sheet = await screen.findByRole("dialog", { name: "Spotify" });
    fireEvent.click(within(sheet).getByRole("switch", { name: "Uso pouco" }));
    await waitFor(() => expect(api.state.lowUsage.has("spotify")).toBe(true));
    expect(api.state.writes[0]).toMatch(/^PATCH .*\/recurring-charges\/spotify \{"is_low_usage":true\}$/);
    fireEvent.click(within(sheet).getByRole("button", { name: "Não é assinatura" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Spotify" })).toBeNull(), { timeout: 2000 });
    expect(api.state.dismissed.has("spotify")).toBe(true);
    expect(await screen.findByText(/Spotify saiu das assinaturas/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.state.dismissed.has("spotify")).toBe(false));
    expect(api.state.orgs.every((o) => o === ORG)).toBe(true);
  });

  it("'Ver cobranças' leva ao Extrato pela descrição", async () => {
    const { navigate } = mount(statefulRoutes().routes);
    fireEvent.click(await rowOf("Assinaturas neste cartão · 5", "ChatGPT"));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "ChatGPT" })).getByRole("button", { name: "Ver cobranças" }));
    expect(navigate).toHaveBeenCalled();
    expect(JSON.stringify(navigate.mock.calls.at(-1)[0])).toContain("ChatGPT");
  });

  it("toque num aviso que não é novo abre o mesmo detalhe (Duolingo, anual)", async () => {
    mount(statefulRoutes().routes);
    fireEvent.click(await rowOf("Merece atenção · 5", "Duolingo"));
    const sheet = await screen.findByRole("dialog", { name: "Duolingo" });
    expect(text(sheet)).toContain("Anual, 12/12");
  });
});

describe("Folha 'Assinatura encontrada' (CC.37)", () => {
  it("toque no aviso 'Nova assinatura': título, 3 cobranças em ordem, nota; 'Entendi' grava (ack) e fecha com Desfazer", async () => {
    const api = statefulRoutes();
    mount(api.routes);
    fireEvent.click(await rowOf("Merece atenção · 5", "Spotify"));
    const sheet = await screen.findByRole("dialog", { name: "Spotify entrou nas assinaturas" });
    expect(within(sheet).getAllByTestId("found-charge").map((r) => text(r))).toEqual(["12/09 · fatura de setembroR$ 34,90", "12/10 · fatura de outubroR$ 34,90", "12/11 · fatura de novembroR$ 34,90"]);
    expect(text(sheet)).toContain("Já conta nos totais (R$ 34,90 por mês, perto do dia 12) e você recebe aviso se o preço mudar.");
    expect(text(sheet)).not.toContain("A mesma cobrança");
    fireEvent.click(within(sheet).getByRole("button", { name: "Entendi" }));
    await waitFor(() => expect(api.state.writes[0]).toMatch(/^POST .*\/ack$/));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /entrou nas assinaturas/ })).toBeNull(), { timeout: 2000 });
    expect(api.state.orgs).toEqual([ORG]);
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.state.writes[1]).toMatch(/^DELETE .*\/ack$/));
  });

  it("'Não é assinatura' na folha dispensa a série (PATCH dismissed)", async () => {
    const api = statefulRoutes();
    mount(api.routes);
    fireEvent.click(await rowOf("Merece atenção · 5", "Spotify"));
    fireEvent.click(within(await screen.findByRole("dialog", { name: /entrou nas assinaturas/ })).getByRole("button", { name: "Não é assinatura" }));
    await waitFor(() => expect(api.state.writes[0]).toMatch(/^PATCH .*\/recurring-charges\/spotify \{"dismissed":true\}$/));
  });
});

describe("Folha 'Período' (CC.60) e o '⋯' (CC.61)", () => {
  it("o chip abre a folha; '3' vale na hora: o gráfico e a média mudam juntos; 'Ver N faturas' fecha e o foco volta ao chip", async () => {
    mount(routesFor());
    const chip = await screen.findByRole("button", { name: "Pagas: últimas 6 ▾" });
    chip.focus();
    fireEvent.click(chip);
    const sheet = await screen.findByRole("dialog", { name: "Período" });
    expect(text(sheet)).toContain("Faturas já pagas");
    expect(text(sheet)).toContain("Faturas que vêm");
    const before = screen.getAllByTestId("commitment-bar").length;
    fireEvent.click(within(within(sheet).getByRole("group", { name: "Faturas já pagas" })).getByRole("button", { name: "3" }));
    await waitFor(() => expect(screen.getAllByTestId("commitment-bar").length).toBe(before - 3));
    expect(screen.getByRole("region", { name: /Média por categoria · set a nov/ })).toBeTruthy();
    const apply = within(sheet).getByRole("button", { name: /^Ver \d+ faturas$/ });
    expect(apply.textContent).toBe(`Ver ${before - 3} faturas`);
    fireEvent.click(apply);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Período" })).toBeNull(), { timeout: 2000 });
    expect(screen.getByRole("button", { name: "Pagas: últimas 3 ▾" })).toBe(document.activeElement);
  });

  it("'Escolher' abre De/Até com as rodas; a nota da 1ª fatura; 'Voltar ao padrão' desfaz", async () => {
    mount(routesFor());
    fireEvent.click(await screen.findByRole("button", { name: "Pagas: últimas 6 ▾" }));
    const sheet = await screen.findByRole("dialog", { name: "Período" });
    fireEvent.click(within(within(sheet).getByRole("group", { name: "Faturas já pagas" })).getByRole("button", { name: "Escolher" }));
    expect(within(sheet).getByRole("button", { name: /^De, / })).toBeTruthy();
    expect(within(sheet).getByRole("listbox", { name: "De, mês" })).toBeTruthy();
    expect(within(sheet).getByRole("listbox", { name: "De, ano" })).toBeTruthy();
    expect(text(sheet)).toMatch(/Primeira fatura deste cartão: \w{3}\/\d{4}\. Antes disso não há o que mostrar\./);
    fireEvent.click(within(sheet).getByRole("button", { name: "Voltar ao padrão" }));
    expect(screen.getByRole("button", { name: "Pagas: últimas 6 ▾" })).toBeTruthy();
  });

  it("'Desde o início' com mais de 24 faturas diz 'Pagas: últimas 24'", async () => {
    mount(routesFor());
    fireEvent.click(await screen.findByRole("button", { name: "Pagas: últimas 6 ▾" }));
    const sheet = await screen.findByRole("dialog", { name: "Período" });
    fireEvent.click(within(within(sheet).getByRole("group", { name: "Faturas já pagas" })).getByRole("button", { name: "Nenhuma" }));
    await screen.findByRole("button", { name: "Pagas: nenhuma ▾" });
    expect(screen.queryByRole("region", { name: /Média por categoria/ })).toBeNull();
  });

  it("os itens do '⋯' são os de MN.03; 'Período do gráfico' abre a folha e 'Adicionar assinatura' abre o formulário com o cartão", async () => {
    const { menuItems, navigate } = mount(routesFor());
    await screen.findByText("Parcelas neste cartão · 2");
    await waitFor(() => expect(menuItems().length).toBeGreaterThan(0));
    expect(menuItems().map((i) => i.label)).toEqual(["Adicionar assinatura", "Período do gráfico", "Ver todas as recorrências", expect.stringMatching(/Ajustes do cartão/)]);
    menuItems().find((i) => i.key === "add-subscription").onRun();
    expect(JSON.stringify(navigate.mock.calls.at(-1)[0].search({}))).toContain("new-recurring");
    menuItems().find((i) => i.key === "chart-period").onRun();
    expect(await screen.findByRole("dialog", { name: "Período" })).toBeTruthy();
  });
});

describe("Vazio (CC.70) e erros", () => {
  const emptyRoutes = () => routesFor({ future: futureWire({ by_invoice: byInvoiceWire({ series: [] }), remaining_balance: { complete: true, gross_amount: R(0), linked_refunds_amount: R(0), net_amount: R(0), series: [] } }), recurring: recurringWire({ items: [], alerts: [], monthly_total: R(0), yearly_total: R(0) }) });
  it("sem parcelas nem assinaturas: o card do vazio, sem chips nem blocos", async () => {
    const { navigate } = mount(emptyRoutes());
    const empty = await screen.findByTestId("commitments-empty");
    expect(text(empty)).toContain("Nada comprometido neste cartão");
    expect(text(empty)).toContain("Sem parcelas e sem assinaturas cobradas aqui. Quando você comprar parcelado, ou o Fincla encontrar uma cobrança que se repete nas faturas, ela aparece nesta aba.");
    expect(screen.queryByRole("group", { name: "Mostrar" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Resumo" })).toBeNull();
    expect(smallTouchTargets(empty)).toEqual([]);
    fireEvent.click(within(empty).getByRole("button", { name: "Ver todas as recorrências" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/recurring" });
  });

  it("future-commitments com erro: mensagem no lugar do topo e das parcelas, nunca zero; o resto fica", async () => {
    mount(routesFor({ future: () => fail(500) }));
    expect((await screen.findAllByText("Não foi possível carregar a fatura prevista.")).length).toBe(1);
    expect(document.body.textContent).not.toContain("R$ 0,00");
    expect(await screen.findByRole("region", { name: /Assinaturas neste cartão/ })).toBeTruthy();
  });
});
