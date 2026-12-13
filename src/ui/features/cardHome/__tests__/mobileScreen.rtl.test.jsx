// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, installHttp, invoiceWire, money, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { smallTouchTargets } from "../../../../test/touchTargets.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 390; window.innerHeight = 844; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); delete window.matchMedia; });

const mount = (props = {}) => render(<CardHomePage organizationId="org-1" isMobile navigate={() => {}} {...props} />);
const plain = (s) => s.replace(/ /g, " ").replace(/\s+/g, " ").trim();
// ByTestId + closest em vez de ByRole+name: o nome acessível é recalculado na página inteira a cada mutação (lento e perto do orçamento do findBy).
const line = async () => (await screen.findByTestId("payable-line-total")).closest("button");
const slots = () => [...document.querySelectorAll("[data-slot-block]")].map((el) => el.dataset.slotBlock);

describe("celular: a mesma tela em uma coluna (TI.03, TI.11, TI.21, TI.56, TI.20, TI.66, TI.71)", () => {
  it("blocos na ordem da prancha: resumo, carteira, fatura, avisos, parcelas, compras; os tiles não ficam na página", async () => {
    http = installHttp(massRoutes());
    mount();
    await line();
    expect(slots()).toEqual(["payable", "wallet", "focused", "attention", "upcoming", "recent"]);
    expect(screen.queryByText("Comprometido em parcelas")).toBeNull();
  });

  it("o resumo é uma linha de 44 com o gabarito: A pagar até 07/12 · R$ 3.119,19 · 3 faturas ›", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await line();
    expect(plain(btn.textContent)).toBe("A pagar até 07/12 · R$ 3.119,19 · 3 faturas›");
    expect(btn.style.minHeight).toBe("44px");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Cartões");
  });
});

describe("folha do total (TI.12)", () => {
  it("abre com o total, as faturas depois, a barra e os dois tiles (R$ 5.855,92 até jul/27); Fechar fecha e devolve o foco à linha", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await line();
    btn.focus();
    fireEvent.click(btn);
    const sheet = await screen.findByRole("dialog");
    const t = plain(sheet.textContent);
    expect(t).toContain("A pagar até 07/12 · 3 faturas");
    expect(t).toContain("R$ 3.119,19");
    expect(t).toContain("+ R$ 529,41 · Loja · 17/12 (fatura de dezembro, ainda aberta)");
    expect(t).toContain("Próximo vencimento");
    expect(t).toContain("02/12 · Travel");
    expect(t).toContain("Comprometido em parcelas");
    expect(t).toContain("R$ 5.855,92");
    expect(within(sheet).getByLabelText("Divisão por cartão")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
    expect(document.activeElement).toBe(btn);
  });

  it("tocar em 'Próximo vencimento' fecha a folha e põe na frente o cartão do vencimento (Travel, 02/12), não o da vencida", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await line();
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("2"));
    fireEvent.click(btn);
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: /Próximo vencimento/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe("3"), { timeout: 2000 });
  });

  it("Esc também fecha, e a folha não existe antes do toque", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await line();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(btn);
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
  });

  it("duas moedas: um total por moeda na folha, nunca a soma", async () => {
    const usd = { ...travel, currency: "USD", credit_limit: money(1000, "USD"), used_limit: money(100, "USD") };
    http = installHttp(massRoutes({
      cards: ok([principal, usd]), overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }),
      cur3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
    }));
    mount();
    const line = await screen.findByRole("button", { name: /A pagar até/ });
    fireEvent.click(line);
    const sheet = await screen.findByRole("dialog");
    const t = plain(sheet.textContent);
    expect(t).not.toContain("1.738");
    expect(within(sheet).getByTestId("payable-total").textContent.replace(/\u00a0/g, " ")).toBe("R$ 1.638,25 + US$ 100,00");
    expect(within(line).getByTestId("payable-line-total").textContent.replace(/\u00a0/g, " ")).toBe("R$ 1.638,25 + US$ 100,00");
  });

  it("erro das faturas: a linha diz 'Não foi possível somar…' (nunca 'Nenhuma fatura a pagar' nem total) e ainda abre a folha, com '—' nos tiles", async () => {
    http = installHttp(massRoutes({ overdue: fail(500) }));
    mount();
    const btn = await screen.findByRole("button", { name: /Não foi possível somar as faturas de/ });
    expect(plain(btn.textContent)).toBe("Não foi possível somar as faturas de Principal, Loja, Travel.›");
    expect(screen.queryByText(/Nenhuma fatura a pagar/)).toBeNull();
    fireEvent.click(btn);
    const sheet = await screen.findByRole("dialog");
    const t = plain(sheet.textContent);
    expect(t).toContain("Não foi possível somar as faturas de Principal, Loja, Travel.");
    expect(t).not.toContain("Nenhuma fatura a pagar");
    expect(within(sheet).queryByTestId("payable-total")).toBeNull();
    const tile = within(sheet).getByText("Próximo vencimento").closest("[data-tile]");
    expect(plain(tile.textContent)).toContain("—");
  });

  it("sem fatura a pagar: a linha diz 'Nenhuma fatura a pagar nos seus cartões.' e abre a folha com o vazio dos tiles", async () => {
    http = installHttp(massRoutes({
      cards: ok([principal]), overdue: ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }),
      cur1: ok(invoiceWire({ month: "2026-11", total_amount: money(0) })), inv1: () => ok(invoiceWire({ month: "2026-11", total_amount: money(0) })),
    }));
    mount();
    const btn = await screen.findByRole("button", { name: /Nenhuma fatura a pagar/ });
    fireEvent.click(btn);
    const sheet = await screen.findByRole("dialog");
    const t = plain(sheet.textContent);
    expect(t).toContain("Nenhuma fatura a pagar nos seus cartões.");
    expect(t).toContain("Nenhum vencimento a caminho");
  });
});

describe("carteira no celular (TI.35, TI.35a, TI.37)", () => {
  it("sem os links sob a carteira: nada de '+ Adicionar cartão', 'Ver todos os cartões (3) →', dica do gesto nem 'arquivados' (vão para o '⋯' do topo)", async () => {
    http = installHttp(massRoutes());
    mount();
    await line();
    const wallet = document.querySelector('[data-block="wallet"]');
    expect(within(wallet).queryByText("+ Adicionar cartão")).toBeNull();
    expect(within(wallet).queryByText(/Ver todos os cartões/)).toBeNull();
    expect(within(wallet).queryByText("ou segure / arraste a carteira para baixo")).toBeNull();
    expect(within(wallet).queryByText(/Cartões arquivados/)).toBeNull();
  });

  it("com 1 cartão: sem '+ Adicionar outro cartão' sob a carteira", async () => {
    http = installHttp(massRoutes({ cards: ok([principal]) }));
    mount();
    await line();
    expect(screen.queryByText("+ Adicionar outro cartão")).toBeNull();
    expect(screen.queryByText(/Ver todos os cartões/)).toBeNull();
  });
});

describe("alvos de toque, nome longo e vitrine no celular", () => {
  it("nenhum controle da tela, da folha do total ou da carteira tem alvo menor que 44", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await line();
    await screen.findByLabelText("Carteira com 3 cartões");
    expect(smallTouchTargets(screen.getByTestId("card-home-page"))).toEqual([]);
    fireEvent.click(btn);
    const sheet = await screen.findByRole("dialog");
    expect(smallTouchTargets(sheet)).toEqual([]);
  });

  it("nome longo ('Cartão Corporativo Viagens Internacionais'): o valor do resumo e da fatura continua inteiro", async () => {
    const longName = "Cartão Corporativo Viagens Internacionais";
    http = installHttp(massRoutes({ cards: ok([{ ...principal, description: longName }]) }));
    mount();
    const btn = await line();
    expect(plain(btn.textContent)).toContain("R$ 1.638,25");
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    await waitFor(() => expect(plain(focused.textContent)).toContain("R$ 1.638,25"));
    expect(document.body.textContent).toContain(longName);
  });

  it("vitrine: 'Ver todos os cartões (3)' do '⋯' do topo abre e Esc fecha, no celular", async () => {
    http = installHttp(massRoutes());
    mount();
    await line();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações de Cartões" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ver todos os cartões (3)" }));
    const dlg = await screen.findByRole("dialog", { name: "Seus 3 cartões" });
    fireEvent.keyDown(dlg, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Seus 3 cartões" })).toBeNull(), { timeout: 2000 });
  });

  it("reduzir movimento: a folha do total abre e fecha do mesmo jeito (só esmaece)", async () => {
    window.matchMedia = (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    http = installHttp(massRoutes());
    mount();
    fireEvent.click(await line());
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
  });

  it("tocar num tile da folha segue para a tela (Comprometido abre as parcelas) e a folha fica no endereço, no passo anterior: o voltar a reabre", async () => {
    const seen = [];
    http = installHttp(massRoutes());
    mount({ navigate: (n) => seen.push(n.to) });
    fireEvent.click(await line());
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: /Comprometido em parcelas/ }));
    await waitFor(() => expect(seen.length).toBe(1));
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });
});
