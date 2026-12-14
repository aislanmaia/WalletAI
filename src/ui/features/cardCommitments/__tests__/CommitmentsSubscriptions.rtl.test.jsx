// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import contrato from "../../../../api/__fixtures__/recurring_charges.example.json";
import { ALERTS, ITEMS, ORG, PUB, TODAY_DATE, fail, money, ok, recurringWire, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

function mount({ routes = routesFor(), props = {} } = {}) {
  http = installHttp(routes);
  const navigate = vi.fn();
  render(<CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={navigate} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />);
  return { navigate };
}
const text = (el) => el.textContent.replace(/ /g, " ");
const R = (amount) => ({ amount: Number(amount).toFixed(2), currency: "BRL" });

/** A stateful double of the recurring-charges API: the real mutations change what the next GET says. */
function statefulApi() {
  const state = { dismissed: new Set(), lowUsage: new Set(["academia"]), acked: new Set(), failNext: false, writes: [], orgs: [] };
  const wire = () => {
    const items = Object.values(ITEMS).filter((i) => !state.dismissed.has(i.key)).map((i) => ({ ...i, is_low_usage: state.lowUsage.has(i.key) }));
    const monthly = items.filter((i) => i.cadence === "monthly").reduce((s, i) => s + Number(i.current_amount.amount), 0);
    const yearly = items.reduce((s, i) => s + Number(i.yearly_amount.amount), 0);
    const alerts = ALERTS.filter((a) => !state.acked.has(a.id) && !state.dismissed.has(a.item_key) && !(a.type === "low_usage" && !state.lowUsage.has(a.item_key)));
    return recurringWire({ items, alerts, monthly_total: R(monthly), yearly_total: R(yearly) });
  };
  const write = (call, apply) => {
    state.writes.push(`${call.method} ${call.path}${call.data ? ` ${JSON.stringify(call.data)}` : ""}`);
    state.orgs.push(call.params.organization_id);
    if (call.params.organization_id !== ORG) return fail(422);
    if (state.failNext) { state.failNext = false; return fail(500); }
    apply();
    return ok({});
  };
  const extra = [
    { method: "PATCH", match: /\/recurring-charges\/([^/]+)$/, reply: (call) => write(call, () => {
      const key = decodeURIComponent(call.path.split("/").pop());
      if ("dismissed" in call.data) (call.data.dismissed ? state.dismissed.add(key) : state.dismissed.delete(key));
      if ("is_low_usage" in call.data) (call.data.is_low_usage ? state.lowUsage.add(key) : state.lowUsage.delete(key));
    }) },
    { method: "POST", match: /\/alerts\/([^/]+)\/ack$/, reply: (call) => write(call, () => state.acked.add(decodeURIComponent(call.path.split("/").slice(-2)[0]))) },
    { method: "DELETE", match: /\/alerts\/([^/]+)\/ack$/, reply: (call) => write(call, () => state.acked.delete(decodeURIComponent(call.path.split("/").slice(-2)[0]))) },
  ];
  return { state, routes: () => routesFor({ recurring: () => ok(wire()), extra }) };
}
const attention = async () => { await waitFor(() => expect(within(screen.getByTestId("attention-section")).getAllByTestId("alert-card").length).toBeGreaterThan(0)); return screen.getByTestId("attention-section"); };
const subscriptions = async () => { const section = await screen.findByTestId("subscriptions-section"); await within(section).findAllByTestId("subscription-row"); return section; };
const alertCard = (name) => within(screen.getByTestId("attention-section")).getAllByTestId("alert-card").find((c) => text(c).includes(name));
const rowOf = (name) => within(screen.getByTestId("subscriptions-section")).getAllByTestId("subscription-row").find((r) => text(within(r).getByTestId("subscription-name")) === name);

describe("Merece atenção (CP.19–CP.34, N55)", () => {
  it("na ordem N55: subiu, nova, renova, uso pouco, parou", async () => {
    mount();
    const section = await attention();
    expect(text(within(section).getByRole("heading", { level: 2 }))).toBe("Merece atenção · 5");
    const names = within(section).getAllByTestId("alert-card").map((c) => text(within(c).getByTestId("alert-head")));
    expect(names).toEqual(["Subiu +R$ 15,00Netflix", "Nova assinaturaSpotify", "Renova em 15 diasDuolingo", "Uso poucoAcademia", "Parou de cobrar?Hulu"]);
  });

  it("formato real do backend: aviso com item null (só o 'parou' traz o item) usa items[item_key] e aparece", async () => {
    const wire = structuredClone(contrato);
    expect(wire.alerts.filter((a) => a.item === null).length).toBeGreaterThan(0);
    mount({ routes: routesFor({ recurring: () => ok(wire) }) });
    const section = await attention();
    expect(text(within(section).getByRole("heading", { level: 2 }))).toBe("Merece atenção · 4");
    const heads = within(section).getAllByTestId("alert-card").map((c) => text(within(c).getByTestId("alert-head")));
    expect(heads).toEqual(["Subiu +R$ 15,00Netflix", "Renova em 15 diasDuolingo", "Uso poucoAcademia", "Parou de cobrar?Hulu"]);
  });

  it("os textos de cada tipo, com valores e datas do dado", async () => {
    mount();
    await attention();
    expect(text(alertCard("Netflix"))).toContain("Passou de R$ 44,90 para R$ 59,90 na fatura de novembro: +R$ 15,00/mês, +R$ 180,00 por ano.");
    expect(text(alertCard("Spotify"))).toContain("R$ 34,90 em set, out e nov, sempre perto do dia 12. Já somada nos totais acima.");
    expect(text(alertCard("Duolingo"))).toContain("R$ 199,00 em 12/12, na fatura de dezembro. Se não quiser renovar, cancele antes dessa data.");
    expect(text(alertCard("Academia"))).toContain("R$ 43,80/mês, marcada por você como uso pouco. Cancelar libera R$ 525,60 por ano.");
    expect(text(alertCard("Hulu"))).toContain("Última cobrança de R$ 29,90 na fatura de agosto. Não apareceu nas faturas de setembro e outubro. Se você cancelou, está tudo certo.");
  });

  it("assinatura nova com várias compras por mês: os meses são os das faturas (out, nov e dez), não o das 3 últimas compras", async () => {
    // Real shape (iFood): 4 purchases a month (days 27, 21, 15, 9), newest first; the API sends the 3 invoices.
    const days = [27, 21, 15, 9];
    // The history months (nov, out, set) DIFFER from the alert's invoices (out, nov, dez): reading the history instead of `invoices` fails the test.
    const history = [11, 10, 9].flatMap((m) => days.map((d, i) => ({ invoice: { year: 2026, month: m }, date: `2026-${m}-${d}`, amount: money(44.85), transaction_id: 5000 + m * 10 + i })));
    const ifood = { ...ITEMS.spotify, key: "ifood", name: "iFood", current_amount: money(179.4), history };
    const alerts = [{ id: "new:ifood:x", type: "new", item_key: "ifood", name: "iFood", amount: money(179.4), previous_amount: null, yearly_impact: null, due_in_days: null, invoices: [10, 11, 12].map((month) => ({ year: 2026, month })), item: ifood }];
    mount({ routes: routesFor({ recurring: () => ok(recurringWire({ items: [ifood], alerts })) }) });
    await attention();
    expect(text(alertCard("iFood"))).toContain("R$ 179,40 em out, nov e dez, sempre perto do dia 27.");
  });

  it("assinatura nova sem `invoices` no aviso: usa os meses distintos do histórico, nunca o mesmo mês repetido", async () => {
    const days = [27, 21, 15, 9];
    const history = [12, 11, 10, 9].flatMap((m) => days.map((d, i) => ({ invoice: { year: 2026, month: m }, date: `2026-${m}-${String(d).padStart(2, "0")}`, amount: money(44.85), transaction_id: 6000 + m * 10 + i })));
    const ifood = { ...ITEMS.spotify, key: "ifood", name: "iFood", current_amount: money(179.4), history };
    const alerts = [{ id: "new:ifood:x", type: "new", item_key: "ifood", name: "iFood", amount: money(179.4), previous_amount: null, yearly_impact: null, due_in_days: null, invoices: [], item: ifood }];
    mount({ routes: routesFor({ recurring: () => ok(recurringWire({ items: [ifood], alerts })) }) });
    await attention();
    expect(text(alertCard("iFood"))).toContain("R$ 179,40 em out, nov e dez, sempre perto do dia 27.");
  });

  it("botões por tipo (CP.33): stopped só 'Entendi'; renova só 'Entendi'; nova 'Entendi' e 'Não é assinatura'", async () => {
    mount();
    await attention();
    const buttons = (name) => within(alertCard(name)).getAllByRole("button").map((b) => b.textContent);
    expect(buttons("Netflix")).toEqual(["Ver histórico de preço", "Entendi"]);
    expect(buttons("Spotify")).toEqual(["Entendi", "Não é assinatura"]);
    expect(buttons("Duolingo")).toEqual(["Entendi"]);
    expect(buttons("Academia")).toEqual(["Ver assinatura", "Continuo usando"]);
    expect(buttons("Hulu")).toEqual(["Entendi"]);
  });

  it("só mostra 5 e 'Ver todos (7)' mostra os demais na mesma ordem; o link some", async () => {
    const extra = ["a", "b"].map((k, i) => ({ ...ALERTS[4], id: `price_increase:${k}`, name: `Extra ${k}`, item_key: k, yearly_impact: money(10 + i), item: { ...ITEMS.netflix, key: k, name: `Extra ${k}` } }));
    mount({ routes: routesFor({ recurring: recurringWire({ alerts: [...ALERTS, ...extra] }) }) });
    const section = await attention();
    expect(within(section).getAllByTestId("alert-card")).toHaveLength(5);
    fireEvent.click(within(section).getByRole("button", { name: "Ver todos (7)" }));
    expect(within(section).getAllByTestId("alert-card")).toHaveLength(7);
    expect(within(section).queryByRole("button", { name: /Ver todos/ })).toBeNull();
  });

  it("sem avisos o bloco some; com erro de assinaturas nunca diz 'nenhum aviso'", async () => {
    mount({ routes: routesFor({ recurring: recurringWire({ alerts: [] }) }) });
    await subscriptions();
    expect(screen.queryByTestId("attention-section")).toBeNull();
    cleanup(); http.uninstall(); clearRequestMemory();
    mount({ routes: routesFor({ recurring: () => fail(500) }) });
    expect(await screen.findAllByText("Não foi possível carregar os avisos.")).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/nenhum aviso|Nenhum aviso/);
  });

  it("o filtro Parcelas esconde os avisos (todos são de assinatura); Assinaturas mostra", async () => {
    mount();
    await attention();
    fireEvent.click(screen.getByRole("button", { name: "Parcelas · 2" }));
    expect(screen.queryByTestId("attention-section")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Assinaturas · 5" }));
    expect(screen.getByTestId("attention-section")).toBeInTheDocument();
  });
});

describe("Ações de aviso: gravam e o Desfazer volta (S §6)", () => {
  it("'Entendi' manda o POST, o aviso só sai depois da resposta e 'Aviso dispensado · Desfazer' o traz de volta (DELETE)", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    fireEvent.click(within(alertCard("Duolingo")).getByRole("button", { name: "Entendi" }));
    await waitFor(() => expect(within(screen.getByTestId("attention-section")).queryByText(/Renova em 15 dias/)).toBeNull());
    expect(api.state.writes).toEqual([expect.stringMatching(/^POST .*\/alerts\/renews_soon%3Aduolingo%3Ax\/ack$|^POST .*\/alerts\/renews_soon:duolingo:x\/ack$/)]);
    expect(screen.getByText("Aviso dispensado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(await within(screen.getByTestId("attention-section")).findByText(/Renova em 15 dias/)).toBeInTheDocument();
    expect(api.state.writes[1]).toMatch(/^DELETE /);
  });

  it("'Não é assinatura' tira da tabela, do total e dos avisos; o Desfazer devolve tudo", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    expect(text(screen.getByTestId("spend-column"))).toContain("R$ 238,10/mês");
    fireEvent.click(within(alertCard("Spotify")).getByRole("button", { name: "Não é assinatura" }));
    await waitFor(() => expect(rowOf("Spotify")).toBeUndefined());
    expect(api.state.writes[0]).toMatch(/^PATCH .*\/recurring-charges\/spotify \{"dismissed":true\}$/);
    expect(text(screen.getByTestId("spend-column"))).toContain("R$ 203,20/mês");
    expect(screen.getByText("Spotify saiu das assinaturas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(rowOf("Spotify")).toBeTruthy());
    expect(api.state.writes[1]).toMatch(/\{"dismissed":false\}$/);
    expect(text(screen.getByTestId("spend-column"))).toContain("R$ 238,10/mês");
  });

  it("'Continuo usando' grava is_low_usage:false e o aviso some", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    fireEvent.click(within(alertCard("Academia")).getByRole("button", { name: "Continuo usando" }));
    await waitFor(() => expect(within(screen.getByTestId("attention-section")).queryByText(/marcada por você como uso pouco/)).toBeNull());
    expect(api.state.writes[0]).toMatch(/\/recurring-charges\/academia \{"is_low_usage":false\}$/);
  });

  it("toda escrita (PATCH, POST e DELETE do ack) leva a organização; sem ela o dublê responde 422 e a tela avisa", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    fireEvent.click(within(alertCard("Duolingo")).getByRole("button", { name: "Entendi" }));
    await waitFor(() => expect(api.state.writes).toHaveLength(1));
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.state.writes).toHaveLength(2));
    fireEvent.click(within(alertCard("Spotify")).getByRole("button", { name: "Não é assinatura" }));
    await waitFor(() => expect(api.state.writes).toHaveLength(3));
    fireEvent.click(within(alertCard("Academia")).getByRole("button", { name: "Continuo usando" }));
    await waitFor(() => expect(api.state.writes).toHaveLength(4));
    expect(api.state.writes.map((w) => w.split(" ")[0])).toEqual(["POST", "DELETE", "PATCH", "PATCH"]);
    expect(api.state.orgs).toEqual([ORG, ORG, ORG, ORG]);
    expect(screen.queryByText("Não foi possível salvar")).toBeNull();
  });

  it("erro ao gravar: aviso 'Não foi possível salvar', a linha fica como estava e nada é recarregado", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    const loads = http.count(/recurring-charges$/);
    api.state.failNext = true;
    fireEvent.click(within(alertCard("Duolingo")).getByRole("button", { name: "Entendi" }));
    expect(await screen.findByText("Não foi possível salvar")).toBeInTheDocument();
    expect(alertCard("Duolingo")).toBeTruthy();
    expect(http.count(/recurring-charges$/)).toBe(loads);
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("o botão fica em espera durante o pedido e um 2º clique não faz outro", async () => {
    const api = statefulApi();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const routes = [{ method: "POST", match: /\/ack$/, reply: async (call) => { await gate; api.state.acked.add(decodeURIComponent(call.path.split("/").slice(-2)[0])); return ok({}); } }, ...api.routes()];
    mount({ routes });
    await attention();
    const button = within(alertCard("Duolingo")).getByRole("button", { name: "Entendi" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(1);
    release();
    await waitFor(() => expect(within(screen.getByTestId("attention-section")).queryByText(/Renova em 15 dias/)).toBeNull());
  });
});

describe("Tabela de assinaturas (CP.46–CP.62)", () => {
  it("linha: nome, categoria, cadência, valor, 'era', próxima cobrança, por ano; 'Renova em 15 dias' no lugar do 'era' (anual ≤ 30 dias)", async () => {
    mount();
    const section = await subscriptions();
    expect(text(within(section).getByRole("heading", { level: 2 }))).toBe("Assinaturas neste cartão · 5");
    const netflix = rowOf("Netflix");
    expect(text(netflix)).toContain("Lazer");
    expect(text(netflix)).toContain("todo mês");
    expect(text(netflix)).toContain("R$ 59,90");
    expect(text(netflix)).toContain("era R$ 44,90");
    expect(text(netflix)).toContain("05/12");
    expect(text(netflix)).toContain("R$ 718,80");
    const duolingo = rowOf("Duolingo");
    expect(text(duolingo)).toContain("plano anual");
    expect(text(duolingo)).toContain("Renova em 15 dias");
    expect(text(duolingo)).not.toContain("era R$");
  });

  it("padrão: maior valor por ano primeiro; 'Próxima cobrança' reordena (e volta)", async () => {
    mount();
    const section = await subscriptions();
    const order = () => within(section).getAllByTestId("subscription-name").map((e) => text(e));
    expect(order()).toEqual(["ChatGPT", "Netflix", "Academia", "Spotify", "Duolingo"]);
    fireEvent.click(within(section).getByRole("button", { name: "Próxima cobrança" }));
    expect(order()).toEqual(["ChatGPT", "Netflix", "Academia", "Spotify", "Duolingo"]);
    fireEvent.click(within(section).getByRole("button", { name: "Por ano" }));
    expect(order()[0]).toBe("ChatGPT");
  });

  it("'Próxima cobrança' põe a mais cedo primeiro", async () => {
    const items = [{ ...ITEMS.chatgpt, next_charge: { date: "2026-12-20", invoice: { year: 2026, month: 12 } } }, { ...ITEMS.netflix, next_charge: { date: "2026-12-03", invoice: { year: 2026, month: 12 } } }, ITEMS.academia];
    mount({ routes: routesFor({ recurring: recurringWire({ items, alerts: [] }) }) });
    const section = await subscriptions();
    fireEvent.click(within(section).getByRole("button", { name: "Próxima cobrança" }));
    expect(within(section).getAllByTestId("subscription-name").map((e) => text(e))).toEqual(["Netflix", "Academia", "ChatGPT"]);
  });

  it("'Uso pouco' grava na hora (PATCH), fica desabilitada até a resposta e reflete o dado", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await subscriptions();
    const box = within(rowOf("Spotify")).getByRole("checkbox", { name: /Uso pouco/ });
    expect(box).not.toBeChecked();
    expect(within(rowOf("Academia")).getByRole("checkbox", { name: /Uso pouco/ })).toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(api.state.writes).toHaveLength(1));
    expect(api.state.writes[0]).toMatch(/\/recurring-charges\/spotify \{"is_low_usage":true\}$/);
    await waitFor(() => expect(within(rowOf("Spotify")).getByRole("checkbox", { name: /Uso pouco/ })).toBeChecked());
  });

  it("'Uso pouco' com erro: volta desmarcada e avisa", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await subscriptions();
    api.state.failNext = true;
    fireEvent.click(within(rowOf("Spotify")).getByRole("checkbox", { name: /Uso pouco/ }));
    expect(await screen.findByText("Não foi possível salvar")).toBeInTheDocument();
    expect(within(rowOf("Spotify")).getByRole("checkbox", { name: /Uso pouco/ })).not.toBeChecked();
  });

  it("⋯ da linha: 'Ver cobranças' leva ao Extrato pela descrição, 'Não é assinatura' tira com Desfazer", async () => {
    const api = statefulApi();
    const { navigate } = mount({ routes: api.routes() });
    await subscriptions();
    fireEvent.click(within(rowOf("Spotify")).getByRole("button", { name: "Mais ações: ver cobranças, não é assinatura" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver cobranças" }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: `/cards/${PUB}/transactions`, search: expect.objectContaining({ fc_q: "Spotify" }) }));
    fireEvent.click(within(rowOf("Spotify")).getByRole("button", { name: "Mais ações: ver cobranças, não é assinatura" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Não é assinatura" }));
    expect(await screen.findByText("Spotify saiu das assinaturas")).toBeInTheDocument();
  });

  it("rodapé: 'Ver todas as recorrências (+2 em outras contas)'; com 0 sem o parêntese", async () => {
    const { navigate } = mount();
    const section = await subscriptions();
    const footer = within(section).getByTestId("subscriptions-footer");
    expect(text(footer)).toBe("Só as cobradas neste cartão. Ver todas as recorrências (+2 em outras contas)");
    fireEvent.click(within(footer).getByRole("button", { name: /Ver todas as recorrências/ }));
    expect(navigate).toHaveBeenCalledWith({ to: "/recurring" });
    cleanup(); http.uninstall(); clearRequestMemory();
    mount({ routes: routesFor({ recurring: recurringWire({ other_accounts_count: 0 }) }) });
    expect(text(await screen.findByTestId("subscriptions-footer"))).toBe("Só as cobradas neste cartão. Ver todas as recorrências");
  });

  it("a tabela rola de lado dentro do quadro (não quebra a página)", async () => {
    mount();
    const scroller = await screen.findByTestId("subscriptions-scroll");
    expect(scroller.style.overflowX).toBe("auto");
  });

  it("erro das assinaturas: 'Não foi possível carregar as assinaturas.' com 'Tentar de novo' que refaz só esse pedido", async () => {
    let fails = true;
    mount({ routes: routesFor({ recurring: () => (fails ? fail(500) : ok(recurringWire())) }) });
    const section = await screen.findByTestId("subscriptions-section");
    await waitFor(() => expect(text(section)).toContain("Não foi possível carregar as assinaturas."));
    const history = http.count(/invoices\/history$/);
    fails = false;
    fireEvent.click(within(section).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(screen.getByTestId("subscriptions-section")).getAllByTestId("subscription-row")).toHaveLength(5));
    expect(http.count(/invoices\/history$/)).toBe(history);
  });
});

describe("Detalhe da assinatura no computador (CC.36 numa gaveta)", () => {
  it("'Ver histórico de preço' abre a gaveta com subtítulo, números, caixa de aumento e últimas cobranças", async () => {
    mount();
    await attention();
    fireEvent.click(within(alertCard("Netflix")).getByRole("button", { name: "Ver histórico de preço" }));
    const drawer = await screen.findByRole("dialog", { name: "Netflix" });
    expect(text(drawer)).toContain("Todo mês, dia 5 · há 10 meses, desde jan/26 · Lazer");
    expect(text(drawer)).toContain("Por mêsR$ 59,90");
    expect(text(drawer)).toContain("Por anoR$ 718,80");
    expect(text(drawer)).toContain("Próxima05/12");
    expect(text(drawer)).toContain("Subiu R$ 15,00 na fatura de novembro (+33,4%). Por ano, isso dá R$ 180,00 a mais.");
    expect(text(drawer)).toContain("Não apaga lançamento nem cancela na Netflix. Tem Desfazer.");
    const rows = within(drawer).getAllByTestId("charge-row").map((r) => text(r));
    expect(rows).toEqual(["fatura de novembroR$ 59,90+R$ 15,00", "fatura de outubroR$ 44,90", "fatura de setembroR$ 44,90"]);
  });

  it("o interruptor 'Uso pouco' do detalhe grava na hora; 'Não é assinatura' grava e fecha com Desfazer", async () => {
    const api = statefulApi();
    mount({ routes: api.routes() });
    await attention();
    fireEvent.click(within(alertCard("Academia")).getByRole("button", { name: "Ver assinatura" }));
    const drawer = await screen.findByRole("dialog", { name: "Academia" });
    const sw = within(drawer).getByRole("switch", { name: /Uso pouco/ });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    await waitFor(() => expect(api.state.writes[0]).toMatch(/\/recurring-charges\/academia \{"is_low_usage":false\}$/));
    fireEvent.click(within(drawer).getByRole("button", { name: "Não é assinatura" }));
    expect(await screen.findByText("Academia saiu das assinaturas")).toBeInTheDocument();
  });
});
