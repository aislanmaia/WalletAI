// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetOrganization } from "../../../cards/model/hooks/requestKey.js";
import { MobileChromeContext } from "../../../../layouts/mobileChrome.js";
import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { installHttp, ok, fail, hold } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { InvestmentDetailScreen } from "../InvestmentDetailScreen.jsx";
import { cdb, itub4, money } from "./detailFixtures.js";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
afterEach(async () => { http?.uninstall(); clearPortfolioNotice(); await flush(); cleanup(); forgetOrganization("org-1"); forgetOrganization("org-2"); });

const INSTITUTION = { account_id: "acc-xp", name: "XP Investimentos", short_name: "XP", pending_new_money: { amount: money("1000.00"), since: "2026-12-05", items: [] } };
const UNDO = { method: "POST", path: "/v1/investments/positions/pos-cdb/restore", body: null };

function routes({ position = cdb(), institution = INSTITUTION, extra = [] } = {}) {
  const id = position.position_id;
  return [
    ...extra,
    { method: "GET", match: new RegExp(`^/investments/positions/${id}$`), reply: () => ok(position) },
    { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(institution) },
    { method: "DELETE", match: new RegExp(`^/investments/positions/${id}$`), reply: () => ok({ position_id: id, deleted: true, undo: UNDO }) },
    { method: "POST", match: new RegExp(`^/investments/positions/${id}/restore$`), reply: () => ok({ position_id: id, deleted: false, undo: null }) },
  ];
}

async function open({ position = cdb(), isMobile = false, props = {}, routeOptions = {} } = {}) {
  http = installHttp(routes({ position, ...routeOptions }));
  const onNavigate = vi.fn();
  const view = render(<InvestmentDetailScreen organizationId="org-1" positionId={position.position_id} isMobile={isMobile} onNavigate={onNavigate} {...props} />);
  await screen.findByRole("heading", { level: 1 });
  return { onNavigate, ...view };
}
/** O texto visível do nó, com um espaço entre os trechos de elementos vizinhos (`textContent` cola “Tipo” em “CDB”). */
const text = (node) => {
  const parts = [];
  const walk = (n) => { if (n.nodeType === 3) parts.push(n.nodeValue); else n.childNodes.forEach(walk); };
  walk(node);
  return parts.join(" ").replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
};

describe("estados da página (B6 §5)", () => {
  it("carregando 1ª visita: esqueleto com o cabeçalho; depois o conteúdo", async () => {
    http = installHttp(routes());
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />);
    expect(screen.getByTestId("investment-detail-loading")).toBeInTheDocument();
    await screen.findByRole("heading", { level: 1, name: "CDB XP 110% do CDI" });
    expect(screen.queryByTestId("investment-detail-loading")).toBeNull();
  });

  it("revisita: mostra o que já tinha e atualiza em silêncio (sem esqueleto)", async () => {
    await open();
    cleanup();
    const gate = hold();
    http.uninstall();
    http = installHttp(routes({ extra: [{ method: "GET", match: /^\/investments\/positions\/pos-cdb$/, reply: gate.reply }] }));
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />);
    expect(screen.queryByTestId("investment-detail-loading")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "CDB XP 110% do CDI" })).toBeInTheDocument();
    gate.release(ok(cdb()));
    await flush();
  });

  it("404: texto e Voltar para Meus Investimentos", async () => {
    http = installHttp([{ method: "GET", match: /^\/investments\/positions\//, reply: () => fail(404, { error: "POSITION_NOT_FOUND", params: {} }) }]);
    const onNavigate = vi.fn();
    render(<InvestmentDetailScreen organizationId="org-1" positionId="gone" onNavigate={onNavigate} />);
    expect(await screen.findByText("Este investimento não existe mais.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onNavigate).toHaveBeenCalledWith("/investments");
  });

  it("erro: “—” nos números, erro nas conferências, e Tentar de novo recarrega", async () => {
    let fails = true;
    http = installHttp([{ method: "GET", match: /^\/investments\/positions\/pos-cdb$/, reply: () => (fails ? fail(500) : ok(cdb())) }, ...routes().slice(1)]);
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />);
    expect(await screen.findByText(/Não foi possível carregar os números\./)).toBeInTheDocument();
    expect(screen.getByText("Não foi possível carregar as conferências.")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-kpi-number]")).toHaveLength(3);
    for (const n of document.querySelectorAll("[data-kpi-number]")) expect(n.textContent).toBe("—");
    fails = false;
    fireEvent.click(screen.getAllByRole("button", { name: "Tentar de novo" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "CDB XP 110% do CDI" })).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível carregar os números/)).toBeNull();
  });

  it("troca de organização (tela isolada): nunca mostra dado da anterior; o redirect A5 é da página", async () => {
    const { onNavigate, rerender } = await open();
    http.uninstall();
    http = installHttp([{ method: "GET", match: /./, reply: () => hold().reply() }]);
    rerender(<InvestmentDetailScreen organizationId="org-2" positionId="pos-cdb" onNavigate={onNavigate} />);
    expect(document.querySelector("[data-value]")).toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByTestId("investment-detail-loading")).toBeInTheDocument();
  });

  it("toda leitura leva a organização", async () => {
    await open();
    expect(http.calls.filter((c) => c.method === "GET").every((c) => c.params.organization_id === "org-1")).toBe(true);
  });
});

describe("renda fixa · CDB (computador, mesmos dados da prancha)", () => {
  it("cabeçalho: voltar, nome, tipo, valor, selo de vencimento, origem", async () => {
    await open();
    expect(screen.getByRole("button", { name: "‹ XP Investimentos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("CDB XP 110% do CDI");
    expect(document.querySelector("[data-type-tag]")).toHaveTextContent("CDB");
    expect(document.querySelector("[data-value]")).toHaveTextContent("R$ 34.180,42");
    expect(document.querySelector("[data-maturity-tag]")).toHaveTextContent("vence em 25 dias");
    expect(text(document.querySelector("[data-origin]"))).toBe("conferido em 30/11 · XP Investimentos");
  });

  it("3 números: golden 13,93% / 0,58% / vence em 25 dias, aviso 10/12", async () => {
    await open();
    const cards = [...document.querySelectorAll("[data-kpi]")].map(text);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toContain("RENDEU DESDE QUE VOCÊ APLICOU (09/01/2025)");
    expect(cards[0]).toContain("+13,93%");
    expect(cards[0]).toContain("ganho R$ 4.180,42 · aplicado R$ 30.000,00");
    expect(cards[1]).toContain("RENDEU EM NOVEMBRO");
    expect(cards[1]).toContain("+0,58%");
    expect(cards[1]).toContain("+R$ 197,10 · sem dinheiro colocado ou tirado (aplicação única)");
    expect(cards[2]).toContain("VENCE EM 09/01/2027");
    expect(cards[2]).toContain("em 25 dias");
    expect(cards[2]).toContain("aviso enviado em 10/12");
  });

  it("“o que avisar ›” leva para o Perfil", async () => {
    const { onNavigate } = await open();
    fireEvent.click(screen.getByRole("button", { name: "o que avisar ›" }));
    expect(onNavigate).toHaveBeenCalledWith("/profile/account");
  });

  it("gráfico: título, períodos, nota sem ponto estimado (instituição com dinheiro novo) e período troca sem esqueleto", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Valor em cada conferência" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Gráfico de linha do valor mês a mês" })).toBeInTheDocument();
    expect(await screen.findByText("Sem ponto estimado: você não colocou dinheiro neste investimento depois de 30/11.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "12 meses" }));
    expect(screen.queryByTestId("investment-detail-loading")).toBeNull();
    expect(screen.getByRole("button", { name: "12 meses" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sem dinheiro novo na instituição: a nota do gráfico não aparece", async () => {
    await open({ routeOptions: { institution: { ...INSTITUTION, pending_new_money: null } } });
    await flush();
    expect(screen.queryByText(/Sem ponto estimado/)).toBeNull();
  });

  it("Condições na ordem da prancha, com o link da instituição", async () => {
    const { onNavigate } = await open();
    const rows = [...document.querySelectorAll("[data-block='conditions'] [data-row]")].map(text);
    expect(rows).toEqual([
      "Tipo CDB", "Classe Renda fixa", "Quanto rende 110% do CDI", "Aplicado R$ 30.000,00 em 09/01/2025", "Vence em 09/01/2027",
      "Tirar o dinheiro só no vencimento", "Instituição XP Investimentos ›",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "XP Investimentos ›" }));
    expect(onNavigate).toHaveBeenCalledWith("/accounts/acc-xp");
  });

  it("Conferências: 4 linhas, mais recente primeiro, fórmula e “sem dados” na 1ª com ⓘ", async () => {
    await open();
    const block = document.querySelector("[data-block='checks']");
    expect(within(block).getByText("rendeu = valor − anterior − o que você colocou")).toBeInTheDocument();
    const rows = [...block.querySelectorAll("[data-check-row]")].map(text);
    expect(rows).toEqual([
      "30/11 R$ 34.180,42 ▲ +R$ 197,10 · 0,58%", "31/10 R$ 33.983,32 ▲ +R$ 195,97 · 0,58%", "30/09 R$ 33.787,35 ▲ +R$ 194,84 · 0,58%",
      "31/08 R$ 33.592,51 sem dados para calcular ⓘ",
    ]);
    const tip = within(block).getByRole("button", { name: "Por que sem dados?" });
    fireEvent.mouseEnter(tip.parentElement);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Primeira conferência: não há mês anterior para comparar");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("ⓘ do cartão 1 explica por que é maior que o rendimento de XP desde 31/08", async () => {
    await open();
    const info = within(document.querySelector("[data-kpi]")).getByRole("button", { name: "Sobre este número" });
    fireEvent.focus(info);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Conta o tempo todo desde a aplicação, por isso é maior que o rendimento de XP desde 31/08.");
  });

  it("autoria de terceiros aparece depois da data de cada conferência (nunca a própria)", async () => {
    const base = cdb();
    await open({ position: { ...base, author_label: { kind: "connector", name: null, consultant: false }, valuations: [{ ...base.valuations[0], author_label: { kind: "consultant", name: "Ricardo" } }, ...base.valuations.slice(1)] } });
    const rows = [...document.querySelectorAll("[data-check-row]")].map(text);
    expect(rows[0]).toContain("30/11 · por Ricardo");
    expect(rows[1]).not.toContain("por ");
    expect(text(document.querySelector("[data-origin]"))).toContain("por um assistente de IA conectado");
  });

  it("valor estimado: selo “estimado” no lugar do “conferido em”", async () => {
    await open({ position: cdb({ value_status: "estimated" }) });
    expect(document.querySelector("[data-origin] [data-origin-tag='estimated']")).toHaveTextContent("estimado");
    expect(text(document.querySelector("[data-origin]"))).not.toContain("conferido em");
  });
});

describe("renda fixa · celular (390)", () => {
  it("mesmo conteúdo em outro arranjo: selos, nome, valor, botão, dois números, sem cartão de vencimento", async () => {
    await open({ isMobile: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("CDB XP 110% do CDI");
    expect(document.querySelector("[data-maturity-tag]")).toHaveTextContent("vence em 25 dias");
    expect(document.querySelector("[data-value]")).toHaveTextContent("R$ 34.180,42");
    expect(text(document.querySelector("[data-origin]"))).toBe("conferido em 30/11");
    expect(screen.getByRole("button", { name: "Conferir valor" })).toBeInTheDocument();
    const cards = [...document.querySelectorAll("[data-kpi]")].map(text);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("DESDE QUE VOCÊ APLICOU (09/01/2025)");
    expect(cards[0]).toContain("+13,93%");
    expect(cards[0]).toContain("ganho R$ 4.180,42");
    expect(cards[1]).toContain("EM NOVEMBRO");
    expect(cards[1]).toContain("+0,58%");
    expect(screen.queryByText(/VENCE EM 09/)).toBeNull();
    expect(screen.getByText("Um ponto por conferência.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "6 m" })).toBeInTheDocument();
  });
});

describe("ação (ITUB4, celular): ausência ≠ zero e ⓘ aberto", () => {
  it("desde a compra +23,33% com dividendos (nunca 16,67%); por mês sem dados; sem gráfico", async () => {
    await open({ position: itub4(), isMobile: true });
    const cards = [...document.querySelectorAll("[data-kpi]")].map(text);
    expect(cards[0]).toContain("DESDE A COMPRA");
    expect(cards[0]).toContain("+23,33%");
    expect(cards[0]).toContain("ganho R$ 700,00, com R$ 200,00 de dividendos");
    expect(document.body.textContent).not.toContain("16,67");
    expect(cards[1]).toContain("POR MÊS");
    expect(cards[1]).toContain("sem dados para calcular");
    expect(document.body.textContent).not.toContain("0,00%");
    expect(document.querySelector("[data-block='chart']")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ITUB4 · 100 ações");
  });

  it("ⓘ abre e fecha o quadro com o texto da SPEC", async () => {
    await open({ position: itub4(), isMobile: true });
    expect(document.querySelector("[role='note']")).toBeNull();
    const info = within(document.querySelectorAll("[data-kpi]")[1]).getByRole("button", { name: "Por que sem dados?" });
    fireEvent.click(info);
    const box = document.querySelector("[role='note']");
    expect(text(box)).toBe("Por que “sem dados”? Você informou o valor de ITUB4 em 30/11. O quanto rendeu no mês precisa de duas conferências: aparece depois da próxima, em dezembro.");
    expect(info).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(info);
    expect(document.querySelector("[role='note']")).toBeNull();
  });

  it("Condições da ação", async () => {
    await open({ position: itub4(), isMobile: true });
    const rows = [...document.querySelectorAll("[data-block='conditions'] [data-row]")].map(text);
    expect(rows).toEqual(expect.arrayContaining(["Quantidade 100 ações", "Preço médio R$ 30,00", "Custo R$ 3.000,00", "Preço de hoje R$ 35,00", "Dividendos recebidos R$ 200,00"]));
  });

  it("conferência única: a linha diz sem dados e a data", async () => {
    await open({ position: itub4(), isMobile: true });
    expect([...document.querySelectorAll("[data-check-row]")].map(text)).toEqual(["30/11 R$ 3.500,00 sem dados para calcular ⓘ"]);
  });
});

describe("cripto e outra moeda sem cotação", () => {
  const btc = () => itub4({
    position_id: "pos-btc", name: "BTC · 0,0052", asset_class: "crypto", product_type: "crypto", currency: "BRL", value: money("3120.00"),
    conditions: { ...itub4().conditions, product_type: "crypto", ticker: "BTC", quantity: "0.0052", average_price: null, cost: null, unit_price: money("600000.00"), dividends_received: null },
    since_applied: { method: "cost_basis_return", gain: null, percent: null, includes_dividends: null, reason: { code: "MISSING_COST", params: {} } },
  });
  it("cripto: quantidade com a moeda; sem custo, sem dados (nunca 0,00%)", async () => {
    await open({ position: btc() });
    expect(text(document.querySelector("[data-row='quantity']"))).toBe("Quantidade 0,0052 BTC");
    const first = text(document.querySelector("[data-kpi]"));
    expect(first).toContain("sem dados para calcular");
    expect(first).not.toContain("0,00");
  });

  it("IVV em US$: tudo na moeda do investimento, nada em real (R-DI10)", async () => {
    const usd = (a) => money(a, "USD");
    const ivv = cdb({
      position_id: "pos-ivv", name: "IVV", currency: "USD", asset_class: "equity", product_type: "etf", value: usd("1741.20"), maturity: null, institution_name: "Avenue", institution_short_name: "Avenue", account_id: "acc-av",
      conditions: { ...cdb().conditions, product_type: "etf", yield_kind: null, applied_amount: usd("1500.00"), maturity_on: null, liquidity: null },
      since_applied: { method: "simple_return", gain: usd("241.20"), percent: "16.08", includes_dividends: null, reason: null },
      last_month: null, chart: [], valuations: [{ ...cdb().valuations[0], value: usd("1741.20"), gain: null, percent: null, reason: { code: "FIRST_VALUATION", params: {} } }],
    });
    await open({ position: ivv });
    expect(document.querySelector("[data-value]")).toHaveTextContent("US$ 1.741,20");
    expect(document.body.textContent).not.toContain("R$");
    expect(text(document.querySelector("[data-kpi]"))).toContain("ganho US$ 241,20 · aplicado US$ 1.500,00");
  });
});

describe("Excluir (B6 §6)", () => {
  async function askDelete() {
    const view = await open();
    fireEvent.click(screen.getByRole("button", { name: "Mais ações: excluir" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    return view;
  }

  it("pergunta com o texto da SPEC; Cancelar não apaga nada", async () => {
    await askDelete();
    const dialog = await screen.findByRole("dialog", { name: "Excluir CDB XP 110% do CDI?" });
    expect(dialog).toHaveTextContent("Sai da carteira e dos totais. O histórico de conferências vai junto.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("Excluir → aviso “… saiu da carteira.” com Desfazer, volta para a instituição; Desfazer chama o restore do servidor", async () => {
    const { onNavigate } = await askDelete();
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));
    expect(await screen.findByText("CDB XP 110% do CDI saiu da carteira.")).toBeInTheDocument();
    expect(onNavigate).toHaveBeenCalledWith("/accounts/acc-xp");
    expect(http.calls.some((c) => c.method === "DELETE" && c.params.organization_id === "org-1")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && /\/restore$/.test(c.path))).toBe(true));
  });

  it("depois de excluir não aparece o 404 da leitura seguinte (a tela já está saindo)", async () => {
    await askDelete();
    http.uninstall();
    http = installHttp([...routes().slice(0, 0), { method: "GET", match: /^\/investments\/positions\//, reply: () => fail(404, { error: "POSITION_NOT_FOUND", params: {} }) }, { method: "DELETE", match: /./, reply: () => ok({ position_id: "pos-cdb", deleted: true, undo: UNDO }) }]);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Excluir" }));
    await screen.findByText("CDB XP 110% do CDI saiu da carteira.");
    await flush();
    expect(screen.queryByText("Este investimento não existe mais.")).toBeNull();
  });

  it("falha ao excluir: texto de erro e a janela fica", async () => {
    await askDelete();
    http.uninstall();
    http = installHttp([{ method: "DELETE", match: /./, reply: () => fail(500) }]);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Excluir" }));
    expect(await screen.findByText("Não foi possível salvar. Tente de novo.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("celular: ⋯ da barra registra Editar e Excluir (danger)", async () => {
    // O topo do celular é do shell; aqui só se garante que a tela segue de pé sem o provedor (sem erro).
    await open({ isMobile: true });
    expect(screen.getByRole("button", { name: "Conferir valor" })).toBeInTheDocument();
  });
});

describe("Editar e voltar", () => {
  it("Editar abre o cadastro completo em modo edição", async () => {
    const { onNavigate } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(onNavigate).toHaveBeenCalledWith("/investments/new/complete", { edit: "pos-cdb" });
  });
  it("voltar vai para a instituição; sem instituição vai para Meus Investimentos", async () => {
    const first = await open();
    fireEvent.click(screen.getByRole("button", { name: "‹ XP Investimentos" }));
    expect(first.onNavigate).toHaveBeenCalledWith("/accounts/acc-xp");
    cleanup();
    http.uninstall();
    const second = await open({ position: cdb({ account_id: null, institution_name: null, institution_short_name: null }) });
    fireEvent.click(screen.getByRole("button", { name: "‹ Meus Investimentos" }));
    expect(second.onNavigate).toHaveBeenCalledWith("/investments");
    expect(text(document.querySelector("[data-row='institution']"))).toBe("Instituição sem instituição");
  });
});

describe("“Conferir valor” abre a folha DI15 (P11), não o lote", () => {
  const valuation = { status: 201, data: { valuation_id: "val-9", position: cdb({ value: money("34400.00"), valued_on: "2026-12-15" }), last_month: null, undo: { method: "POST", path: "/v1/investments/positions/pos-cdb/valuations/val-9/undo", body: null } } };
  const save = (reply = () => valuation) => ({ method: "POST", match: /^\/investments\/positions\/pos-cdb\/valuations$/, reply });
  const undoRoute = { method: "POST", match: /\/valuations\/val-9\/undo$/, reply: () => ok({ valuation_id: "val-9", undone: true, position: cdb() }) };
  const typeValue = (value) => fireEvent.change(screen.getByLabelText("Valor de hoje"), { target: { value } });

  async function openSheet(options = {}) {
    const view = await open({ routeOptions: { extra: [save(options.save), undoRoute] }, ...options.open });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    await screen.findByRole("dialog", { name: options.title ?? "Valor de hoje deste investimento" });
    return view;
  }

  it("título, subtítulo, ajuda, data de hoje e nota do total da instituição", async () => {
    await openSheet();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("CDB XP 110% do CDI · XP");
    expect(dialog).toHaveTextContent("O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).");
    expect(dialog).toHaveTextContent("O total de XP continua vindo da conferência do mês.");
    expect(dialog).toHaveTextContent("hoje");
    expect(http.calls.some((c) => /\/investments\/checks/.test(c.path))).toBe(false);
  });

  it("vazio não salva: Informe o valor de hoje.", async () => {
    await openSheet();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe o valor de hoje.")).toBeInTheDocument();
    expect(http.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("salvar: E10 com {value, as_of}, Idempotency-Key, aviso “Valor salvo” com Desfazer; a instituição não é tocada", async () => {
    await openSheet();
    typeValue("34.400,00");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Valor salvo")).toBeInTheDocument();
    const call = http.calls.find((c) => /valuations$/.test(c.path));
    expect(call.data).toEqual({ value: "34400.00", as_of: "2026-12-15" });
    expect(call.params.organization_id).toBe("org-1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.calls.filter((c) => c.method !== "GET").map((c) => c.path)).toEqual(["/investments/positions/pos-cdb/valuations"]);
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(http.calls.some((c) => /valuations\/val-9\/undo$/.test(c.path))).toBe(true));
  });

  it("salvar relê a posição (números novos sem recarregar a página)", async () => {
    await openSheet();
    const before = http.count(/^\/investments\/positions\/pos-cdb$/);
    typeValue("34.400,00");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    await screen.findByText("Valor salvo");
    await waitFor(() => expect(http.count(/^\/investments\/positions\/pos-cdb$/)).toBeGreaterThan(before));
  });

  it("422 de data fica no campo de data com o texto de A8", async () => {
    await openSheet({ save: () => fail(422, { error: "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST", params: { last_checked_on: "2026-11-30" } }) });
    typeValue("34.400,00");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("A data não pode ser antes da última conferência (30/11).")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Valor salvo")).toBeNull();
  });

  it("422 de valor obrigatório fica no campo do valor", async () => {
    await openSheet({ save: () => fail(422, { error: "INVESTMENT_FIELD_REQUIRED", params: { field: "value" } }) });
    typeValue("1,00");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe o valor de hoje.")).toBeInTheDocument();
  });

  it("ação: “Preço de hoje”, quantidade lida, grava unit_price; prévia do servidor mostra o valor e nunca o de um preço antigo", async () => {
    const second = hold();
    let previews = 0;
    const preview = { method: "POST", match: /^\/investments\/positions\/preview$/, reply: (call) => {
      previews += 1;
      return call.data.unit_price === "36.00" ? ok({ value: money("3600.00") }) : second.reply();
    } };
    const itubSave = { method: "POST", match: /^\/investments\/positions\/pos-itub4\/valuations$/, reply: () => ({ status: 201, data: { valuation_id: "val-1", position: itub4(), last_month: null, undo: null } }) };
    http = installHttp([...routes({ position: itub4() }), preview, itubSave]);
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-itub4" onNavigate={() => {}} />);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    const dialog = await screen.findByRole("dialog", { name: "Preço de hoje" });
    expect(dialog).toHaveTextContent("ITUB4 · 100 ações · XP");
    expect(dialog).toHaveTextContent("100 ações");
    expect(dialog).not.toHaveTextContent("antes do imposto");
    fireEvent.change(screen.getByRole("textbox", { name: "Preço de hoje" }), { target: { value: "36,00" } });
    await waitFor(() => expect(dialog).toHaveTextContent("100 ações · R$ 3.600,00"));
    fireEvent.change(screen.getByRole("textbox", { name: "Preço de hoje" }), { target: { value: "37,00" } });
    expect(dialog).not.toHaveTextContent("R$ 3.600,00");
    await waitFor(() => expect(previews).toBe(2));
    expect(dialog).not.toHaveTextContent("R$ 3.600,00");
    second.release(ok({ value: money("3700.00") }));
    await waitFor(() => expect(dialog).toHaveTextContent("100 ações · R$ 3.700,00"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(http.calls.find((c) => /valuations$/.test(c.path))?.data).toEqual({ unit_price: "37.00", as_of: "2026-12-15" }));
  });

  it("visão da consultora: faixa “Alterando a conta de …” dentro da folha", async () => {
    const view = (children) => <ClientViewContext.Provider value={{ isClientView: true, status: "ready", clientName: "Camila Andrade", clientFirstName: "Camila", organizationId: "org-1" }}>{children}</ClientViewContext.Provider>;
    http = installHttp(routes());
    render(view(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />));
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    expect(await screen.findByTestId("client-account-strip")).toHaveTextContent("Alterando a conta de");
  });

  it("celular: a folha abre pelo botão de largura total", async () => {
    http = installHttp(routes());
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" isMobile onNavigate={() => {}} />);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    expect(await screen.findByRole("dialog", { name: "Valor de hoje deste investimento" })).toBeInTheDocument();
  });
});

describe("topo e menu do celular (DI-M1, DI-M8: desenhados pelo shell)", () => {
  it("registra título, voltar para a instituição e o menu Editar / Excluir; Excluir abre a confirmação", async () => {
    http = installHttp(routes());
    const api = { setTop: vi.fn(), setMenu: vi.fn(), setSelection: vi.fn(), setScroller: vi.fn() };
    const onNavigate = vi.fn();
    render(<MobileChromeContext.Provider value={api}><InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" isMobile onNavigate={onNavigate} /></MobileChromeContext.Provider>);
    await screen.findByRole("heading", { level: 1 });
    const top = api.setTop.mock.calls.map((c) => c[0]).filter(Boolean).pop();
    expect(top.title).toBe("CDB XP 110% do CDI");
    expect(top.back.label).toBe("XP Investimentos");
    const menu = api.setMenu.mock.calls.map((c) => c[0]).filter(Boolean).pop();
    expect(menu.map((a) => a.label)).toEqual(["Editar", "Excluir"]);
    expect(menu[1].danger).toBe(true);
    act(() => { menu[1].onRun(); });
    expect(await screen.findByText("Excluir CDB XP 110% do CDI?")).toBeInTheDocument();
    act(() => { menu[0].onRun(); });
    expect(onNavigate).toHaveBeenCalledWith("/investments/new/complete", { edit: "pos-cdb" });
  });
});

describe("review #514", () => {
  it("403: texto de sem acesso e nenhum “Tentar de novo”", async () => {
    http = installHttp([{ method: "GET", match: /^\/investments\/positions\//, reply: () => fail(403, { error: "FORBIDDEN", params: {} }) }]);
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-cdb" onNavigate={() => {}} />);
    expect(await screen.findByText("Você não tem acesso a este investimento.")).toBeInTheDocument();
    expect(screen.queryByText("Tentar de novo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("ⓘ no computador: com o mouse em cima, o 2º clique fecha a dica", async () => {
    const user = userEvent.setup();
    await open({ position: itub4() });
    const info = within(document.querySelectorAll("[data-kpi]")[1]).getByRole("button", { name: "Por que sem dados?" });
    await user.click(info);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    await user.click(info);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it.each([["0,000123", "0.000123"], ["1.234,56", "1234.56"], ["0.005", "0.005"], ["36,00", "36.00"]])("preço unitário %s segue para a API como %s (sem arredondar em 2 casas)", async (typed, wire) => {
    const save = { method: "POST", match: /^\/investments\/positions\/pos-itub4\/valuations$/, reply: () => ({ status: 201, data: { valuation_id: "val-1", position: itub4(), last_month: null, undo: null } }) };
    const preview = { method: "POST", match: /^\/investments\/positions\/preview$/, reply: () => ok({ value: money("3600.00") }) };
    http = installHttp([...routes({ position: itub4() }), preview, save]);
    render(<InvestmentDetailScreen organizationId="org-1" positionId="pos-itub4" onNavigate={() => {}} />);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Conferir valor" }));
    const dialog = await screen.findByRole("dialog", { name: "Preço de hoje" });
    const field = screen.getByRole("textbox", { name: "Preço de hoje" });
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.blur(field);
    expect(field).toHaveValue(typed);
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(http.calls.find((c) => /valuations$/.test(c.path))?.data).toEqual({ unit_price: wire, as_of: "2026-12-15" }));
  });
});
