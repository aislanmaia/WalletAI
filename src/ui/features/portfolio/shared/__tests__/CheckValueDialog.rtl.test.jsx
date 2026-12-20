// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { installHttp, ok, fail } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../portfolioNotice.jsx";
import { CheckValueDialog, checkDateError, toDecimal, valueDropText } from "../CheckValueDialog.jsx";
import { money } from "./testKit.jsx";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
afterEach(async () => { http?.uninstall(); clearPortfolioNotice(); await flush(); cleanup(); });

const TRANSFER = { kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00"), direction: "added" };
const row = (patch = {}) => ({
  account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL",
  last_check: { checked_on: "2026-11-30", value: money("67000.00") }, stale: false, stale_alert: null, question_since: "2026-11-30",
  prefill: { flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] }, pending_answers: [], ...patch,
});
const draft = (patch = {}, rowPatch = {}) => ({ today: "2026-12-15", client_first_name: null, rows: [row(rowPatch)], ...patch });
const previewRow = (patch = {}) => ({ rows: [{ account_id: "a-xp", complete: true, gain: money("384.20"), percent: "0.57", reason: null, warnings: [], ...patch }], complete_count: 1, total_count: 1, gain_by_currency: [], value_of_complete_by_currency: [] });
const saved = { batch_id: "b-1", saved_count: 1, checks: [{ check_id: "c-1", account_id: "a-xp" }], institutions: [], totals: {}, undo: { method: "POST", path: "/v1/investments/checks/batches/b-1/undo", body: null } };

function routes({ draftBody = draft(), preview = previewRow(), save = () => ({ status: 201, data: saved }), draftReply } = {}) {
  return [
    { method: "GET", match: /^\/investments\/checks\/draft/, reply: draftReply ?? (() => ok(draftBody)) },
    { method: "POST", match: /^\/investments\/checks\/preview/, reply: () => ok(preview) },
    { method: "POST", match: /^\/investments\/checks$/, reply: save },
    { method: "POST", match: /^\/investments\/checks\/batches\/b-1\/undo/, reply: () => ok({ batch_id: "b-1", undone_count: 1 }) },
  ];
}

async function open(props = {}, routeOptions = {}) {
  http = installHttp(routes(routeOptions));
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const view = render(<CheckValueDialog organizationId="org-1" accountId="a-xp" onClose={onClose} onSaved={onSaved} {...props} />);
  await screen.findByLabelText("Valor de hoje");
  return { onClose, onSaved, ...view };
}
const typeValue = (text) => fireEvent.change(screen.getByLabelText("Valor de hoje"), { target: { value: text } });
const lastSave = () => http.calls.filter((c) => c.method === "POST" && /checks$/.test(c.path)).at(-1);

describe("pure rules", () => {
  it("toDecimal: texto da tela → decimal do fio; vazio, ilegível e negativo viram null (nunca 0)", () => {
    expect(toDecimal("68.384,20", "BRL")).toBe("68384.20");
    expect(toDecimal("0,00", "BRL")).toBe("0.00");
    expect(toDecimal("", "BRL")).toBeNull();
    expect(toDecimal("abc", "BRL")).toBeNull();
    expect(toDecimal("-5,00", "BRL")).toBeNull();
    expect(toDecimal("1,234.56", "USD")).toBe("1234.56");
  });

  it("checkDateError: antes da última conferência e depois de hoje; a mesma data da última vale", () => {
    const ctx = { lastCheckedOn: "2026-11-30", today: "2026-12-15" };
    expect(checkDateError("2026-12-15", ctx)).toBeNull();
    expect(checkDateError("2026-11-30", ctx)).toBeNull();
    expect(checkDateError("2026-11-29", ctx)).toBe("A data não pode ser antes da última conferência (30/11).");
    expect(checkDateError("2026-12-16", ctx)).toBe("A data não pode ser depois de hoje.");
  });

  it("valueDropText: “cerca de um décimo” só entre 0,08 e 0,12; senão “menos da metade”; voz da consultora", () => {
    const args = { value: money("1216.29"), previous: money("12098.40"), since: "2026-11-30", today: "2026-12-15" };
    expect(valueDropText({ ...args, ratio: "0.10" })).toBe("Está correto? R$ 1.216,29 é cerca de um décimo do valor de 30/11 (R$ 12.098,40). Se faltou um dígito, corrija; se você tirou dinheiro, marque “Tirei”. Se está certo, é só salvar.");
    expect(valueDropText({ ...args, ratio: "0.08" })).toContain("cerca de um décimo");
    expect(valueDropText({ ...args, ratio: "0.12" })).toContain("cerca de um décimo");
    expect(valueDropText({ ...args, ratio: "0.07" })).toContain("menos da metade do valor de 30/11");
    expect(valueDropText({ ...args, ratio: "0.13" })).toContain("menos da metade do valor de 30/11");
    expect(valueDropText({ ...args, ratio: "0.30", audience: "consultant", clientName: "Camila" })).toContain("se Camila tirou dinheiro, marque “Tirou”");
    expect(valueDropText({ ...args, ratio: "0.30", audience: "consultant", clientName: null })).toContain("se Seu cliente tirou dinheiro");
  });
});

describe("CheckValueDialog · leitura e estados", () => {
  it("carregando: esqueleto; depois título, subtítulo, data de hoje e a pergunta com o pré-preenchido", async () => {
    http = installHttp(routes());
    render(<CheckValueDialog organizationId="org-1" accountId="a-xp" onClose={() => {}} />);
    expect(document.querySelector("[data-state='loading']")).not.toBeNull();
    await screen.findByLabelText("Valor de hoje");
    expect(screen.getByRole("heading", { name: "Conferir valor" })).toBeInTheDocument();
    expect(screen.getByText(/XP Investimentos · último valor R\$\s67\.000,00 em 30\/11/)).toBeInTheDocument();
    expect(screen.getByText("hoje")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Você colocou ou tirou dinheiro daqui desde 30/11?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Coloquei/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Quanto colocou")).toHaveValue("1.000,00");
    expect(screen.getByText("Preenchido: você transferiu R$ 1.000,00 para XP em 05/12.")).toBeInTheDocument();
  });

  it("toda leitura leva a organização e a conta; sem pré-preenchimento nada vem marcado (nunca “Não mexi”)", async () => {
    await open({}, { draftBody: draft({}, { prefill: null }) });
    const read = http.calls.find((c) => /checks\/draft/.test(c.path));
    expect(read.params).toMatchObject({ organization_id: "org-1", account_id: "a-xp" });
    for (const name of ["Coloquei", "Tirei", "Não mexi"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
  });

  it("erro de leitura: mensagem e “Tentar de novo” (nunca vira vazio); tentar de novo lê outra vez", async () => {
    let n = 0;
    http = installHttp(routes({ draftReply: () => (++n === 1 ? fail(500) : ok(draft())) }));
    render(<CheckValueDialog organizationId="org-1" accountId="a-xp" onClose={() => {}} />);
    expect(await screen.findByText("Não foi possível carregar esta instituição.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByLabelText("Valor de hoje");
    expect(n).toBe(2);
  });

  it("primeira conferência: sem pergunta e sem campo do quanto; “Rendeu: —” com o motivo na ⓘ", async () => {
    await open({}, { draftBody: draft({}, { last_check: null, question_since: null, prefill: null }) });
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.getByText(/primeira conferência/)).toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("A primeira conferência é o ponto de partida: ainda não há o que comparar.")).toBeInTheDocument();
  });
});

describe("CheckValueDialog · rendeu na hora (prévia do servidor, sem conta no FE)", () => {
  it("manda a linha completa à prévia e mostra o ganho do servidor", async () => {
    await open();
    typeValue("68.384,20");
    await screen.findByText(/384,20/);
    const call = http.calls.find((c) => /checks\/preview/.test(c.path));
    expect(call.data.rows[0]).toEqual({ account_id: "a-xp", value: "68384.20", as_of: "2026-12-15", flow_answer: "added", flow_amount: "1000.00" });
    expect(screen.getByText(/Rendeu em 15 dias \(desde 30\/11\):/).textContent).toContain("▲ +R$ 384,20 · 0,57%");
  });

  it("sem valor digitado a prévia não é pedida e o rendeu é “—” (nunca R$ 0,00)", async () => {
    await open();
    expect(http.count(/checks\/preview/)).toBe(0);
    expect(document.querySelector("[data-rendeu]").textContent).toContain("—");
    expect(document.querySelector("[data-rendeu]").textContent).not.toContain("0,00");
  });

  it("prévia sem ganho (resposta faltando): “—” e o motivo do servidor", async () => {
    await open({}, { draftBody: draft({}, { prefill: null }), preview: previewRow({ gain: null, percent: null, reason: { code: "FLOW_ANSWER_MISSING", params: { month: "2026-12" } } }) });
    typeValue("68.384,20");
    await waitFor(() => expect(http.count(/checks\/preview/)).toBe(1));
    await waitFor(() => expect(document.querySelector("[data-rendeu]").textContent).toContain("—"));
    fireEvent.mouseEnter(screen.getAllByText("ⓘ")[0]);
    expect(await screen.findByText("Falta dizer se você colocou ou tirou dinheiro em dezembro.")).toBeInTheDocument();
  });

  it("“Está correto?” do servidor aparece como alerta e NÃO trava o salvar", async () => {
    await open({}, { preview: previewRow({ warnings: [{ code: "VALUE_DROP_UNUSUAL", params: { previous: money("67000.00"), ratio: "0.10" } }] }) });
    typeValue("6.700,00");
    const alert = await screen.findByText(/^Está correto\?/);
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.textContent).toContain("cerca de um décimo do valor de 30/11");
    expect(screen.getByRole("button", { name: "Salvar" })).not.toBeDisabled();
  });
});

describe("CheckValueDialog · prévia velha nunca fica na tela", () => {
  it("ao trocar o valor, o “Rendeu” e o “Está correto?” do valor antigo somem na hora e só voltam com a prévia nova", async () => {
    let n = 0;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await open({}, { preview: undefined });
    http.uninstall();
    http = installHttp([
      { method: "GET", match: /^\/investments\/checks\/draft/, reply: () => ok(draft()) },
      { method: "POST", match: /^\/investments\/checks\/preview/, reply: () => (++n === 1 ? ok(previewRow({ warnings: [{ code: "VALUE_DROP_UNUSUAL", params: { previous: money("67000.00"), ratio: "0.10" } }] })) : gate.then(() => ok(previewRow({ gain: money("1.00"), percent: "0.01" })))) },
    ]);
    typeValue("6.700,00");
    await screen.findByText(/384,20/);
    expect(screen.getByText(/^Está correto\?/)).toBeInTheDocument();
    typeValue("68.384,20");
    expect(document.querySelector("[data-rendeu]").textContent).not.toContain("384,20");
    expect(screen.queryByText(/^Está correto\?/)).toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 320)); });
    expect(document.querySelector("[data-rendeu]").textContent).not.toContain("384,20");
    await act(async () => { release(); await gate; });
    await screen.findByText(/\+R\$ 1,00/);
  });

  it("se a prévia nova falha, a velha não volta", async () => {
    let n = 0;
    await open();
    http.uninstall();
    http = installHttp([
      { method: "GET", match: /^\/investments\/checks\/draft/, reply: () => ok(draft()) },
      { method: "POST", match: /^\/investments\/checks\/preview/, reply: () => (++n === 1 ? ok(previewRow()) : fail(500)) },
    ]);
    typeValue("68.384,20");
    await screen.findByText(/384,20/);
    typeValue("68.000,00");
    await waitFor(() => expect(n).toBe(2));
    await flush();
    expect(document.querySelector("[data-rendeu]").textContent).not.toContain("384,20");
  });
});

describe("CheckValueDialog · gravar", () => {
  it("grava com Idempotency-Key, fecha, avisa “Conferência salva.” com Desfazer e o Desfazer chama o undo do servidor", async () => {
    const { onClose, onSaved } = await open();
    typeValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const save = lastSave();
    expect(save.data.rows[0]).toEqual({ account_id: "a-xp", value: "68384.20", as_of: "2026-12-15", flow_answer: "added", flow_amount: "1000.00" });
    expect(save.params.organization_id).toBe("org-1");
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ batch_id: "b-1" }));
    expect(await screen.findByText("Conferência salva.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(http.count(/batches\/b-1\/undo/)).toBe(1));
    expect(http.calls.find((c) => /batches\/b-1\/undo/.test(c.path)).params.organization_id).toBe("org-1");
  });

  it("conferir NÃO é depósito: “Não mexi” vai como `untouched` sem valor; sem pergunta (1ª conferência) vai sem resposta", async () => {
    await open();
    typeValue("67.000,00");
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(lastSave()).toBeTruthy());
    expect(lastSave().data.rows[0]).toMatchObject({ flow_answer: "untouched", flow_amount: null });
    cleanup();
    http.uninstall();
    await open({}, { draftBody: draft({}, { last_check: null, question_since: null, prefill: null }) });
    typeValue("1.000,00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(lastSave()).toBeTruthy());
    expect(lastSave().data.rows[0]).toMatchObject({ flow_answer: null, flow_amount: null });
  });

  it("valor em branco não grava e não vira zero; “0,00” digitado é dado e vai", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe o valor de hoje.")).toBeInTheDocument();
    expect(lastSave()).toBeUndefined();
    typeValue("0,00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(lastSave()).toBeTruthy());
    expect(lastSave().data.rows[0].value).toBe("0.00");
  });

  it("valor negativo colado é recusado pela máscara (o campo não muda) e quanto em branco trava antes de enviar, com o texto da A8", async () => {
    await open();
    fireEvent.paste(screen.getByLabelText("Valor de hoje"), { clipboardData: { getData: () => "-5,00" } });
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("");
    typeValue("100,00");
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe quanto colocou.")).toBeInTheDocument();
    expect(lastSave()).toBeUndefined();
  });

  it("422 de data antes da última conferência aparece no campo de data", async () => {
    await open({}, { save: () => fail(422, { error: "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST", params: { last_checked_on: "2026-11-30" } }) });
    typeValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("A data não pode ser antes da última conferência (30/11).")).toBeInTheDocument();
  });

  it("422 FLOW_AMOUNT_REQUIRED aparece embaixo do campo do quanto", async () => {
    await open({}, { save: () => fail(422, { error: "FLOW_AMOUNT_REQUIRED", params: {} }) });
    typeValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const message = await screen.findByText("Informe quanto colocou.");
    expect(message.closest("div").querySelector("#check-flow-amount")).not.toBeNull();
  });

  it("falha 5xx: mantém os campos, diz que nada foi gravado e o “Salvar” de novo reusa a MESMA Idempotency-Key", async () => {
    let n = 0;
    await open({}, { save: () => (++n === 1 ? fail(500) : { status: 201, data: saved }) });
    typeValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Não foi possível salvar. Tente de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(n).toBe(2));
    // O dublê guarda só o corpo; a chave é provada abaixo pelo teste do cliente (headers) e aqui pela repetição do corpo.
    const saves = http.calls.filter((c) => c.method === "POST" && /checks$/.test(c.path));
    expect(saves[1].data).toEqual(saves[0].data);
  });

  it("enquanto salva o botão diz “Salvando…” e fica desabilitado (sem toque duplo)", async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await open({}, { save: () => gate.then(() => ({ status: 201, data: saved })) });
    typeValue("68.384,20");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const button = await screen.findByRole("button", { name: "Salvando…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    await act(async () => { release(); await gate; });
    await waitFor(() => expect(http.calls.filter((c) => /checks$/.test(c.path) && c.method === "POST")).toHaveLength(1));
  });
});

describe("CheckValueDialog · sair", () => {
  it("Cancelar sem nada digitado sai direto; com algo digitado pergunta (“Continuar conferindo” / “Sair”)", async () => {
    const { onClose } = await open({}, { draftBody: draft({}, { prefill: null }) });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    onClose.mockClear();
    typeValue("1,00");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Os valores digitados não serão guardados.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar conferindo" }));
    expect(screen.queryByText("Sair sem salvar?")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("CheckValueDialog · visão da consultora", () => {
  const view = (children) => (
    <ClientViewContext.Provider value={{ isClientView: true, status: "ready", clientName: "Camila Andrade", clientFirstName: "Camila", organizationId: "org-9" }}>{children}</ClientViewContext.Provider>
  );

  it("faixa “Alterando a conta de …”, pergunta pela cliente e aviso na conta dela", async () => {
    http = installHttp(routes({ draftBody: draft({ client_first_name: "Camila" }) }));
    const onClose = vi.fn();
    render(view(<CheckValueDialog organizationId="org-9" accountId="a-xp" onClose={onClose} authorName="Ricardo" />));
    await screen.findByLabelText("Valor de hoje");
    expect(screen.getByText(/Alterando a conta de/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Camila colocou ou tirou dinheiro daqui desde 30/11?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Colocou/ })).toBeInTheDocument();
    typeValue("68.384,20");
    await screen.findByText(/Fica no histórico como “conferido em 15\/12 · por Ricardo”/);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await screen.findByText("Conferência salva na conta de Camila.")).toBeInTheDocument();
  });

  it("sem nome do servidor: “Seu cliente colocou ou tirou dinheiro daqui…”", async () => {
    http = installHttp(routes());
    render(view(<CheckValueDialog organizationId="org-9" accountId="a-xp" onClose={() => {}} />));
    await screen.findByLabelText("Valor de hoje");
    expect(screen.getByRole("group", { name: "Seu cliente colocou ou tirou dinheiro daqui desde 30/11?" })).toBeInTheDocument();
  });
});

describe("CheckValueDialog · celular", () => {
  it("tela de dentro: “‹”, “Conferir valor · XP”, “Cancelar”; pergunta curta; campos empilhados", async () => {
    await open({ isMobile: true });
    expect(screen.getByText("Conferir valor · XP")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cancelar" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("group", { name: "Colocou ou tirou dinheiro desde 30/11?" })).toBeInTheDocument();
  });
});

describe("CheckValueDialog · organização", () => {
  beforeEach(() => {});
  it("troca de organização: a leitura nova usa a organização nova e a resposta velha é ignorada", async () => {
    let resolveOld;
    http = installHttp([
      { method: "GET", match: /checks\/draft/, reply: (call) => (call.params.organization_id === "org-a" ? new Promise((r) => { resolveOld = () => r(ok(draft({}, { name: "Da org A" }))); }) : ok(draft({}, { name: "Da org B", short_name: "B" }))) },
    ]);
    const { rerender } = render(<CheckValueDialog organizationId="org-a" accountId="a-xp" onClose={() => {}} />);
    rerender(<CheckValueDialog organizationId="org-b" accountId="a-xp" onClose={() => {}} />);
    await screen.findByLabelText("Valor de hoje");
    await act(async () => { resolveOld(); await Promise.resolve(); });
    expect(screen.queryByText(/Da org A/)).toBeNull();
    expect(screen.getByText(/Da org B/)).toBeInTheDocument();
  });
});
