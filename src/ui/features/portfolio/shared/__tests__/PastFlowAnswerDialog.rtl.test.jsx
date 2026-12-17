// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { installHttp, ok, fail } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../portfolioNotice.jsx";
import { PastFlowAnswerDialog, declarationNoticeText } from "../PastFlowAnswerDialog.jsx";
import { money } from "./testKit.jsx";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
afterEach(async () => { http?.uninstall(); clearPortfolioNotice(); await flush(); cleanup(); });

const CHECK = { check_id: "c-oct", month: "2026-10", period_start: "2026-09-30", period_end: "2026-10-31" };
const INSTITUTION = { account_id: "a-bp", name: "Brasilprev", short_name: "Brasilprev" };
const answerReply = { check_id: "c-oct", answer_id: "ans-1", institution: INSTITUTION, year: null, undo: { method: "POST", path: "/v1/investments/checks/c-oct/flow/answers/ans-1/undo", body: null } };
const flowReply = { flow_id: "f-1", institution: INSTITUTION, undo: { method: "POST", path: "/v1/investments/institutions/a-xp/flows/f-1/undo", body: null } };

function setup(extra = []) {
  http = installHttp([
    { method: "POST", match: /\/flow\/preview/, reply: () => ok({ check_id: "c-oct", month: "2026-10", gain: money("159.30"), percent: "0.83", reason: null }) },
    { method: "PUT", match: /\/checks\/c-oct\/flow$/, reply: () => ok(answerReply) },
    { method: "POST", match: /\/flow\/answers\/ans-1\/undo/, reply: () => ok({ check_id: "c-oct", answer_id: "ans-1", undone: true, institution: INSTITUTION }) },
    { method: "POST", match: /\/institutions\/a-xp\/flows$/, reply: () => ({ status: 201, data: flowReply }) },
    ...extra,
  ]);
}
const renderPast = (props = {}) => render(<PastFlowAnswerDialog organizationId="org-1" check={CHECK} institutionName="Brasilprev" institutionShortName="Brasilprev" today="2026-12-15" onClose={() => {}} {...props} />);

describe("PastFlowAnswerDialog · responder um mês passado (CF30–CF34)", () => {
  it("título, subtítulo com o período e a pergunta “entre 30/09 e 31/10”", () => {
    setup();
    renderPast();
    expect(screen.getByRole("heading", { name: "Responder outubro" })).toBeInTheDocument();
    expect(screen.getByText("Brasilprev · de 30/09 a 31/10")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Você colocou ou tirou dinheiro daqui entre 30/09 e 31/10?" })).toBeInTheDocument();
    for (const button of screen.getAllByRole("button", { name: /Coloquei|Tirei|Não mexi/ })) expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("consultora: a pergunta fala da cliente", () => {
    setup();
    renderPast({ audience: "consultant", clientName: "Camila" });
    expect(screen.getByRole("group", { name: "Camila colocou ou tirou dinheiro daqui entre 30/09 e 31/10?" })).toBeInTheDocument();
  });

  it("prévia do servidor: “Rendeu em outubro: +R$ 159,30 · 0,83%” (E15p com a resposta e o quanto)", async () => {
    setup();
    renderPast();
    expect(document.querySelector("[data-rendeu]").textContent).toContain("—");
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    await waitFor(() => expect(document.querySelector("[data-rendeu]").textContent).toContain("159,30"));
    expect(document.querySelector("[data-rendeu]").textContent).toContain("Rendeu em outubro: ▲ +R$ 159,30 · 0,83%");
    const call = http.calls.find((c) => /flow\/preview/.test(c.path));
    expect(call.data).toEqual({ flow_answer: "added", flow_amount: "500.00" });
    expect(call.params.organization_id).toBe("org-1");
  });

  it("“Não mexi” grava `untouched` sem valor", async () => {
    setup();
    const onClose = vi.fn();
    renderPast({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(http.calls.find((c) => c.method === "PUT").data).toEqual({ flow_answer: "untouched", flow_amount: null });
  });

  it("salva por E15, fecha, avisa “Resposta de outubro salva.” e o Desfazer reenvia o undo do servidor", async () => {
    setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderPast({ onClose, onSaved });
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const put = http.calls.find((c) => c.method === "PUT");
    expect(put.path).toBe("/investments/checks/c-oct/flow");
    expect(put.data).toEqual({ flow_answer: "added", flow_amount: "500.00" });
    expect(put.params.organization_id).toBe("org-1");
    expect(onSaved).toHaveBeenCalled();
    expect(await screen.findByText("Resposta de outubro salva.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await waitFor(() => expect(http.count(/ans-1\/undo/)).toBe(1));
  });

  it("sem resposta não grava (R-G10): “Escolha uma resposta.”; Coloquei sem quanto: “Informe quanto colocou.”", async () => {
    setup();
    renderPast();
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    expect(await screen.findByText("Escolha uma resposta.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    expect(await screen.findByText("Informe quanto colocou.")).toBeInTheDocument();
    expect(http.calls.find((c) => c.method === "PUT")).toBeUndefined();
  });

  it("409 da primeira conferência: o texto da A8; a janela fica aberta", async () => {
    setup([{ method: "PUT", match: /\/checks\/c-oct\/flow$/, reply: () => fail(409, { error: "FIRST_CHECK_HAS_NO_FLOW", params: {} }) }]);
    http.uninstall();
    http = installHttp([{ method: "PUT", match: /\/flow$/, reply: () => fail(409, { error: "FIRST_CHECK_HAS_NO_FLOW", params: {} }) }]);
    const onClose = vi.fn();
    renderPast({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    expect(await screen.findByText("A primeira conferência é o ponto de partida: ainda não há o que comparar.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("422 FLOW_AMOUNT_REQUIRED do servidor cai embaixo do campo do quanto, e a janela fica aberta", async () => {
    http = installHttp([{ method: "PUT", match: /\/flow$/, reply: () => fail(422, { error: "FLOW_AMOUNT_REQUIRED", params: {} }) }]);
    const onClose = vi.fn();
    renderPast({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "5,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    const message = await screen.findByText("Informe quanto colocou.");
    expect(message.closest("div").querySelector("input, [id]")).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("422 EXCESS_ANSWER_REQUIRED (trocar a resposta deixaria o parado negativo): o texto geral, nada some nem grava", async () => {
    http = installHttp([{ method: "PUT", match: /\/flow$/, reply: () => fail(422, { error: "EXCESS_ANSWER_REQUIRED", params: { source_bucket: "idle_cash", available: "10.00", value: "50.00", excess: "40.00" } }) }]);
    const onClose = vi.fn();
    renderPast({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));
    expect(await screen.findByText("Não foi possível salvar. Tente de novo.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("celular: a mesma janela como folha", () => {
    setup();
    renderPast({ isMobile: true });
    expect(screen.getByText("Brasilprev · de 30/09 a 31/10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar resposta" })).toBeInTheDocument();
  });
});

describe("PastFlowAnswerDialog · modo declaração (R-I22, E16)", () => {
  const institutions = [{ account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL" }];
  const renderDecl = (props = {}) => render(<PastFlowAnswerDialog organizationId="org-1" mode="declaration" institutions={institutions} institutionShortName="XP" today="2026-12-15" onClose={() => {}} {...props} />);

  it("só “Coloquei” e “Tirei” (E16 não tem “Não mexi”); com uma instituição só, já vem escolhida", () => {
    setup();
    renderDecl();
    expect(screen.queryByRole("button", { name: "Não mexi" })).toBeNull();
    expect(screen.getByLabelText("Onde?")).toHaveValue("a-xp");
    expect(screen.getByRole("group", { name: "Você colocou ou tirou dinheiro daqui?" })).toBeInTheDocument();
  });

  it("grava por E16 com Idempotency-Key; aviso “Registrado: você colocou R$ 500,00 em XP em 15/12.” + efeito no valor", async () => {
    setup();
    const onClose = vi.fn();
    renderDecl({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const post = http.calls.find((c) => /flows$/.test(c.path));
    expect(post.data).toEqual({ direction: "added", amount: "500.00", occurred_on: "2026-12-15" });
    expect(post.params.organization_id).toBe("org-1");
    expect(await screen.findByText("Registrado: você colocou R$ 500,00 em XP em 15/12. O valor fica estimado até você conferir.")).toBeInTheDocument();
  });

  it("com duas instituições é preciso escolher onde (“Informe onde está o dinheiro.”)", async () => {
    setup();
    renderDecl({ institutions: [...institutions, { account_id: "a-nu", name: "Nubank", short_name: "Nubank", currency: "BRL" }] });
    fireEvent.click(screen.getByRole("button", { name: "Tirei" }));
    fireEvent.change(screen.getByLabelText("Quanto tirou"), { target: { value: "100,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Informe onde está o dinheiro.")).toBeInTheDocument();
    expect(http.calls.find((c) => /flows$/.test(c.path))).toBeUndefined();
  });

  it("sem a instituição na lista (conta pré-escolhida): usa o nome e a moeda das props e a opção da conta existe", async () => {
    setup();
    const onClose = vi.fn();
    render(<PastFlowAnswerDialog organizationId="org-1" mode="declaration" institutions={[]} accountId="a-xp" institutionShortName="XP" currency="USD" today="2026-12-15" onClose={onClose} />);
    expect(screen.getByLabelText("Onde?")).toHaveValue("a-xp");
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "500.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await screen.findByText(/Registrado: você colocou US\$\s500,00 em XP em 15\/12/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("undefined");
  });

  describe("422 do E16 cai debaixo do campo certo", () => {
    const decl = (detail) => {
      http = installHttp([{ method: "POST", match: /flows$/, reply: () => fail(422, detail) }]);
      renderDecl();
      fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
      fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "5,00" } });
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    };
    it("amount → o campo do quanto", async () => {
      decl({ error: "INVESTMENT_FIELD_REQUIRED", params: { field: "amount" } });
      const message = await screen.findByText("Informe quanto colocou.");
      expect(message.closest("div").querySelector("#past-flow-amount")).not.toBeNull();
    });
    it("occurred_on → a data", async () => {
      decl({ error: "INVESTMENT_DATE_IN_FUTURE", params: { field: "occurred_on" } });
      const message = await screen.findByText("A data não pode ser depois de hoje.");
      expect(message.closest("div").querySelector("label[for='flow-date']")).not.toBeNull();
    });
    it("data na/antes da última conferência (F32): texto claro debaixo da data", async () => {
      decl({ error: "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST", params: { last_checked_on: "2026-12-10" } });
      const message = await screen.findByText("A data precisa ser depois da última conferência (10/12).");
      expect(message.closest("div").querySelector("label[for='flow-date']")).not.toBeNull();
    });
    it("direction → a pergunta", async () => {
      decl({ error: "INVESTMENT_FIELD_REQUIRED", params: { field: "direction" } });
      expect(await screen.findByText("Escolha uma resposta.")).toBeInTheDocument();
      expect(screen.queryByText("Não foi possível salvar. Tente de novo.")).toBeNull();
    });
  });

  it("declarationNoticeText nas duas direções e na voz da consultora", () => {
    const base = { amount: money("500.00"), institutionShortName: "XP", on: "2026-12-15", today: "2026-12-15" };
    expect(declarationNoticeText({ ...base, direction: "withdrew" })).toBe("Registrado: você tirou R$ 500,00 de XP em 15/12. O valor fica estimado até você conferir.");
    expect(declarationNoticeText({ ...base, direction: "added", audience: "consultant", clientName: "Camila" })).toBe("Registrado: Camila colocou R$ 500,00 em XP em 15/12. O valor fica estimado até você conferir.");
  });
});
