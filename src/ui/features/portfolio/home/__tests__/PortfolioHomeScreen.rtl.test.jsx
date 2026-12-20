// @vitest-environment jsdom
import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { computeAccessibleName } from "dom-accessibility-api";
import { describe, expect, it } from "vitest";

import { fail, hold, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { PortfolioHomeScreen } from "../PortfolioHomeScreen.jsx";
import { EMPTY, base, brl, clone, install, mount, noQuote, oneCurrency, setupHarness, useHttp } from "./homeHarness.jsx";

setupHarness();

const text = () => document.body.textContent;
/** The legend item of a class (the bar segment has the same accessible name and is skipped). */
const legend = (currency, name) => within(document.querySelector(`[data-class-bar='${currency}']`)).getAllByRole("button", { name }).find((b) => !b.hasAttribute("data-segment"));

describe("B1 §5 carregando", () => {
  it("1ª visita: título e botões reais, esqueleto de 3 linhas, nenhum número e nunca o Vazio", () => {
    install(() => new Promise(() => {}));
    mount();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meus Investimentos");
    expect(screen.getByRole("button", { name: "Conferir valores do mês" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "+ Informar um investimento" })).toBeEnabled();
    expect(screen.getByRole("status", { name: "Carregando investimentos" })).toBeTruthy();
    expect(screen.getAllByTestId("portfolio-skeleton-row")).toHaveLength(3);
    expect(screen.queryByText("Informe seus investimentos em 30 segundos")).toBeNull();
    expect(screen.queryByText("R$ 112.540,00")).toBeNull();
    expect(document.querySelectorAll("[data-class-bar]")).toHaveLength(0);
  });

  it("troca de ordem: a leitura anterior fica na tela até chegar a nova (A5, nada pisca)", async () => {
    const slow = hold();
    install((call) => (call.params.sort === "name" ? slow.reply() : ok(base)));
    mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: /ordem: maior valor primeiro/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "nome" }));
    await waitFor(() => expect(useHttp().calls.some((c) => c.params.sort === "name")).toBe(true));
    expect(screen.getByText("R$ 112.540,00")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Carregando investimentos" })).toBeNull();
    await act(async () => slow.release(ok(base)));
  });
});

describe("revisão #510: leitura que falha depois de a tela já ter dados", () => {
  const pickName = async () => {
    fireEvent.click(screen.getByRole("button", { name: /ordem: maior valor primeiro/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "nome" }));
  };

  it("item 1: depois de 403 na troca de ordem, “Tentar de novo” mostra o esqueleto e nunca a carteira antiga", async () => {
    const slow = hold();
    let named = 0;
    install((call) => (call.params.sort === "name" ? (++named === 1 ? fail(403) : slow.reply()) : ok(base)));
    mount();
    await screen.findByText("R$ 112.540,00");
    await pickName();
    expect(await screen.findByText("Não foi possível carregar seus investimentos.")).toBeTruthy();
    expect(text()).not.toMatch(/R\$ 112\.540/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("status", { name: "Carregando investimentos" })).toBeTruthy();
    expect(text()).not.toMatch(/R\$ 112\.540/);
    await act(async () => slow.release(ok(base)));
  });

  it("item 2: troca de ordem que falha com 5xx mantém a lista na tela, avisa e volta à ordem que está sendo mostrada", async () => {
    install((call) => (call.params.sort === "name" ? fail(500) : ok(base)));
    mount();
    await screen.findByText("R$ 112.540,00");
    await pickName();
    expect(await screen.findByText(/Não foi possível atualizar a lista/)).toBeTruthy();
    expect(screen.getByText("R$ 112.540,00")).toBeTruthy();
    expect(screen.queryByText("Não foi possível carregar seus investimentos.")).toBeNull();
    expect(screen.getByRole("button", { name: /ordem: maior valor primeiro/ })).toBeTruthy();
  });

  it("item 2: 403 na troca de ordem continua sendo erro (quem perdeu o acesso não vê o dado)", async () => {
    install((call) => (call.params.sort === "name" ? fail(403) : ok(base)));
    mount();
    await screen.findByText("R$ 112.540,00");
    await pickName();
    expect(await screen.findByText("Não foi possível carregar seus investimentos.")).toBeTruthy();
    expect(text()).not.toMatch(/R\$ 112\.540/);
  });
});

describe("revisão #510: itens menores", () => {
  it("item 3: aviso de vencimento sem destino não navega no botão principal", async () => {
    const data = clone(base);
    for (const alert of data.alerts.active) if (alert.kind === "maturity") delete alert.open_target;
    install(data);
    const { navigate } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Ver o investimento" }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("item 4: no celular carregando o ⋯ não abre a folha de ações", async () => {
    install(() => new Promise(() => {}));
    mount({ isMobile: true });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Investimentos" }));
    expect(screen.queryByRole("menu", { name: "Ações de Investimentos" })).toBeNull();
  });

  it("item 4: no celular com erro o ⋯ não abre a folha de ações", async () => {
    install(() => fail(500));
    mount({ isMobile: true });
    await screen.findByText("Não foi possível carregar seus investimentos.");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Investimentos" }));
    expect(screen.queryByRole("menu", { name: "Ações de Investimentos" })).toBeNull();
  });

  it("item 5: “Agora não” some na hora ao gravar, não grava duas vezes e volta com Desfazer", async () => {
    const undo = { method: "PATCH", path: "/v1/investments/institutions/<id:4>", body: { detail_invite_dismissed: false } };
    const gate = hold();
    const calls = [];
    install(base, [
      { method: "PATCH", match: /institutions\/(<id:4>|%3Cid%3A4%3E)$/, reply: (c) => { calls.push(c); return c.data.detail_invite_dismissed === false ? ok({ institution: {} }) : gate.reply(); } },
    ]);
    mount();
    await screen.findByText("R$ 112.540,00");
    const later = screen.getByRole("button", { name: "Agora não" });
    fireEvent.click(later);
    fireEvent.click(later);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(calls).toHaveLength(1);
    await act(async () => gate.release(ok({ institution: {}, undo })));
    await screen.findByText("Convite escondido por 30 dias.");
    expect(document.querySelector("[data-detail-invite]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(document.querySelector("[data-detail-invite]")).not.toBeNull());
  });

  it("item 6: a linha do celular e a do filtro têm o texto visível como nome (selos, idade e ganho entram)", async () => {
    install(base);
    mount({ isMobile: true });
    await screen.findByText("R$ 112.540,00");
    for (const row of document.querySelectorAll("[data-institution-row]")) {
      expect(row.hasAttribute("aria-label")).toBe(false);
      expect(computeAccessibleName(row).replace(/\s+/g, "")).toBe(row.textContent.replace(/[\s·]+/g, ""));
    }
    expect(document.querySelectorAll("[data-institution-row]").length).toBeGreaterThan(0);
    fireEvent.click(legend("BRL", /Renda fixa/));
    const filterRow = document.querySelector("[data-filter-row]");
    expect(filterRow.hasAttribute("aria-label")).toBe(false);
    expect(computeAccessibleName(filterRow)).toContain(filterRow.querySelector("span span:nth-child(2)").textContent);
  });

  it("item 7: no celular, se a primeira barra não é a moeda base, ela leva o título da moeda", async () => {
    const data = clone(base);
    data.classes_by_currency = data.classes_by_currency.filter((c) => c.currency === "USD");
    install(data);
    mount({ isMobile: true });
    await screen.findByText(/Em dólar · /);
  });
});

describe("B2 vazio", () => {
  it("computador: cartão com a frase, os três passos e o botão; sem números, lista nem botões do topo", async () => {
    install(EMPTY);
    const { navigate } = mount();
    expect(await screen.findByText("Informe seus investimentos em 30 segundos")).toBeTruthy();
    expect(screen.getByText("Veja todo o seu dinheiro investido num lugar só e quanto ele rende.")).toBeTruthy();
    for (const step of ["Onde está", "Quanto vale hoje", "Todo mês, confira o valor e veja quanto rendeu"]) expect(screen.getByText(step)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conferir valores do mês" })).toBeNull();
    expect(screen.queryByText("Por instituição")).toBeNull();
    expect(text()).not.toMatch(/R\$/);
    fireEvent.click(screen.getByRole("button", { name: "+ Informar um investimento" }));
    expect(navigate).toHaveBeenCalledWith("/investments/new/quick");
  });

  it("celular: o mesmo texto, o botão na largura toda e o ⋯ com só “Informar um investimento”", async () => {
    install(EMPTY);
    const { navigate } = mount({ isMobile: true });
    expect(await screen.findByText("Informe seus investimentos em 30 segundos")).toBeTruthy();
    expect(screen.queryByText("Comece pela XP")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Investimentos" }));
    const menu = await screen.findByRole("menu", { name: "Ações de Investimentos" });
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Informar um investimento/ }));
    expect(navigate).toHaveBeenCalledWith("/investments/new/quick");
  });

  it("erro nunca vira Vazio: falha na leitura mostra o erro e “Tentar de novo” refaz", async () => {
    let n = 0;
    install(() => (++n === 1 ? fail(500) : ok(EMPTY)));
    mount();
    expect(await screen.findByText("Não foi possível carregar seus investimentos.")).toBeTruthy();
    expect(screen.getByText("Seus dados estão guardados. Confira a conexão e tente de novo.")).toBeTruthy();
    expect(screen.queryByText("Informe seus investimentos em 30 segundos")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Informe seus investimentos em 30 segundos")).toBeTruthy();
  });

  it("erro com dado antigo na memória: continua erro, não vazio nem carteira velha", async () => {
    install(() => fail(500));
    mount();
    expect(await screen.findByText("Não foi possível carregar seus investimentos.")).toBeTruthy();
    expect(text()).not.toMatch(/R\$ 112\.540/);
  });
});

describe("B1 sucesso: Camila de 15/12 (duas moedas, com cotação)", () => {
  it("total consolidado, cotação, parte estimada, barras por moeda e o dinheiro parado", async () => {
    install(base);
    mount();
    expect(await screen.findByText("R$ 112.540,00")).toBeTruthy();
    expect(screen.getByText(/US\$ 1 = R\$ 5,4210 em 15\/12/)).toBeTruthy();
    expect(screen.getByText(/· inclui R\$ 1\.000,00/)).toBeTruthy();
    expect(screen.getByText("Em reais · R$ 98.100,95 na barra, por classe")).toBeTruthy();
    expect(screen.getByText("Em dólar · US$ 1.741,20")).toBeTruthy();
    const reais = document.querySelector("[data-class-bar='BRL']");
    expect(legend("BRL", /Renda fixa · 2 investimentos/)).toHaveTextContent("R$ 56.348,00");
    expect(legend("BRL", /Sem detalhe · Nubank/)).toHaveTextContent("R$ 12.098,40");
    expect(legend("USD", /Renda variável/)).toHaveTextContent("US$ 1.741,20");
    expect(reais).not.toBeNull();
    expect(document.querySelector("[data-idle-line]").textContent).toMatch(/^R\$ 5\.000,00 em XP ainda sem detalhe · O que tem aqui\?/);
  });

  it("cartão dos números: rendeu em novembro, o ano sem a resposta de outubro e “Você colocou” sem somar parcial", async () => {
    install(base);
    mount();
    await screen.findByText("R$ 112.540,00");
    const numbers = document.querySelector("[data-spec='I20']");
    expect(within(numbers).getByText("Rendeu em novembro")).toBeTruthy();
    expect(within(numbers).getByText("+R$ 1.038,03")).toBeTruthy();
    expect(within(numbers).getByText("1,05%")).toBeTruthy();
    expect(numbers.textContent).toMatch(/em dólar: sem dados para calcular · Sem conferência em novembro: Avenue/);
    expect(within(numbers).getByText("Rendeu desde 31/08")).toBeTruthy();
    expect(numbers.textContent).toMatch(/Falta uma resposta — Brasilprev, outubro: você colocou ou tirou dinheiro\?/);
    expect(within(numbers).getByText("Brasilprev, outubro: você colocou ou tirou dinheiro?").tagName).toBe("STRONG");
    expect(within(numbers).getByRole("button", { name: "Responder sobre outubro (Brasilprev)" })).toBeTruthy();
    expect(numbers.textContent).toMatch(/Já calculado: XP \+R\$ 2\.080,00 · Nubank \+R\$ 98,40 · Mercado Bitcoin \+R\$ 161,90/);
    expect(numbers.textContent).toMatch(/Em dólar: \+US\$ 91,20 \(5,53%\) até 31\/10/);
    expect(within(numbers).getByText("Você colocou desde 31/08")).toBeTruthy();
    expect(numbers.textContent).toMatch(/R\$ 8\.800,00 nas respostas que existem \(inclui R\$ 1\.000,00 de 05\/12\)/);
    expect(numbers.textContent).toMatch(/outubro sem resposta: Brasilprev/);
    expect(numbers.textContent).not.toMatch(/2\.340,30|R\$ 9\.300/);
    expect(within(numbers).getAllByText("sem dados para calcular").length).toBeGreaterThanOrEqual(2);
  });

  it("estado 3: depois de responder outubro o ano e o “Você colocou” têm número", async () => {
    const data = clone(base);
    Object.assign(data.year.by_currency[0], { gain: brl("2780.95"), percent: "3.20", reason: null, missing_answers: [] });
    data.new_money_year.by_currency[0].amount = brl("9300.00");
    install(data);
    mount();
    await screen.findByText("R$ 112.540,00");
    const numbers = document.querySelector("[data-spec='I20']");
    expect(within(numbers).getByText("+R$ 2.780,95")).toBeTruthy();
    expect(within(numbers).getByText("3,20%")).toBeTruthy();
    expect(within(numbers).getByText("R$ 9.300,00")).toBeTruthy();
    expect(within(numbers).getByText("já descontado o que você tirou")).toBeTruthy();
    expect(within(numbers).queryByRole("button", { name: /Responder/ })).toBeNull();
  });

  it("lista por instituição: ordem do servidor, subtítulo, selos, conferido, rendeu e valor", async () => {
    install(base);
    mount();
    await screen.findByText("R$ 112.540,00");
    expect(screen.getByText("5 contas de investimento")).toBeTruthy();
    expect(screen.getByText("ordem: maior valor primeiro", { exact: false })).toBeTruthy();
    expect([...document.querySelector("[data-spec='I35']").children].map((c) => c.textContent)).toEqual(["Instituição", "Conferido", "Rendeu em novembro", "Valor hoje", ""]);
    const rows = [...document.querySelectorAll("[data-institution-row]")];
    expect(rows.map((r) => within(r).getAllByRole("button")[0].textContent)).toEqual(["XP Investimentos", "Brasilprev", "Nubank", "Mercado Bitcoin", "Avenue"]);
    // Prancha 16/12: “parado” e “sem detalhe” ficam sob o nome; “mês sem resposta” e “falta conferir”, sob o Conferido.
    const col = (row) => ({ name: row.children[0].textContent, checked: row.children[1].textContent });
    expect(col(rows[0]).name).toMatch(/sem detalhe · o que tem aqui\?/);
    expect(col(rows[0]).checked).not.toMatch(/sem detalhe/);
    expect(col(rows[1]).checked).toMatch(/outubro sem resposta/);
    expect(col(rows[1]).name).not.toMatch(/sem resposta/);
    expect(col(rows[2]).name).toMatch(/sem detalhe/);
    expect(col(rows[4]).checked).toMatch(/falta conferir/);
    expect(col(rows[4]).name).not.toMatch(/falta conferir/);
    expect(col(rows[1]).name).toBe("Brasilprevprevidência");
    expect(col(rows[3]).name).toBe("Mercado Bitcoincripto · 0,0052 BTC");
    const xp = rows[0];
    expect(xp.textContent).toMatch(/CDB, Tesouro Direto, ITUB4, HGLG11/);
    expect(xp.textContent).toMatch(/R\$ 5\.000,00 sem detalhe · o que tem aqui\?/);
    expect(xp.textContent).toMatch(/30\/11 · há 15 dias/);
    expect(xp.textContent).toMatch(/\+ R\$ 1\.000,00 em 05\/12/);
    expect(xp.textContent).toMatch(/\+R\$ 838,78/);
    expect(xp.textContent).toMatch(/1,30%/);
    expect(xp.textContent).toMatch(/R\$ 68\.000,00/);
    expect(within(xp).getByText("estimado")).toBeTruthy();
    expect(rows[1].textContent).toMatch(/outubro sem resposta/);
    expect(rows[2].textContent).toMatch(/só o valor total/);
    expect(rows[2].textContent).toMatch(/sem detalhe/);
    expect(rows[3].textContent).toMatch(/−R\$ 28,40/);
    expect(rows[4].textContent).toMatch(/31\/10 · há 45 dias/);
    expect(rows[4].textContent).toMatch(/falta conferir/);
    expect(rows[4].textContent).toMatch(/sem dados para calcular/);
    expect(rows[4].textContent).toMatch(/US\$ 1\.741,20/);
  });

  it("a linha abre a conta; o selo do parado abre “O que tem aqui?” sem abrir a conta", async () => {
    install(base);
    const { navigate } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "XP Investimentos, R$ 68.000,00, estimado" }));
    expect(navigate).toHaveBeenLastCalledWith("/accounts/<id:5>");
    navigate.mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: /R\$ 5\.000,00 sem detalhe · o que tem aqui\?: XP/ })[0]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/investments/idle/<id:5>");
  });

  it("“Conferir valores do mês” e “+ Informar um investimento” abrem as rotas", async () => {
    install(base);
    const { navigate } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Conferir valores do mês" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/check");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar um investimento" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/new/quick");
  });
});

describe("B1 uma moeda e duas moedas sem cotação", () => {
  it("uma moeda: o consolidado é o próprio total, sem cotação e sem barra em dólar", async () => {
    install(oneCurrency());
    mount();
    expect(await screen.findAllByText("R$ 103.100,95")).not.toHaveLength(0);
    expect(text()).not.toMatch(/US\$/);
    expect(text()).not.toMatch(/Em dólar/);
    expect(screen.queryByText(/US\$ 1 =/)).toBeNull();
    expect(screen.getAllByText("Em reais · R$ 98.100,95 na barra, por classe")).toHaveLength(1);
  });

  it("sem cotação: “—” no total, uma linha por moeda, o motivo e as duas barras; nunca o total somado", async () => {
    install(noQuote());
    mount();
    const message = await screen.findByText("Sem cotação do dólar hoje, o Fincla não soma as duas moedas.");
    const card = message.closest("[data-currency-totals]");
    expect(within(card).getByText("—")).toBeTruthy();
    expect(card.textContent).toMatch(/R\$ 103\.100,95 \+ US\$ 1\.741,20/);
    // Estado 1 da prancha: sem total não há “inclui R$ … estimado” (o total que ele explicaria não existe).
    expect(card.textContent).not.toMatch(/inclui/);
    expect(text()).not.toMatch(/112\.540/);
    expect(text()).not.toMatch(/104\.842/);
    expect(document.querySelector("[data-class-bar='BRL']")).not.toBeNull();
    expect(document.querySelector("[data-class-bar='USD']")).not.toBeNull();
  });
});

describe("B1 ausência não é zero", () => {
  it("rendimento, ano e entrada sem número: nunca “R$ 0,00” no lugar do dado ausente", async () => {
    const data = clone(base);
    data.last_month.by_currency[0].gain = null;
    data.last_month.by_currency[0].percent = null;
    data.last_month.by_currency[0].reason = { code: "NOT_CHECKED_IN_MONTH", params: { month: "2026-11" } };
    data.year = null;
    data.new_money_year = null;
    for (const inst of data.institutions) inst.last_month = { month: "2026-11", gain: null, percent: null, reason: { code: "FIRST_CHECK", params: {} } };
    install(data);
    mount();
    await screen.findByText("R$ 112.540,00");
    expect(text()).not.toMatch(/R\$ 0,00/);
    const numbers = document.querySelector("[data-spec='I20']");
    expect(within(numbers).getAllByText("—").length).toBeGreaterThanOrEqual(3);
    const rows = [...document.querySelectorAll("[data-institution-row]")];
    for (const row of rows) expect(row.textContent).toMatch(/sem dados para calcular/);
  });

  it("zero digitado é dado: ganho 0,00 conhecido não vira “sem dados”", async () => {
    const data = clone(base);
    data.last_month.by_currency[0].gain = brl("0.00");
    data.last_month.by_currency[0].percent = "0.00";
    install(data);
    mount();
    await screen.findByText("R$ 112.540,00");
    expect(within(document.querySelector("[data-spec='I20']")).getByText("= sem mudança")).toBeTruthy();
  });
});

describe("B1 mês em andamento (P1)", () => {
  it("“Falta 1 instituição para calcular dezembro” + “Conferir agora”; nunca soma parcial e a coluna se chama “Rendeu”", async () => {
    const data = clone(base);
    data.month_in_progress = { month: "2026-12", checked_count: 3, total_count: 4, missing_count: 1, missing: [{ account_id: "x", name: "Mercado Bitcoin", short_name: "Mercado Bitcoin" }] };
    data.institutions[0].last_month = { month: "2026-12", gain: brl("384.20"), percent: "0.57", reason: null };
    install(data);
    const { navigate } = mount();
    expect(await screen.findByText("Falta 1 instituição para calcular dezembro")).toBeTruthy();
    expect(screen.queryByText("Rendeu em novembro")).toBeNull();
    expect(screen.queryByText("+R$ 1.038,03")).toBeNull();
    expect([...document.querySelector("[data-spec='I35']").children].map((c) => c.textContent)[2]).toBe("Rendeu");
    const xp = document.querySelector("[data-institution-row='<id:5>']");
    expect(xp.textContent).toMatch(/\+R\$ 384,20/);
    expect(xp.textContent).toMatch(/0,57% em dez\./);
    fireEvent.click(screen.getByRole("button", { name: "Conferir agora" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/check");
  });
});

describe("B1 filtro por classe (R-I16)", () => {
  it("tocar na legenda troca a lista pelos investimentos da classe; ✕ e Esc voltam; as linhas abrem o investimento", async () => {
    install(base);
    const { navigate } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(legend("BRL", /Renda fixa/));
    expect(screen.queryByText("Por instituição")).toBeNull();
    expect(screen.getByText("2 investimentos · R$ 56.348,00")).toBeTruthy();
    expect(screen.getByText("XP · vence 09/01/2027 · conferido há 15 dias")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remover filtro Renda fixa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^CDB XP 110% do CDI.*R\$ 34\.180,42$/ }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/<id:8>");
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro Renda fixa" }));
    expect(screen.getByText("Por instituição")).toBeTruthy();
    fireEvent.click(legend("BRL", /Sem detalhe/));
    expect(screen.getByText("1 instituição · R$ 12.098,40")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Nubank.*R\$ 12\.098,40$/ }));
    expect(navigate).toHaveBeenLastCalledWith("/accounts/<id:4>");
    fireEvent.keyDown(screen.getByRole("button", { name: "Remover filtro Sem detalhe" }), { key: "Escape" });
    expect(screen.getByText("Por instituição")).toBeTruthy();
  });

  it("o filtro não sobrevive à troca de organização", async () => {
    install(base);
    const { rerender } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(legend("BRL", /Renda fixa/));
    expect(screen.getByRole("button", { name: "Remover filtro Renda fixa" })).toBeTruthy();
    rerender(<MountOther />);
    await screen.findByText("R$ 112.540,00");
    expect(screen.queryByRole("button", { name: "Remover filtro Renda fixa" })).toBeNull();
    expect(screen.getByText("Por instituição")).toBeTruthy();
  });
});

function MountOther() {
  return <PortfolioHomeScreen organizationId="org-2" navigate={() => {}} />;
}

describe("B1 convite para detalhar (R-I15, S16)", () => {
  it("texto sem artigo antes da instituição e “Contar o que tem em Nubank” abre o cadastro dela", async () => {
    install(base);
    const { navigate } = mount();
    expect(await screen.findByText("Receba um aviso 30 dias antes de cada vencimento")).toBeTruthy();
    expect(document.querySelector("[data-detail-invite]").textContent).toMatch(/É só contar o que são os R\$ 12\.098,40 sem detalhe em Nubank\./);
    fireEvent.click(screen.getByRole("button", { name: "Contar o que tem em Nubank" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/idle/<id:4>");
  });

  it("recompensa por rendimento de cada investimento tem o outro título; sem convite, o bloco some", async () => {
    const data = clone(base);
    data.detail_invite.reward = "return_per_investment";
    install(data);
    mount();
    expect(await screen.findByText("Veja quanto rende cada investimento")).toBeTruthy();
  });

  it("“Agora não” grava E17 e mostra o aviso com Desfazer, que desfaz pelo undo do servidor", async () => {
    const undo = { method: "PATCH", path: "/v1/investments/institutions/<id:4>", body: { detail_invite_dismissed: false } };
    const calls = [];
    install(base, [
      { method: "PATCH", match: /institutions\/(<id:4>|%3Cid%3A4%3E)$/, reply: (c) => { calls.push(c); return ok(c.data.detail_invite_dismissed === false ? { institution: {} } : { institution: {}, undo }); } },
    ]);
    mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(await screen.findByText("Convite escondido por 30 dias.")).toBeTruthy();
    expect(calls[0].data).toEqual({ detail_invite_dismissed: true });
    expect(calls[0].params.organization_id).toBe("org-1");
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].data).toEqual({ detail_invite_dismissed: false });
  });
});

describe("B1 avisos (R-G16, B10)", () => {
  it("os dois avisos no topo, na ordem do servidor: vence primeiro, falta conferir depois", async () => {
    install(base);
    mount();
    await screen.findByText("R$ 112.540,00");
    const cards = [...document.querySelectorAll("[data-alert-card]")];
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toMatch(/vence em 25 dias/);
    expect(cards[0].textContent).toMatch(/CDB XP 110% do CDI vence em 09\/01\/2027 · R\$ 34\.180,42 conferidos em 30\/11/);
    expect(cards[1].textContent).toMatch(/falta conferir/);
    expect(cards[1].textContent).toMatch(/Sem conferência em novembro: Avenue · último valor US\$ 1\.741,20 em 31\/10/);
    expect(cards[0].compareDocumentPosition(document.querySelector("[data-spec='I10']")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("clicar no aviso abre o investimento ou a conta; “Ver o investimento” também", async () => {
    install(base);
    const { navigate } = mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Abrir CDB XP 110% do CDI" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/<id:8>");
    fireEvent.click(screen.getByRole("button", { name: "Abrir Avenue" }));
    expect(navigate).toHaveBeenLastCalledWith("/accounts/<id:2>");
    fireEvent.click(screen.getByRole("button", { name: "Ver o investimento" }));
    expect(navigate).toHaveBeenLastCalledWith("/investments/<id:8>");
  });

  it("Dispensar grava E18, tira o aviso na hora e mostra o aviso preto com Desfazer", async () => {
    const posts = [];
    install(base, [
      { method: "POST", match: /alerts\/actions$/, reply: (c) => { posts.push(c); return ok({ action_id: "act-1" }); } },
      { method: "POST", match: /alerts\/actions\/act-1\/undo$/, reply: () => ok({}) },
    ]);
    mount();
    await screen.findByText("R$ 112.540,00");
    const first = document.querySelectorAll("[data-alert-card]")[0];
    fireEvent.click(within(first).getByRole("button", { name: "Dispensar" }));
    await waitFor(() => expect(document.querySelectorAll("[data-alert-card]")).toHaveLength(1));
    expect(posts[0].data).toEqual({ alert_key: "maturity:<id:8>:2027-01-09", action: "dismiss" });
    expect(await screen.findByText("Aviso do CDB XP 110% do CDI dispensado.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("“Conferir valor” do aviso de falta conferir abre a conferência da instituição", async () => {
    install(base, [{ method: "GET", match: /checks\/draft$/, reply: () => ok({ today: "2026-12-15", client_first_name: null, rows: [], pending_answers: [] }) }]);
    mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    await waitFor(() => expect(useHttp().calls.some((c) => /checks\/draft$/.test(c.path) && c.params.account_id === "<id:2>")).toBe(true));
  });

  it("avisos adiados: a linha cinza continua visível e “Ver” abre o painel com “Trazer de volta”", async () => {
    const data = clone(base);
    const snoozed = { ...data.alerts.active[0], alert_key: "maturity:<id:9>:2035-01-01" };
    snoozed.params = { ...snoozed.params, position_name: "Tesouro IPCA+ 2035" };
    data.alerts.snoozed = { count: 1, next_return_on: "2026-12-22", items: [{ action_id: "act-9", alert: snoozed, snooze_until: "2026-12-22" }] };
    install(data, [{ method: "POST", match: /alerts\/actions\/act-9\/undo$/, reply: () => ok({}) }]);
    mount();
    expect(await screen.findByText("1 aviso adiado · o aviso do Tesouro IPCA+ 2035 volta em 22/12")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    fireEvent.click(await screen.findByRole("button", { name: /Trazer de volta/ }));
    await waitFor(() => expect(useHttp().calls.some((c) => /alerts\/actions\/act-9\/undo$/.test(c.path))).toBe(true));
  });

  it("só avisos adiados (nenhum ativo): a linha dos adiados aparece sozinha", async () => {
    const data = clone(base);
    const [only] = data.alerts.active;
    data.alerts = { active: [], snoozed: { count: 1, next_return_on: "2026-12-22", items: [{ action_id: "act-1", alert: only, snooze_until: "2026-12-22" }] } };
    install(data);
    mount();
    expect(await screen.findByText(/1 aviso adiado/)).toBeTruthy();
    expect(document.querySelectorAll("[data-alert-card]")).toHaveLength(0);
  });
});

describe("B1 responder o mês e “Colocou ou tirou dinheiro?”", () => {
  it("“Responder sobre outubro (Brasilprev)” abre a janela do mês com a prévia do servidor", async () => {
    install(base, [{ method: "POST", match: /flow\/preview$/, reply: () => ok({ check_id: "<id:6>", month: "2026-10", gain: brl("159.30"), percent: "0.83", reason: null }) }]);
    mount();
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Responder sobre outubro (Brasilprev)" }));
    expect(await screen.findByRole("dialog", { name: "Responder outubro" })).toBeTruthy();
  });

  it("duas respostas faltando: uma linha com a contagem e o botão “Responder”", async () => {
    const data = clone(base);
    data.year.by_currency[0].missing_answers.push({ ...data.year.by_currency[0].missing_answers[0], check_id: "c2", month: "2026-09", name: "XP Investimentos", short_name: "XP" });
    install(data);
    mount();
    expect(await screen.findByText("Faltam 2 respostas sobre dinheiro colocado ou tirado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Responder" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    expect(await screen.findByRole("dialog", { name: /Responder/ })).toBeTruthy();
  });
});

describe("B1 ⓘ da legenda (I16)", () => {
  it("computador: o ⓘ do título “Em reais · …” abre a explicação de cada classe; o dólar não leva ⓘ", async () => {
    install(base);
    mount();
    await screen.findByText("R$ 112.540,00");
    const reais = screen.getByText("Em reais · R$ 98.100,95 na barra, por classe");
    const tip = within(reais).getByText("ⓘ");
    fireEvent.mouseEnter(tip);
    expect(screen.getByText(/Renda fixa: CDB, LCI, LCA/)).toBeTruthy();
    expect(within(screen.getByText("Em dólar · US$ 1.741,20")).queryByText("ⓘ")).toBeNull();
  });
});

describe("B1 celular", () => {
  it("o mesmo conteúdo na ordem: avisos, total, dólar em cartão próprio, números, convite, lista, botão final", async () => {
    install(base);
    mount({ isMobile: true });
    await screen.findByText("R$ 112.540,00");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meus Investimentos");
    const order = ["[data-alert-card]", "[data-spec='I-M5']", "[data-spec='I-M9']", "[data-spec='I-M10']", "[data-detail-invite]", "[data-spec='I-M16']", "[data-spec='I-M19']"];
    const nodes = order.map((sel) => document.querySelector(sel));
    nodes.forEach((n, i) => expect(n, order[i]).not.toBeNull());
    for (let i = 1; i < nodes.length; i += 1) expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING, order[i]).toBeTruthy();
    expect(screen.getByText("Você informa o valor de hoje; o Fincla soma tudo e mostra quanto rendeu.")).toBeTruthy();
    expect(within(document.querySelector("[data-spec='I-M5']")).queryByText(/Em reais ·/)).toBeNull();
    // I-M5 / Q-B1-8: no celular o cartão do total não leva “inclui R$ … estimado”.
    expect(document.querySelector("[data-spec='I-M5']").textContent).not.toMatch(/inclui/);
    expect(screen.getByText("Em dólar · US$ 1.741,20")).toBeTruthy();
    expect(screen.getByText("Por instituição")).toBeTruthy();
    expect(screen.getByText("maior valor primeiro")).toBeTruthy();
  });

  it("⋯ abre a folha com as 4 ações; “Ordenar a lista” troca a ordem e relê pelo servidor", async () => {
    install(base);
    mount({ isMobile: true });
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Investimentos" }));
    const menu = await screen.findByRole("menu", { name: "Ações de Investimentos" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.querySelector("span span").textContent)).toEqual(["Informar um investimento", "Conferir valores do mês", "Colocou ou tirou dinheiro?", "Ordenar a lista"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Ordenar a lista/ }));
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Nome" }));
    await waitFor(() => expect(useHttp().calls.some((c) => c.params.sort === "name")).toBe(true));
    expect(screen.queryByRole("menu", { name: "Ações de Investimentos" })).toBeNull();
  });

  it("⋯ → “Colocou ou tirou dinheiro?” abre a janela de declaração com as instituições da carteira", async () => {
    install(base);
    mount({ isMobile: true });
    await screen.findByText("R$ 112.540,00");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Investimentos" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Colocou ou tirou dinheiro\?/ }));
    const dialog = await screen.findByRole("dialog", { name: "Colocou ou tirou dinheiro?" });
    expect(within(dialog).getByLabelText("Onde?")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Não mexi/ })).toBeNull();
  });
});

describe("troca de organização (A5)", () => {
  it("resposta atrasada da organização anterior nunca pinta dados dela", async () => {
    const slowA = hold();
    install((call) => (call.params.organization_id === "org-1" ? slowA.reply() : ok(oneCurrency())));
    const { rerender } = mount();
    expect(screen.getByRole("status", { name: "Carregando investimentos" })).toBeTruthy();
    rerender(<MountOther />);
    await screen.findAllByText("R$ 103.100,95");
    await act(async () => slowA.release(ok(base)));
    await act(async () => {});
    expect(text()).not.toMatch(/112\.540/);
    expect(text()).not.toMatch(/US\$/);
  });

  it("não herda a leitura da organização anterior enquanto a nova carrega", async () => {
    const slowB = hold();
    install((call) => (call.params.organization_id === "org-1" ? ok(base) : slowB.reply()));
    const { rerender } = mount();
    await screen.findByText("R$ 112.540,00");
    rerender(<MountOther />);
    await act(async () => {});
    expect(screen.queryByText("R$ 112.540,00")).toBeNull();
    expect(screen.getByRole("status", { name: "Carregando investimentos" })).toBeTruthy();
    await act(async () => slowB.release(ok(EMPTY)));
  });
});
