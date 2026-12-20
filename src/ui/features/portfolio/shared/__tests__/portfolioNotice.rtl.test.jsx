// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replayUndo = vi.fn();
let keyN = 0;
const notifyPortfolioChanged = vi.fn();
vi.mock("../../model/portfolioInvalidation.js", () => ({ notifyPortfolioChanged: (...a) => notifyPortfolioChanged(...a) }));
vi.mock("../../../../../api/debts", () => ({ replayUndo: (...a) => replayUndo(...a), newUndoKey: () => `undo-key-${(keyN += 1)}-00000000` }));

import { clearPortfolioNotice, investmentErrorView, showPortfolioNotice, useClearPortfolioNoticeOnOrganizationChange } from "../portfolioNotice.jsx";
import { httpError } from "./testKit.jsx";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const BE_UNDO = { method: "POST", path: "/v1/investments/checks/batches/b-1/undo", body: null };

function fakeRouter(initialPath) {
  const listeners = new Set();
  const router = {
    state: { location: { pathname: initialPath } },
    subscribe: (_event, cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    navigate: (path) => { router.state = { location: { pathname: path } }; listeners.forEach((cb) => cb()); },
  };
  return router;
}

beforeEach(() => { notifyPortfolioChanged.mockReset(); replayUndo.mockReset(); replayUndo.mockResolvedValue({}); keyN = 0; });
afterEach(async () => { clearPortfolioNotice(); await flush(); cleanup(); });

describe("portfolioNotice (aviso pós-gravação com Desfazer, sem cronômetro)", () => {
  it("o texto do aviso quebra em duas linhas em vez de ser cortado ao lado do Desfazer (D8)", async () => {
    showPortfolioNotice({ id: "n-wrap", text: "Fundo QA Multimercado saiu da carteira.", undo: { run: vi.fn() }, isMobile: true });
    await flush();
    const text = screen.getByText("Fundo QA Multimercado saiu da carteira.");
    expect(text.style.whiteSpace).not.toBe("nowrap");
    expect(text.style.textOverflow).not.toBe("ellipsis");
    expect(text.style.overflow).not.toBe("hidden");
    expect(screen.getByRole("button", { name: /Desfazer/ })).toBeInTheDocument();
  });

  it("Desfazer da declaração (E16) coberta por uma conferência: 409 FLOW_COVERED_BY_CHECK (F32)", async () => {
    replayUndo.mockRejectedValue(httpError(409, "FLOW_COVERED_BY_CHECK", {}));
    showPortfolioNotice({ id: "n10", text: "Registrado.", undo: BE_UNDO, organizationId: "org-1" });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await flush();
    expect(screen.getByText("Esta movimentação já entrou numa conferência. Desfaça a conferência primeiro.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
  });

  it("Desfazer recusado com 409 NEWER_CHECK_EXISTS (F31): diz para desfazer primeiro a conferência mais recente", async () => {
    replayUndo.mockRejectedValue(httpError(409, "NEWER_CHECK_EXISTS", {}));
    showPortfolioNotice({ id: "n9", text: "Conferência salva.", undo: BE_UNDO, organizationId: "org-1" });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await flush();
    expect(screen.getByText("Desfaça primeiro a conferência mais recente desta instituição.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
    expect(notifyPortfolioChanged).not.toHaveBeenCalled();
  });

  it("mostra o texto e o Desfazer fora da árvore da tela (sobrevive a ela desmontar)", async () => {
    const { unmount } = render(<div>tela</div>);
    showPortfolioNotice({ id: "n1", text: "3 conferências salvas em 15/12.", undo: { run: vi.fn() } });
    await flush();
    unmount();
    expect(screen.getByText("3 conferências salvas em 15/12.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Desfazer/ })).toBeInTheDocument();
  });

  it("sai quando a rota vai para fora de `arrivePath` (próxima ação), e continua na de chegada", async () => {
    const router = fakeRouter("/investments/check");
    showPortfolioNotice({ id: "n2", text: "Salvo.", undo: { run: vi.fn() }, router, arrivePath: "/investments" });
    await flush();
    router.navigate("/investments");
    await flush();
    expect(screen.getByText("Salvo.")).toBeInTheDocument();
    router.navigate("/cards");
    await flush();
    expect(screen.queryByText("Salvo.")).toBeNull();
  });

  it("Desfazer com undo cru do servidor: reenvia o `undo` com UMA chave de idempotência, a mesma no toque duplo", async () => {
    showPortfolioNotice({ id: "n3", text: "Salvo.", undo: BE_UNDO, organizationId: "org-1" });
    await flush();
    const button = screen.getByRole("button", { name: /Desfazer/ });
    fireEvent.click(button);
    fireEvent.click(button);
    await flush();
    expect(keyN).toBe(1);
    for (const call of replayUndo.mock.calls) {
      expect(call.slice(0, 2)).toEqual(["org-1", BE_UNDO]);
      expect(call[2].idempotencyKey).toBe("undo-key-1-00000000");
    }
  });

  it("depois do Desfazer que deu certo avisa as leituras da organização (com a instituição, se informada)", async () => {
    showPortfolioNotice({ id: "n4", text: "Salvo.", undo: BE_UNDO, organizationId: "org-1", accountId: "acc-9" });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await flush();
    expect(notifyPortfolioChanged).toHaveBeenCalledTimes(1);
    expect(notifyPortfolioChanged).toHaveBeenCalledWith("org-1", { accountId: "acc-9", positionId: null });
    expect(screen.queryByText("Salvo.")).toBeNull();
  });

  it("falha ao desfazer: o aviso vira “Não foi possível salvar”, sem Desfazer, e ninguém é avisado", async () => {
    replayUndo.mockRejectedValueOnce(new Error("boom"));
    showPortfolioNotice({ id: "n5", text: "Salvo.", undo: BE_UNDO, organizationId: "org-1" });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/ }));
    await flush();
    expect(screen.getByText("Não foi possível salvar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
    expect(notifyPortfolioChanged).not.toHaveBeenCalled();
  });

  it("aviso sem undo: só texto; um aviso novo substitui o anterior", async () => {
    showPortfolioNotice({ id: "n6", text: "Primeiro." });
    await flush();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
    showPortfolioNotice({ id: "n7", text: "Segundo." });
    await flush();
    expect(screen.queryByText("Primeiro.")).toBeNull();
    expect(screen.getByText("Segundo.")).toBeInTheDocument();
  });

  it("um aviso nunca atravessa a troca de organização: some e o Desfazer não é reenviado", async () => {
    const { rerender } = renderHook(({ org }) => useClearPortfolioNoticeOnOrganizationChange(org), { initialProps: { org: "org-a" } });
    showPortfolioNotice({ id: "o1", text: "Salvo na org A.", undo: BE_UNDO, organizationId: "org-a" });
    await flush();
    rerender({ org: "org-a" });
    expect(screen.getByText("Salvo na org A.")).toBeInTheDocument();
    rerender({ org: "org-b" });
    await flush();
    expect(screen.queryByText("Salvo na org A.")).toBeNull();
    expect(replayUndo).not.toHaveBeenCalled();
  });
});

describe("investmentErrorView (A8: o texto do erro, no campo certo)", () => {
  it("obrigatório por campo: `value` → “Informe o valor de hoje.”; campo de linha “rows[0].value” também", () => {
    expect(investmentErrorView(httpError(422, "INVESTMENT_FIELD_REQUIRED", { field: "value" }))).toMatchObject({ field: "value", text: "Informe o valor de hoje." });
    expect(investmentErrorView(httpError(422, "INVESTMENT_FIELD_REQUIRED", { field: "rows[0].value" }))).toMatchObject({ field: "value", text: "Informe o valor de hoje." });
    expect(investmentErrorView(httpError(422, "INVESTMENT_FIELD_REQUIRED", { field: "flow_answer" }))).toMatchObject({ field: "flow_answer", text: "Escolha uma resposta." });
  });

  it("data no futuro e conferência antes da última, no campo de data", () => {
    expect(investmentErrorView(httpError(422, "INVESTMENT_DATE_IN_FUTURE", { field: "rows[0].as_of", today: "2026-12-15" }))).toMatchObject({ field: "as_of", text: "A data não pode ser depois de hoje." });
    expect(investmentErrorView(httpError(422, "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST", { last_checked_on: "2026-11-30" }), { today: "2026-12-15" })).toMatchObject({ field: "as_of", text: "A data não pode ser antes da última conferência (30/11)." });
  });

  it("quanto colocou/tirou pela resposta; resposta com valor proibido é erro de programação (texto genérico)", () => {
    expect(investmentErrorView(httpError(422, "FLOW_AMOUNT_REQUIRED"), { answer: "added" })).toMatchObject({ field: "flow_amount", text: "Informe quanto colocou." });
    expect(investmentErrorView(httpError(422, "FLOW_AMOUNT_REQUIRED"), { answer: "withdrew" })).toMatchObject({ field: "flow_amount", text: "Informe quanto tirou." });
    expect(investmentErrorView(httpError(422, "FLOW_AMOUNT_NOT_ALLOWED"))).toMatchObject({ field: null, text: "Não foi possível salvar. Tente de novo." });
  });

  it("primeira conferência, ocupado e erro de rede/desconhecido", () => {
    expect(investmentErrorView(httpError(409, "FIRST_CHECK_HAS_NO_FLOW"))).toMatchObject({ text: "A primeira conferência é o ponto de partida: ainda não há o que comparar." });
    expect(investmentErrorView(httpError(409, "INVESTMENT_BUSY"))).toMatchObject({ text: "Outra alteração está em andamento. Tente de novo em alguns segundos." });
    expect(investmentErrorView(new Error("rede"))).toMatchObject({ code: null, field: null, text: "Não foi possível salvar. Tente de novo." });
  });

  it("`EXCESS_ANSWER_REQUIRED` não é texto: devolve o código e os números para abrir a pergunta", () => {
    const view = investmentErrorView(httpError(422, "EXCESS_ANSWER_REQUIRED", { source_bucket: "idle_cash", available: { amount: "5000.00", currency: "BRL" }, value: { amount: "6000.00", currency: "BRL" }, excess: { amount: "1000.00", currency: "BRL" } }));
    expect(view.code).toBe("EXCESS_ANSWER_REQUIRED");
    expect(view.params.excess.amount).toBe("1000.00");
    expect(view.text).toBeNull();
  });
});
