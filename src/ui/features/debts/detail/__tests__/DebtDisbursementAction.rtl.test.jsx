/** @vitest-environment jsdom */
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** K7 bloco 4: “Registrar o dinheiro que caiu” no detalhe da dívida (SPEC-consignado §3.5). */

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ state: { location: { pathname: "/debts/d1" } }, subscribe: () => () => {}, navigate: vi.fn() }),
}));
const candidatesMock = vi.fn();
const linkMock = vi.fn();
const updateMock = vi.fn();
vi.mock("../../../../../api/debts", async (importOriginal) => ({
  ...(await importOriginal()),
  listDisbursementCandidates: (...a) => candidatesMock(...a),
  linkTransactionToDebt: (...a) => linkMock(...a),
  updateDebt: (...a) => updateMock(...a),
}));
const requestMock = vi.fn();
vi.mock("../../../../../api/client", () => ({ default: { request: (...a) => requestMock(...a), get: vi.fn(), post: vi.fn() } }));

import { DebtDisbursementAction, canRegisterDisbursement } from "../DebtDisbursementAction.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { useRefetchOnDebtChange } from "../../model/hooks/debtInvalidation.js";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import family from "../../../../../api/__fixtures__/debt_family.example.json";
import candidatesFx from "../../../../../api/__fixtures__/debt_disbursement_candidates.example.json";
import linkFx from "../../../../../api/__fixtures__/debt_link.example.json";

const debt = (over = {}) => ({ ...family.detail_calculated, status: "active", has_disbursement: false, ...over });
const refusal = (reason) => Object.assign(new Error("422"), { response: { status: 422, data: { detail: { error: "DEBT_LINK_REFUSED", params: { reason } } } } });

const reloads = vi.fn();
function ReloadProbe({ debtId }) {
  useRefetchOnDebtChange({ organizationId: "org-1", debtId, reload: reloads });
  return null;
}
const draw = (d = debt(), props = {}) => render(<><ReloadProbe debtId={d.id} /><DebtDisbursementAction debt={d} organizationId="org-1" isMobile={false} {...props} /></>);
const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Registrar o dinheiro que caiu" }));
  return screen.findByRole("dialog");
};

beforeEach(() => {
  clearRequestMemory();
  candidatesMock.mockReset().mockResolvedValue(candidatesFx);
  updateMock.mockReset().mockResolvedValue({ debt: debt({ disbursement_to_vendor: true }) });
  linkMock.mockReset().mockResolvedValue({ ...linkFx.link_transaction_response, debt: debt({ has_disbursement: true }) });
  requestMock.mockReset().mockResolvedValue({ data: {}, headers: {} });
  reloads.mockReset();
});
afterEach(() => { clearDebtNotice(); cleanup(); });

describe("quando a ação aparece (K7-DETAIL-DISBURSE)", () => {
  it("dívida ativa, valor e data conhecidos, sem dinheiro registrado: aparece", () => {
    const { container } = draw();
    expect(container.querySelector('[data-spec="K7-DETAIL-DISBURSE"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Registrar o dinheiro que caiu" })).toBeTruthy();
  });
  it.each([
    ["com dinheiro já registrado", { has_disbursement: true }],
    ["quitada", { status: "settled" }],
    ["arquivada", { status: "archived" }],
    ["sem valor financiado", { original_principal: null }],
    ["sem data do contrato", { terms: { ...family.detail_calculated.terms, start_date: null } }],
    ["campo ausente (nunca assumir)", { has_disbursement: undefined }],
    ["foi direto para o vendedor", { disbursement_to_vendor: true }],
  ])("%s: não aparece", (_n, over) => {
    const { container } = draw(debt(over));
    expect(container.querySelector('[data-spec="K7-DETAIL-DISBURSE"]')).toBeNull();
    expect(canRegisterDisbursement(debt(over))).toBe(false);
  });
});

describe("a folha", () => {
  it("celular: cada entrada em duas linhas (descrição; depois data · valor · conta), como no cadastro", async () => {
    draw(debt(), { isMobile: true });
    const dialog = await open();
    const first = candidatesFx.items[0];
    const row = await within(dialog).findByRole("radio", { name: new RegExp(first.description) });
    const lines = [...row.querySelectorAll("span[style*='display: block']")].map((n) => n.textContent);
    expect(lines[0]).toBe(first.description);
    expect(lines[1]).toBe(`30/11 · R$ 97.375,10 · ${first.account.name}`);
  });
  it("pede o E32 com o valor financiado, a data do contrato e a moeda; escolher a linha manda E34 disbursement com chave", async () => {
    draw();
    const dialog = await open();
    await waitFor(() => expect(candidatesMock).toHaveBeenCalledWith("org-1", { amount: family.detail_calculated.original_principal.amount, date: family.detail_calculated.terms.start_date, currency: family.detail_calculated.currency }));
    const first = candidatesFx.items[0];
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(first.description) }));
    await waitFor(() => expect(linkMock).toHaveBeenCalledTimes(1));
    const [org, debtId, body, options] = linkMock.mock.calls[0];
    expect([org, debtId, body]).toEqual(["org-1", family.detail_calculated.id, { transaction_id: first.id, as: "disbursement" }]);
    expect(options.idempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,255}$/);
    expect(await screen.findByText(`Vinculado a ${family.detail_calculated.name}.`)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("Desfazer reenvia o undo como veio", async () => {
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) }));
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    expect(requestMock.mock.calls[0][0]).toMatchObject({ method: "POST", url: linkFx.link_transaction_response.undo.path.replace(/^\/v1/, "") });
  });
  it("“Não está no Fincla ainda” fecha a folha com a dica e não grava", async () => {
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: "Não está no Fincla ainda" }));
    expect(await screen.findByText('Lance a receita em Transações e use "É dinheiro de um empréstimo".')).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(linkMock).not.toHaveBeenCalled();
  });
  it("sem candidatas, só “Foi direto para o vendedor” e “Não está no Fincla ainda”", async () => {
    candidatesMock.mockResolvedValue({ items: [], account_anchors: {} });
    draw();
    const dialog = await open();
    await waitFor(() => expect(within(dialog).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Foi direto para o vendedorcarro ou imóvel: o banco pagou a loja", "Não está no Fincla ainda"]));
  });
  it("recusa do E34 mostra o motivo e mantém a folha", async () => {
    linkMock.mockRejectedValue(refusal("disbursement_exists"));
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Não deu para vincular: essa dívida já tem o dinheiro do empréstimo registrado.");
    expect(screen.queryByRole("dialog")).not.toBeNull();
    expect(reloads).toHaveBeenCalledTimes(1);
  });
  it("celular: a folha abre e vincula", async () => {
    draw(debt(), { isMobile: true });
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) }));
    await waitFor(() => expect(linkMock).toHaveBeenCalled());
  });
});

describe("“Foi direto para o vendedor”", () => {
  const VENDOR = "Foi direto para o vendedor";
  it("a opção fica depois das candidatas e antes de “Não está no Fincla ainda”, com a dica", async () => {
    draw();
    const dialog = await open();
    await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) });
    const names = within(dialog).getAllByRole("radio").map((r) => r.textContent);
    expect(names.at(-2)).toContain(VENDOR);
    expect(names.at(-1)).toBe("Não está no Fincla ainda");
    expect(within(dialog).getByText("carro ou imóvel: o banco pagou a loja")).toBeTruthy();
  });
  it("escolher manda o PATCH {disbursement_to_vendor: true}, fecha a folha e avisa", async () => {
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock.mock.calls[0].slice(0, 3)).toEqual(["org-1", family.detail_calculated.id, { disbursement_to_vendor: true }]);
    expect(await screen.findByText("Anotado: o dinheiro foi direto para o vendedor.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(linkMock).not.toHaveBeenCalled();
  });
  it("Desfazer manda o PATCH {disbursement_to_vendor: false}", async () => {
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(2));
    expect(updateMock.mock.calls[1].slice(0, 3)).toEqual(["org-1", family.detail_calculated.id, { disbursement_to_vendor: false }]);
  });
  it("recusa disbursement_exists: texto da SPEC e a folha continua", async () => {
    updateMock.mockRejectedValue(Object.assign(new Error("422"), { response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "disbursement_to_vendor", reason: "disbursement_exists" } } } } }));
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Essa dívida já tem o dinheiro do empréstimo registrado.");
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });
  it("depois de gravar recarrega a dívida, e de novo depois do Desfazer", async () => {
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    await waitFor(() => expect(reloads).toHaveBeenCalledTimes(1));
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(reloads).toHaveBeenCalledTimes(2));
  });
  it("recusa disbursement_exists recarrega a dívida (a de antes está velha)", async () => {
    updateMock.mockRejectedValue(Object.assign(new Error("422"), { response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "disbursement_to_vendor", reason: "disbursement_exists" } } } } }));
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    await within(dialog).findByRole("alert");
    expect(reloads).toHaveBeenCalledTimes(1);
  });
  it("a recusa continua na tela depois que a dívida recarrega; ao fechar, o botão some", async () => {
    updateMock.mockRejectedValue(Object.assign(new Error("422"), { response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "disbursement_to_vendor", reason: "disbursement_exists" } } } } }));
    // Tela-mãe de verdade: a recarga troca a dívida pela do servidor, que já tem o dinheiro registrado.
    function Parent() {
      const [d, setD] = useState(debt());
      useRefetchOnDebtChange({ organizationId: "org-1", debtId: d.id, reload: () => setD(debt({ has_disbursement: true })) });
      return <DebtDisbursementAction debt={d} organizationId="org-1" isMobile={false} />;
    }
    render(<Parent />);
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(VENDOR) }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Registrar o dinheiro que caiu" })).toBeNull());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe("Essa dívida já tem o dinheiro do empréstimo registrado.");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Registrar o dinheiro que caiu" })).toBeNull();
  });
  it("um erro velho do vínculo não esconde o erro do vendedor", async () => {
    linkMock.mockRejectedValue(refusal("transaction_in_use"));
    updateMock.mockRejectedValue(Object.assign(new Error("500"), { response: { status: 500, data: {} } }));
    draw();
    const dialog = await open();
    await userEvent.click(await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) }));
    const linkError = (await within(dialog).findByRole("alert")).textContent;
    expect(linkError).toMatch(/^Não deu para vincular/);
    await userEvent.click(within(dialog).getByRole("radio", { name: new RegExp(VENDOR) }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).not.toBe(linkError));
    expect(within(dialog).getByRole("alert").textContent).not.toMatch(/vincular/);
  });
  it("enquanto o vendedor grava, as candidatas não disparam o vínculo", async () => {
    let release;
    updateMock.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    draw();
    const dialog = await open();
    const candidate = await within(dialog).findByRole("radio", { name: new RegExp(candidatesFx.items[0].description) });
    await userEvent.click(within(dialog).getByRole("radio", { name: new RegExp(VENDOR) }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    await userEvent.click(candidate);
    expect(linkMock).not.toHaveBeenCalled();
    release({ debt: debt({ disbursement_to_vendor: true }) });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
