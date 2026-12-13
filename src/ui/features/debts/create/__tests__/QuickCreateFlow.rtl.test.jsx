// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { QuickCreateFlow } from "../QuickCreateFlow.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { hold } from "../../model/hooks/__tests__/debtHttpDouble.js";
import { ACCOUNT, QUICK_PREVIEW_DECLARED, QUICK_PREVIEW_OFFER, installCreateHttp, fail, ok, fixtures } from "./createHarness.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const TODAY = "2026-12-05";
const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<QuickCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} {...props} />);
  return { navigate };
};
const dialog = () => screen.getByRole("dialog");
const header = () => within(dialog()).getByText(/^Cadastro rápido · passo/);
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const pickType = (name) => fireEvent.click(screen.getByRole("radio", { name }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const typeDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function reachInstallments({ balance = "" } = {}) {
  pickType(/^Empréstimo/); next();
  typeInto("Com quem · banco, financeira ou pessoa", "Financeira Exemplo"); next();
  if (balance) typeInto("Saldo que o banco mostra", balance);
  next();
  await screen.findByRole("heading", { name: "E as parcelas?" });
}
async function fillInstallments({ installment = "612,40", remaining = "13", due = "05/01/2027" } = {}) {
  typeInto("Valor da parcela", installment); typeInto("Quantas faltam", remaining); typeDate("Próximo vencimento", due);
  next();
  await screen.findByRole("heading", { name: "De onde sai a parcela?" });
}

describe("passos e contagem (R-CR6)", () => {
  it("sem recorrência candidata são 6 passos; revisão é o último", async () => {
    http = installCreateHttp();
    mount();
    await waitFor(() => expect(header().textContent).toBe("Cadastro rápido · passo 1 de 6"));
    expect(http.count(/adoption-candidates$/)).toBe(1);
    expect(screen.getByRole("progressbar", { name: "Passo 1 de 6" })).toBeTruthy();
  });

  it("com candidata são 7 passos (carregam no passo 1, sem filtro e com as dispensadas)", async () => {
    http = installCreateHttp({ candidates: fixtures.adoption_candidates });
    mount();
    await waitFor(() => expect(header().textContent).toBe("Cadastro rápido · passo 1 de 7"));
    expect(http.calls.find((c) => /adoption-candidates$/.test(c.path)).params).toEqual({ organization_id: "org-1", include_dismissed: true });
  });
});

describe("passo 1 a 4 (CR1–CR4)", () => {
  it("Continuar sem tipo mostra “Escolha o tipo.” e não avança", async () => {
    http = installCreateHttp();
    mount();
    next();
    expect(screen.getByText("Escolha o tipo.")).toBeTruthy();
    expect(header().textContent).toContain("passo 1");
    expect(screen.getByText("Cartão de crédito não entra aqui: o que é do cartão fica em Cartões e já aparece na lista.")).toBeTruthy();
  });

  it("o nome vem sugerido pelo tipo e apagar trava (R-CR2)", async () => {
    http = installCreateHttp();
    mount();
    pickType(/^Empréstimo/); next();
    expect(screen.getByLabelText("Nome").value).toBe("Empréstimo pessoal");
    typeInto("Nome", ""); next();
    expect(screen.getByText("Dê um nome para a dívida.")).toBeTruthy();
  });

  it("“Não sei, só sei a parcela” limpa e desabilita o saldo", async () => {
    http = installCreateHttp();
    mount();
    pickType(/^Empréstimo/); next(); next();
    typeInto("Saldo que o banco mostra", "100,00");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei, só sei a parcela/ }));
    const field = screen.getByLabelText("Saldo que o banco mostra");
    expect(field.value).toBe("");
    expect(field.disabled).toBe(true);
  });

  it("saldo zero: “O saldo precisa ser maior que zero.”", async () => {
    http = installCreateHttp();
    mount();
    pickType(/^Empréstimo/); next(); next();
    typeInto("Saldo que o banco mostra", "0"); next();
    expect(screen.getByText("O saldo precisa ser maior que zero.")).toBeTruthy();
  });

  it("parcelas: validações, e a caixa de total aparece quando os três estão válidos", async () => {
    http = installCreateHttp();
    mount();
    await reachInstallments();
    next();
    expect(screen.getByText("Digite o valor da parcela.")).toBeTruthy();
    expect(screen.getByText("Quantas faltam: de 1 a 600.")).toBeTruthy();
    expect(screen.getByText("Escolha a data do próximo vencimento.")).toBeTruthy();
    typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeDate("Próximo vencimento", "05/01/2027");
    expect(screen.getByText("Total a pagar: 13 × R$ 612,40 = R$ 7.961,20")).toBeTruthy();
    expect(screen.getByText("Última parcela em 05/01/2028.")).toBeTruthy();
    typeInto("Total de parcelas do contrato · opcional", "12"); next();
    expect(screen.getByText("O total não pode ser menor do que as parcelas que faltam.")).toBeTruthy();
  });
});

describe("conta (CR5) e estados", () => {
  it("lista as contas ativas; sem escolher trava com a mensagem", async () => {
    http = installCreateHttp();
    mount();
    await reachInstallments(); await fillInstallments();
    await screen.findByRole("radio", { name: /Conta principal/ });
    next();
    expect(screen.getByText("Escolha de onde sai a parcela.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Baixa sozinha" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("sem conta: “Cadastre uma conta antes.” + Criar conta", async () => {
    http = installCreateHttp({ accounts: [] });
    mount();
    await reachInstallments(); await fillInstallments();
    expect(await screen.findByText("Cadastre uma conta antes.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar conta" })).toBeTruthy();
  });

  it("erro nas contas: frase e Tentar de novo", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/accounts$/, reply: () => fail(500) }] });
    mount();
    await reachInstallments(); await fillInstallments();
    expect(await screen.findByText("Não foi possível carregar as contas.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });
});

describe("recorrência (CR6): obrigatória, erro não some, dispensadas", () => {
  async function toAdoption(extra = {}) {
    http = installCreateHttp({ candidates: fixtures.adoption_candidates, ...extra });
    mount();
    await waitFor(() => expect(header().textContent).toContain("de 7"));
    await reachInstallments(); await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
  }

  it("Continuar fica desabilitado sem escolha; “Não é nenhuma destas” libera; a candidata mostra a véspera", async () => {
    await toAdoption();
    const cont = screen.getByRole("button", { name: "Continuar" });
    expect(cont.disabled).toBe(true);
    const filtered = http.calls.filter((c) => /adoption-candidates$/.test(c.path)).map((c) => c.params).at(-1);
    expect(filtered).toEqual({ organization_id: "org-1", installment_amount: "612.40", due_day: 5, currency: "BRL", next_due_date: "2027-01-05", include_dismissed: true });
    expect(screen.getByText("todo dia 5 · Financing & Debt · mesmo valor e mesmo dia")).toBeTruthy();
    expect(screen.getByText("todo dia 6 · Housing · valor e dia parecidos")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Parcela Financeira/ }));
    expect(screen.getByText("A recorrência para em 04/12/2026, véspera da próxima parcela. Dali em diante, a dívida lança a parcela.")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /Ligar as saídas/ }).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: NONE_OF_THESE_NAME }));
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false);
  });

  it("erro ao buscar as candidatas: o passo aparece com a frase, Tentar de novo e “Não é nenhuma destas”", async () => {
    http = installCreateHttp({ candidates: fixtures.adoption_candidates });
    mount();
    await waitFor(() => expect(header().textContent).toContain("de 7"));
    http.uninstall();
    http = installCreateHttp({ over: [{ method: "GET", match: /adoption-candidates$/, reply: () => fail(500) }] });
    await reachInstallments(); await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    expect(await screen.findByText("Não foi possível conferir as recorrências.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: NONE_OF_THESE_NAME })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
  });
});
const NONE_OF_THESE_NAME = "Não é nenhuma destas";

describe("revisão sem saldo (CR7) e gravar (CR10)", () => {
  async function toReview(extra = {}, mountProps = {}) {
    http = installCreateHttp(extra);
    const { navigate } = mount(mountProps);
    await reachInstallments(); await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    return { navigate };
  }

  it("celular sem saldo: a linha “Juros” aparece com “—” (CR7)", async () => {
    http = installCreateHttp();
    mount({ isMobile: true });
    pickType(/^Empréstimo/); next();
    typeInto("Com quem", "Financeira Exemplo"); next(); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    expect(await screen.findByText("R$ 7.961,20")).toBeTruthy();
    expect(screen.getByText("Juros").nextSibling.textContent).toBe("—");
  });

  it("mostra os números como o E3 devolve e a nota do saldo", async () => {
    await toReview();
    expect(await screen.findByText("R$ 7.961,20")).toBeTruthy();
    expect(screen.getByText("Empréstimo pessoal · Financeira Exemplo")).toBeTruthy();
    expect(screen.getByText("13 × R$ 612,40 · próxima 05/01/2027")).toBeTruthy();
    expect(screen.getByText("Conta principal · baixa sozinha")).toBeTruthy();
    expect(screen.getByText("Sem saldo, não dá para saber a taxa. Dá para completar depois, no detalhe da dívida.")).toBeTruthy();
    expect(screen.getByText("Juros e quanto falta do emprestado").nextSibling.textContent).toBe("—");
    expect(header().textContent).toBe("Cadastro rápido · passo 6 de 6");
  });

  it("falha da prévia: aviso com Tentar de novo e o cadastro continua possível", async () => {
    await toReview({ over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => fail(500) }] });
    expect(await screen.findByText("Não foi possível calcular agora.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false);
  });

  it("Cadastrar dívida: E4 com Idempotency-Key, vai ao detalhe e o Desfazer reenvia o undo como veio", async () => {
    const undo = { method: "POST", path: "/v1/debts/debt-new/revert-create", body: { reason: "undo" } };
    const { navigate } = await toReview({ over: [
      { method: "POST", match: /^\/debts$/, reply: () => ({ status: 201, data: { id: "debt-new", name: "Empréstimo pessoal", undo } }) },
      { method: "POST", match: /\/debts\/debt-new\/revert-create$/, reply: () => ok({}) },
    ] });
    await screen.findByText("R$ 7.961,20");
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/debts/debt-new"));
    expect(http.requests.find((r) => r.method === "POST" && r.path === "/debts").key).toBeTruthy();
    const post = http.calls.find((c) => c.method === "POST" && c.path === "/debts");
    expect(post.data).toEqual({
      entry_mode: "quick", name: "Empréstimo pessoal", product_type: "personal_loan", installment_amount: "612.40", remaining_installments: 13,
      next_due_date: "2027-01-05", use_implied_rate: false, payment_account_id: "acc1", settlement_mode: "auto", counterparty_name: "Financeira Exemplo", currency: "BRL",
    });
    expect(await screen.findByText("Empréstimo pessoal cadastrado")).toBeTruthy();
    expect(document.querySelector('[data-spec="CR10"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts/debt-new/revert-create")).toBe(true));
    expect(http.calls.find((c) => c.path === "/debts/debt-new/revert-create").data).toEqual({ reason: "undo" });
    expect(http.requests.find((r) => r.path === "/debts/debt-new/revert-create").key).toBeTruthy();
    await waitFor(() => expect(navigate).toHaveBeenLastCalledWith("/debts"));
  });

  it("erro de gravação: mensagem do código e a janela fica", async () => {
    await toReview({ over: [{ method: "POST", match: /^\/debts$/, reply: () => fail(422, { error: "DEBT_ACCOUNT_REQUIRED", params: {} }) }] });
    await screen.findByText("R$ 7.961,20");
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    expect(await screen.findByText("Escolha de qual conta saiu.")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("erro sem código conhecido: “Não foi possível cadastrar. Tente de novo.”", async () => {
    await toReview({ over: [{ method: "POST", match: /^\/debts$/, reply: () => fail(500) }] });
    await screen.findByText("R$ 7.961,20");
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    expect(await screen.findByText("Não foi possível cadastrar. Tente de novo.")).toBeTruthy();
  });

  it("com recorrência adotada: E4 leva adopt_series_id e o aviso diz que ela agora é a dívida", async () => {
    http = installCreateHttp({ candidates: fixtures.adoption_candidates });
    const { navigate } = mount();
    await waitFor(() => expect(header().textContent).toContain("de 7"));
    await reachInstallments(); await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    fireEvent.click(await screen.findByRole("radio", { name: /Parcela Financeira/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    expect(await screen.findByText("“Parcela Financeira” para em 04/12/2026")).toBeTruthy();
    await screen.findByText("R$ 7.961,20");
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/debts").data.adopt_series_id).toBe("00000000-0000-4000-8000-000000000001");
    expect(await screen.findByText("“Parcela Financeira” agora é a dívida Empréstimo pessoal")).toBeTruthy();
  });
});

describe("revisão com saldo e “Usar essa taxa” (CR8, CR9, P6)", () => {
  async function toReviewWithBalance() {
    http = installCreateHttp({ preview: QUICK_PREVIEW_OFFER });
    const { navigate } = mount();
    await reachInstallments({ balance: "49.403,17" });
    await fillInstallments({ installment: "1.873,47", remaining: "36", due: "10/12/2026" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    return { navigate };
  }

  it("a oferta vem desligada, com o texto do E3, e o total ainda é “36 × R$ 1.873,47”", async () => {
    await toReviewWithBalance();
    expect(await screen.findByText("Pelos números, a taxa é ≈ 1,79% ao mês (23,73% ao ano)")).toBeTruthy();
    expect(screen.getByText("Taxa estimada pelo Fincla. Com ela, os juros aparecem; sem ela, ficam “—”.")).toBeTruthy();
    expect(screen.getByText("36 × R$ 1.873,47")).toBeTruthy();
    expect(screen.getByText("Saldo em 05/12/2026")).toBeTruthy();
    expect(screen.getByText("Juros que ainda vão correr").nextSibling.textContent).toBe("—");
    const body = http.calls.find((c) => c.path === "/debts/preview").data;
    expect(body).toMatchObject({ balance: "49403.17", balance_as_of: "2026-12-05", use_implied_rate: false });
  });

  it("Usar essa taxa: números com a taxa, a frase da última parcela e E4 com use_implied_rate; Não usar volta", async () => {
    const { navigate } = await toReviewWithBalance();
    fireEvent.click(await screen.findByRole("button", { name: "Usar essa taxa" }));
    expect(screen.getByText("Usando a taxa estimada de 1,79% ao mês")).toBeTruthy();
    expect(screen.getByText("R$ 67.444,68")).toBeTruthy();
    expect(screen.getByText("R$ 18.041,51")).toBeTruthy();
    expect(screen.getByText("35 × R$ 1.873,47 e a 36ª de R$ 1.873,23: os centavos que sobram do arredondamento caem na última, como no contrato.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Não usar ›" }));
    expect(screen.getByRole("button", { name: "Usar essa taxa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usar essa taxa" }));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/debts").data.use_implied_rate).toBe(true);
  });

  it("sem taxa achada (offer null): a nota, sem o quadro azul", async () => {
    http = installCreateHttp({ preview: { ...QUICK_PREVIEW_OFFER, implied_rate_offer: null } });
    mount();
    await reachInstallments({ balance: "49.403,17" });
    await fillInstallments({ installment: "1.873,47", remaining: "36", due: "10/12/2026" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    expect(await screen.findByText("Com esses números o Fincla não achou uma taxa. Confira o saldo e a parcela.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Usar essa taxa" })).toBeNull();
  });
});

describe("fechar e voltar", () => {
  it("‹ Voltar mantém os valores; ✕ com algo digitado pede confirmação; sem nada fecha direto", async () => {
    http = installCreateHttp();
    const { navigate } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(navigate).toHaveBeenCalledWith("/debts");
    navigate.mockClear();
    pickType(/^Empréstimo/); next();
    typeInto("Com quem · banco, financeira ou pessoa", "Banco X"); next();
    fireEvent.click(screen.getByRole("button", { name: "‹ Voltar" }));
    expect(screen.getByLabelText("Com quem · banco, financeira ou pessoa").value).toBe("Banco X");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.getByText("Sair sem cadastrar?")).toBeTruthy();
    expect(screen.getByText("O que você digitou não fica salvo.")).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continuar cadastro" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(navigate).toHaveBeenCalledWith("/debts");
  });
});

describe("celular", () => {
  it("página (sem janela): pergunta como título, passo no texto e Continuar preso", async () => {
    http = installCreateHttp();
    mount({ isMobile: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Que tipo de dívida?" })).toBeTruthy();
    expect(await screen.findByText("Cadastro rápido · passo 1 de 6")).toBeTruthy();
    expect(screen.getByText("Cartão de crédito fica em Cartões.")).toBeTruthy();
    pickType(/^Empréstimo/); next(); next();
    expect(screen.getByText("No app do banco: “saldo devedor” ou “valor para quitar”.")).toBeTruthy();
  });
});

describe("use_implied_rate só com saldo e oferta vigente (HIGH 3)", () => {
  it("aceitou a taxa e depois marcou “Não sei”: o E4 sai com use_implied_rate=false e sem saldo", async () => {
    http = installCreateHttp({ preview: QUICK_PREVIEW_OFFER });
    mount();
    pickType(/^Empréstimo/); next(); next();
    typeInto("Saldo que o banco mostra", "49.403,17"); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "1.873,47"); typeInto("Quantas faltam", "36"); typeDate("Próximo vencimento", "10/12/2026"); next();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    fireEvent.click(await screen.findByRole("button", { name: "Usar essa taxa" }));
    fireEvent.click(screen.getByText(/^Saldo em/).closest("button"));
    await screen.findByRole("heading", { name: "Quanto falta pagar?" });
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei/ }));
    next(); next(); next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
    const body = http.calls.find((c) => c.method === "POST" && c.path === "/debts").data;
    expect(body.use_implied_rate).toBe(false);
    expect(body).not.toHaveProperty("balance");
  });

  it("a prévia nova volta sem oferta: o aceite cai e o E4 não pede taxa implícita", async () => {
    let offer = true;
    http = installCreateHttp({ over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => ok(offer ? QUICK_PREVIEW_OFFER : { ...QUICK_PREVIEW_OFFER, implied_rate_offer: null }) }] });
    mount();
    pickType(/^Empréstimo/); next(); next();
    typeInto("Saldo que o banco mostra", "49.403,17"); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "1.873,47"); typeInto("Quantas faltam", "36"); typeDate("Próximo vencimento", "10/12/2026"); next();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    fireEvent.click(await screen.findByRole("button", { name: "Usar essa taxa" }));
    offer = false;
    fireEvent.click(screen.getByText(/^Saldo em/).closest("button"));
    await screen.findByRole("heading", { name: "Quanto falta pagar?" });
    typeInto("Saldo que o banco mostra", "49.000,00"); next(); next(); next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/debts").data.use_implied_rate).toBe(false);
  });
});

describe("recorrência obrigatória nunca some nem é pulada (R-CR6, MEDIUM 4)", () => {
  it("enquanto as candidatas carregam o cabeçalho já diz “de 7”", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /adoption-candidates$/, reply: gate.reply }] });
    mount();
    expect(header().textContent).toBe("Cadastro rápido · passo 1 de 7");
    gate.release(ok({ items: [] }));
    await waitFor(() => expect(header().textContent).toBe("Cadastro rápido · passo 1 de 6"));
  });

  it("erro na busca filtrada mostra o passo com a frase e “Tentar de novo”, sem escondê-lo", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /adoption-candidates$/, reply: (c) => (c.params.installment_amount ? fail(500) : ok({ items: [] })) }] });
    mount();
    await reachInstallments();
    await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    expect(screen.getByText("Não foi possível conferir as recorrências.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("candidatas que chegam depois de a pessoa já estar na revisão: “Cadastrar dívida” volta à escolha e não grava", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /adoption-candidates$/, reply: (c) => (c.params.installment_amount ? gate.reply() : ok({ items: [] })) }] });
    mount();
    await reachInstallments();
    await fillInstallments();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    gate.release(ok(fixtures.adoption_candidates));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(false);
  });
});

describe("UX no celular: calendário vazio, placeholders Ex.:, conta única e rodapé", () => {
  const toInstallmentsMobile = async () => {
    pickType(/^Empréstimo/); next();
    typeInto("Com quem", "Financeira Exemplo"); next(); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
  };

  it("passo 4 no celular inicia Próximo vencimento vazio sem erro, usa Ex.: nos placeholders e mantém rodapé sem sticky", async () => {
    http = installCreateHttp();
    mount({ isMobile: true });
    await toInstallmentsMobile();
    const dueInput = screen.getByLabelText("Próximo vencimento");
    expect(dueInput.value).toBe("");
    expect(dueInput.getAttribute("placeholder")).toBe("dd/mm/aaaa");
    fireEvent.focus(dueInput);
    fireEvent.blur(dueInput);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Valor da parcela").getAttribute("placeholder")).toBe("Ex.: R$ 612,40");
    expect(screen.getByLabelText("Quantas faltam").getAttribute("placeholder")).toBe("Ex.: 13");
    expect(screen.getByLabelText("Total de parcelas do contrato · opcional").getAttribute("placeholder")).toBe("Ex.: 24");
    expect(document.querySelector('[data-spec="create-footer"]').style.position).not.toBe("sticky");
  });

  it("passo 5 pré-seleciona conta única e avança ao clicar Continuar", async () => {
    http = installCreateHttp({ accounts: [ACCOUNT] });
    mount({ isMobile: true });
    await toInstallmentsMobile();
    await fillInstallments();
    await waitFor(() => expect(document.querySelector('[data-spec="CR5"] [data-radio-indicator="checked"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Confere?" });
    expect(await screen.findByText("R$ 7.961,20")).toBeTruthy();
    expect(screen.getByText("Conta principal · baixa sozinha")).toBeTruthy();
  });
});
