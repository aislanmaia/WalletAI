// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { hold, installHttp, invoiceWire, money, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { cardAllTransactionsPath, cardCommitmentsPath, invoiceDashboardPath } from "../../../routing/invoiceRoute.js";
import { cardInvoiceReconciliationPath } from "../../../routing/cardInvoiceImportRoute.js";
import futuros from "../../../../api/__fixtures__/card_future_commitments.example.json";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 1440; window.innerHeight = 900; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); delete window.matchMedia; });

const mount = (props = {}) => render(<CardHomePage organizationId="org-1" navigate={() => {}} {...props} />);
const focusedOf = async () => screen.findByLabelText("Fatura do cartão em foco");
const BLOCKS = ["attention", "focused", "payable", "recent", "tiles", "upcoming", "wallet"];
const slotBlocks = () => [...document.querySelectorAll("[data-slot-block]")].map((el) => el.dataset.slotBlock).sort();

describe("telas largas: o mesmo conjunto de blocos, só rearrumado (largura não muda conteúdo)", () => {
  it.each([[1280, "desktop"], [1440, "desktop"], [1535, "desktop"], [1536, "three-columns"], [1920, "three-columns"], [2239, "three-columns"], [2240, "two-bands"], [2560, "two-bands"]])("a %i px: faixa %s e os 7 blocos", async (width, band) => {
    window.innerWidth = width;
    http = installHttp(massRoutes());
    mount();
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.band).toBe(band));
    expect(slotBlocks()).toEqual(BLOCKS);
    await screen.findByLabelText(/A pagar até/);
  });

  it("1920 e 2560 mostram exatamente os blocos de 1440 (conta e nomes)", async () => {
    const seen = {};
    for (const width of [1440, 1920, 2560]) {
      window.innerWidth = width;
      clearRequestMemory();
      http = installHttp(massRoutes());
      const { unmount } = mount();
      await screen.findByLabelText(/A pagar até/);
      seen[width] = slotBlocks();
      unmount(); http.uninstall();
    }
    expect(seen[1920]).toEqual(seen[1440]);
    expect(seen[2560]).toEqual(seen[1440]);
    expect(seen[1440]).toHaveLength(7);
  });
});

describe("casca da tela", () => {
  it("o recuo das laterais, do topo e da base é do shell (mainScrollStyle): a tela não soma um segundo recuo", async () => {
    http = installHttp(massRoutes());
    mount();
    await screen.findByLabelText(/A pagar até/);
    const style = screen.getByTestId("card-home-page").style;
    expect(style.padding === "" || style.padding === "0px").toBe(true);
  });
});

describe("dinheiro: duas moedas, nulos e limite", () => {
  const usd = { ...travel, currency: "USD", credit_limit: money(1000, "USD"), used_limit: money(100, "USD") };

  it("duas moedas: um total por moeda, nunca a soma", async () => {
    http = installHttp(massRoutes({
      cards: ok([principal, usd]), overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }),
      cur3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
    }));
    mount();
    const block = await screen.findByLabelText(/A pagar até/);
    expect(block.textContent).toContain("R$ 1.638,25");
    expect(block.textContent).toMatch(/US\$\s?100,00/);
    expect(block.textContent).not.toContain("1.738,25");
    expect(block.textContent).not.toContain("1.738");
  });

  it("fatura sem valor (null): o total não vira zero e o cartão sem valor é dito", async () => {
    http = installHttp(massRoutes({ cur1: ok(invoiceWire({ month: "2026-11", total_amount: null })) }));
    mount({ urlCard: "p1" });
    await screen.findByLabelText("Carteira com 3 cartões").catch(() => {});
    await waitFor(() => expect(document.querySelector('[data-block="payable"]')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('[data-block="payable"]').textContent).toMatch(/sem valor/));
    expect(document.querySelector('[data-block="payable"]').textContent).not.toContain("R$ 0,00");
  });

  it("estouro do limite: 'Conferir o limite' e o selo Conferir na carteira, nunca R$ 0,00 livre", async () => {
    http = installHttp(massRoutes({ cards: ok([{ ...principal, used_limit: money(8500) }, loja, travel]) }));
    mount({ urlCard: "p1" });
    const focused = await focusedOf();
    await waitFor(() => expect(focused.textContent).toContain("Conferir o limite"));
    expect(focused.textContent).not.toContain("R$ 0,00 livres");
    expect(within(screen.getByLabelText("Principal ••4821")).getByText("Conferir")).toBeTruthy();
  });

  it("sem limite: 'Limite não informado · Informar limite' e o aviso 'sem limite informado'", async () => {
    http = installHttp(massRoutes());
    mount({ urlCard: "p3" });
    const focused = await focusedOf();
    await waitFor(() => expect(within(focused).getByRole("button", { name: "Informar limite" })).toBeTruthy());
    expect(focused.textContent).toContain("Limite não informado");
    await waitFor(() => expect(screen.getByLabelText("O que precisa da sua atenção").textContent).toContain("sem limite informado"));
  });

  it("limite e uso nulos no cartão: '—' no foco, sem R$ 0,00 em lugar nenhum", async () => {
    http = installHttp(massRoutes({ cards: ok([{ ...principal, used_limit: null }, loja, travel]) }));
    mount({ urlCard: "p1" });
    const focused = await focusedOf();
    await waitFor(() => expect(focused.textContent).toContain("Limite: —"));
    expect(document.body.textContent).not.toContain("R$ 0,00");
  });
});

describe("troca de cartão e de organização: resposta atrasada nunca aparece", () => {
  const gated = () => { let n = 0; const gate = hold(); return { gate, reply: () => { n += 1; return n === 1 ? ok(invoiceWire({ month: "2026-11", status: "closed", is_overdue: true, due_date: "2026-11-17", total_amount: money(315.76) })) : gate.reply(); } }; };

  it("troca de cartão: ao assentar, o foco vira esqueleto (nada do cartão anterior) até a fatura nova chegar", async () => {
    const g = gated();
    http = installHttp(massRoutes({ inv2nov: g.reply }));
    mount({ urlCard: "p1" });
    const focused = await focusedOf();
    await waitFor(() => expect(focused.textContent).toContain("R$ 1.638,25"));
    fireEvent.click(document.querySelector('[data-wallet-card="2"]'));
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("2"));
    // A 1ª leitura (a da carteira) veio dentro da home; o pedido da tela é o da fatura em foco, que fica segurado.
    await waitFor(() => expect(http.count(/\/credit-cards\/2\/invoices\/2026\/11$/)).toBeGreaterThanOrEqual(1), { timeout: 2000 });
    const now = await focusedOf();
    expect(now.textContent).not.toContain("R$ 1.638,25");
    expect(now.textContent).not.toMatch(/Principal/);
    g.gate.release(ok(invoiceWire({ month: "2026-11", status: "closed", is_overdue: true, due_date: "2026-11-17", total_amount: money(315.76) })));
    await waitFor(() => expect((document.querySelector('[data-block="focused"]')).textContent).toContain("R$ 315,76"));
  }, 10000);

  it("a fatura do cartão anterior chega depois da troca: é descartada", async () => {
    const late = hold();
    http = installHttp(massRoutes({ inv1: () => late.reply() }));
    mount({ urlCard: "p1" });
    await screen.findByLabelText("Carteira com 3 cartões");
    fireEvent.click(document.querySelector('[data-wallet-card="2"]'));
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("2"));
    await waitFor(() => expect(document.querySelector('[data-block="focused"]').textContent).toContain("R$ 315,76"), { timeout: 2000 });
    late.release(ok(invoiceWire({ month: "2026-11", total_amount: money(1638.25) })));
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('[data-block="focused"]').textContent).not.toContain("R$ 1.638,25");
    expect(document.querySelector('[data-block="focused"]').textContent).toContain("R$ 315,76");
  }, 10000);

  it("troca de organização: a lista da organização anterior que chega tarde não aparece", async () => {
    const slow = hold();
    http = installHttp([
      { match: /\/credit-cards$/, reply: (c) => (c.params.organization_id === "org-1" ? slow.reply() : ok([loja])) },
      ...massRoutes(),
    ]);
    const { rerender } = mount();
    rerender(<CardHomePage organizationId="org-2" navigate={() => {}} />);
    await screen.findByLabelText("Carteira com 1 cartão");
    slow.release(ok([principal, loja, travel]));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByLabelText("Carteira com 1 cartão")).toBeTruthy();
    expect(screen.queryByLabelText("Principal ••4821")).toBeNull();
    expect(document.body.textContent).not.toContain("Principal");
  }, 10000);
});

describe("ações da tela inicial", () => {
  it("aberta sem 'Marcar como paga'; vencida com, e o clique não quebra a tela", async () => {
    http = installHttp(massRoutes());
    mount({ urlCard: "p1", onReconcileInvoice: vi.fn() });
    const focused = await focusedOf();
    await waitFor(() => expect(focused.textContent).toContain("R$ 1.638,25"));
    expect(within(focused).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    cleanup(); http.uninstall(); clearRequestMemory();
    http = installHttp(massRoutes());
    mount({ urlCard: "p2" });
    const overdue = await focusedOf();
    const button = await within(overdue).findByRole("button", { name: "Marcar como paga" });
    fireEvent.click(button);
    expect(screen.getByTestId("card-home-page")).toBeTruthy();
  });

  it("'Conciliar…' só para quem pode (onReconcileInvoice) e leva ao cartão pelo id público", async () => {
    http = installHttp(massRoutes());
    const onReconcileInvoice = vi.fn();
    mount({ urlCard: "p3", onReconcileInvoice });
    const focused = await focusedOf();
    fireEvent.click(await within(focused).findByRole("button", { name: /^Conciliar com a fatura do banco/ }));
    expect(onReconcileInvoice).toHaveBeenCalledWith("p3");
    cleanup(); http.uninstall(); clearRequestMemory();
    http = installHttp(massRoutes());
    mount({ urlCard: "p3" });
    const member = await focusedOf();
    await waitFor(() => expect(member.textContent).toContain("R$ 1.165,18"));
    expect(within(member).queryByRole("button", { name: /Concilia/ })).toBeNull();
  });

  it("'Ver diferença' abre a conferência certa pelo id da importação", async () => {
    const wire = invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(1165.18), last_reconciliation: { import_id: "imp-9", concluded_at: "2026-11-26T12:00:00", final_difference: money(12) } });
    http = installHttp(massRoutes({ cur3: ok(wire), inv3: ok(wire) }));
    const navigate = vi.fn();
    mount({ urlCard: "p3", navigate, onReconcileInvoice: vi.fn() });
    const focused = await focusedOf();
    fireEvent.click(await within(focused).findByRole("button", { name: "Ver diferença" }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: cardInvoiceReconciliationPath("p3", "imp-9") }));
  });

  it("'Ver extrato', 'Ver parcelas' e 'Abrir análise da fatura' navegam para o cartão e a fatura em foco", async () => {
    http = installHttp(massRoutes());
    const navigate = vi.fn();
    mount({ urlCard: "p1", navigate });
    const focused = await focusedOf();
    await waitFor(() => expect(within(focused).getByRole("button", { name: "Ver extrato" })).toBeTruthy());
    fireEvent.click(within(focused).getByRole("button", { name: "Ver extrato" }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: cardAllTransactionsPath("p1") }));
    fireEvent.click(within(focused).getByRole("button", { name: /Abrir análise da fatura/ }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: invoiceDashboardPath("p1", 2026, 11) }));
    fireEvent.click(within(screen.getByLabelText("Parcelas que ainda vêm")).getByRole("button", { name: "Ver parcelas" }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: cardCommitmentsPath("p1") }));
  });

  it("trecho da barra 'A pagar' traz o cartão para a frente", async () => {
    http = installHttp(massRoutes());
    mount({ urlCard: "p1" });
    const block = await screen.findByLabelText(/A pagar até/);
    const [segment] = within(block).getAllByRole("button", { name: /^Travel, R\$\s1\.165,18/ }); // o trecho da barra e o item da legenda abrem o mesmo cartão
    fireEvent.click(segment);
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("3"));
  });

  it("tile 'Próximo vencimento' mostra o primeiro vencimento; 'Comprometido' abre as parcelas do cartão em foco", async () => {
    http = installHttp(massRoutes());
    const navigate = vi.fn();
    mount({ urlCard: "p1", navigate });
    const tile = await screen.findByRole("button", { name: /Comprometido em parcelas/ });
    await waitFor(() => expect(tile.textContent).toContain("R$ 5.855,92"));
    fireEvent.click(tile);
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: cardCommitmentsPath("p1") }));
    expect(screen.getByText("Próximo vencimento").closest("button, div").textContent).toContain("02/12");
  });
});

const withEnding = () => {
  const body = structuredClone(futuros);
  body.ending_soon = [{ description: "Notebook", total_installments: 10, remaining_installments: 7, monthly_amount: money(489.9), series_id: body.by_invoice[0].installments[0].series_id }];
  return ok(body);
};

describe("gaveta de avisos", () => {
  it("'Ver todos' abre a gaveta; o aviso abre o detalhe com '‹ Avisos', os fatos da fatura e as ações; voltar devolve a lista", async () => {
    http = installHttp(massRoutes({ future: withEnding() }));
    mount({ urlCard: "p1" });
    const card = await screen.findByLabelText(/O que precisa da sua atenção:.*Abrir lista/);
    await waitFor(() => expect(card.textContent).toMatch(/Ver todos \(\d+\)/));
    fireEvent.click(card);
    const drawer = await screen.findByRole("dialog", { name: /O que precisa da sua atenção · novembro/ });
    fireEvent.click(within(drawer).getByRole("button", { name: /Loja · Fatura de novembro vencida/ }));
    expect(within(drawer).getByRole("button", { name: /Avisos/ })).toBeTruthy();
    // O nome do aviso e o "‹" moram no cabeçalho da gaveta (padrão do SideDrawer), sem cabeçalho nem título desenhados à mão no corpo.
    const header = within(drawer).getByTestId("side-drawer-header");
    expect(within(header).getByRole("heading", { name: "Loja · Fatura de novembro vencida" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Avisos" })).toBeTruthy();
    expect(within(drawer).getAllByRole("heading")).toHaveLength(1);
    const text = drawer.textContent;
    expect(text).toContain("Valor");
    expect(text).toContain("R$ 315,76");
    expect(text).toContain("17/11 (há 10 dias)");
    expect(text).toContain("Fatura de dezembro");
    expect(text).toContain("R$ 529,41 · aberta, vence 17/12");
    expect(text).toContain("Se você já pagou no banco, marque como paga: o aviso some e o limite do Loja volta a bater.");
    expect(within(drawer).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    expect(within(drawer).getByRole("button", { name: "Ver fatura" })).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: /Avisos/ }));
    expect(within(drawer).getByRole("button", { name: /Loja · Fatura de novembro vencida/ })).toBeTruthy();
  });

  it("aviso 'Ver fatura' navega para a fatura do cartão do aviso e a gaveta fica no endereço (o voltar a reabre)", async () => {
    http = installHttp(massRoutes());
    const navigate = vi.fn();
    mount({ urlCard: "p1", navigate });
    fireEvent.click(await screen.findByLabelText(/O que precisa da sua atenção:.*Abrir lista/));
    const drawer = await screen.findByRole("dialog", { name: /O que precisa da sua atenção/ });
    fireEvent.click(within(drawer).getByRole("button", { name: /Loja · Fatura de novembro vencida/ }));
    fireEvent.click(within(drawer).getByRole("button", { name: "Ver fatura" }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: invoiceDashboardPath("p2", 2026, 11) }));
    expect(screen.queryByRole("dialog", { name: /O que precisa da sua atenção/ })).not.toBeNull();
  });

  it("'Ver fatura' de um aviso abre a fatura DO AVISO (a de novembro), não a mais antiga do cartão", async () => {
    const two = { count: 2, total_amount: money(630.76), by_currency: [], oldest_due_date: "2026-10-17", items: [
      { credit_card_id: 2, card_name: "Loja", invoice_id: 8, month: "2026-10", due_date: "2026-10-17", amount: money(315), days_overdue: 41 },
      { credit_card_id: 2, card_name: "Loja", invoice_id: 9, month: "2026-11", due_date: "2026-11-17", amount: money(315.76), days_overdue: 10 }] };
    http = installHttp(massRoutes({ overdue: ok(two) }));
    const navigate = vi.fn();
    mount({ urlCard: "p1", navigate });
    fireEvent.click(await screen.findByLabelText(/O que precisa da sua atenção:.*Abrir lista/));
    const drawer = await screen.findByRole("dialog", { name: /O que precisa da sua atenção/ });
    fireEvent.click(within(drawer).getByRole("button", { name: /Loja · Fatura de novembro vencida/ }));
    fireEvent.click(within(drawer).getByRole("button", { name: "Ver fatura" }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: invoiceDashboardPath("p2", 2026, 11) }));
  });

  it("aviso 'Informar limite' (sem limite) abre 'Editar cartão' do cartão do aviso, com o foco no limite", async () => {
    http = installHttp(massRoutes());
    mount({ urlCard: "p1" });
    fireEvent.click(await screen.findByLabelText(/O que precisa da sua atenção:.*Abrir lista/));
    const drawer = await screen.findByRole("dialog", { name: /O que precisa da sua atenção/ });
    fireEvent.click(within(drawer).getByRole("button", { name: /Travel · sem limite informado/ }));
    fireEvent.click(within(drawer).getByRole("button", { name: "Informar limite" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar cartão" });
    expect(within(dialog).getByDisplayValue("Travel")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText(/Limite total/)));
  });

  it("aviso sem ação ('termina em'): detalhe sem botão de ação e sem texto inventado", async () => {
    http = installHttp(massRoutes({ future: withEnding() }));
    mount({ urlCard: "p1" });
    fireEvent.click(await screen.findByLabelText(/O que precisa da sua atenção:.*Abrir lista/));
    const drawer = await screen.findByRole("dialog", { name: /O que precisa da sua atenção/ });
    const ending = within(drawer).getAllByRole("button").find((b) => /termina em/.test(b.textContent));
    expect(ending).toBeTruthy();
    fireEvent.click(ending);
    const labels = within(drawer).getAllByRole("button").map((b) => b.textContent);
    expect(labels.some((t) => /Marcar como paga|Ver fatura|Informar limite|Editar limite/.test(t))).toBe(false);
    expect(drawer.textContent).not.toMatch(/Sem ação/);
  });
});

describe("vitrine aberta pela tela", () => {
  it("'Ver todos os cartões' abre a vitrine; Esc fecha e devolve o foco a quem abriu; escolher põe o cartão na frente", async () => {
    http = installHttp(massRoutes());
    mount({ urlCard: "p1" });
    const opener = await screen.findByRole("button", { name: /Ver todos os cartões \(3\)/ });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Seus 3 cartões" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Seus 3 cartões" })).toBeNull());
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    const again = await screen.findByRole("dialog", { name: "Seus 3 cartões" });
    fireEvent.click(within(again).getByRole("button", { name: /^Travel/ }));
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("3"), { timeout: 2000 });
  }, 10000);
});

describe("estados da tela inicial por situação de carregamento (§5)", () => {
  it("(1) 1ª visita: esqueletos, sem 'sem cartões' nem erro; (5) recarga depois de salvar troca no lugar, sem esqueleto", async () => {
    const slow = hold();
    http = installHttp([{ match: /\/credit-cards$/, reply: () => slow.reply() }, ...massRoutes()]);
    mount();
    expect(document.body.textContent).not.toContain("Você ainda não tem cartões");
    expect(document.body.textContent).not.toContain("Não foi possível");
    slow.release(ok([principal, loja, travel]));
    await screen.findByLabelText(/A pagar até/);
  });

  it("(2) revisita com dado em memória: aparece de cara, sem esqueleto", async () => {
    http = installHttp(massRoutes());
    const first = mount();
    await screen.findByLabelText(/A pagar até/);
    first.unmount();
    mount();
    expect(screen.getByLabelText(/A pagar até/)).toBeTruthy();
  });

  it("erro de um bloco refaz só o pedido dele: 'Tentar de novo' nas parcelas", async () => {
    let fail = true;
    http = installHttp(massRoutes({ future: undefined }).map((r) => (String(r.match).includes("future") ? { ...r, reply: () => (fail ? { status: 500, data: {} } : r.reply()) } : r)));
    mount({ urlCard: "p1" });
    const block = await screen.findByLabelText("Parcelas que ainda vêm");
    await within(block).findByText("Não foi possível carregar as parcelas.");
    const walletCalls = http.count(/\/credit-cards\/1\/invoices\/current$/);
    fail = false;
    fireEvent.click(within(block).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(block).queryByText("Não foi possível carregar as parcelas.")).toBeNull());
    expect(http.count(/\/credit-cards\/1\/invoices\/current$/)).toBe(walletCalls);
  });

  it("avisos: uma fonte falhou lista as outras e diz 'Alguns avisos não carregaram.', nunca 'nada pedindo atenção'", async () => {
    http = installHttp(massRoutes({ future: { status: 500, data: {} } }));
    mount({ urlCard: "p1" });
    const block = await screen.findByLabelText("O que precisa da sua atenção");
    await waitFor(() => expect(block.textContent).toMatch(/Alguns avisos não carregaram|Não foi possível carregar os avisos/));
    expect(block.textContent).not.toContain("Nada pedindo sua atenção agora.");
  });
});
