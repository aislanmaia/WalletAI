// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExcessSourceDialog, excessAnswers, excessPromptFromError, excessQuestion } from "../ExcessSourceDialog.jsx";
import { httpError, money } from "./testKit.jsx";

afterEach(cleanup);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const base = { institutionShortName: "XP", available: money("5000.00"), value: money("6000.00"), excess: money("1000.00") };

describe("excessQuestion (A6, T33)", () => {
  it("o exemplo da SPEC", () => {
    expect(excessQuestion(base)).toBe("Em XP havia R$ 5.000,00 sem detalhe, e este investimento é de R$ 6.000,00. De onde vieram os outros R$ 1.000,00?");
  });

  it("disponível 0,00: “não havia dinheiro sem detalhe”", () => {
    expect(excessQuestion({ ...base, available: money("0.00"), excess: money("6000.00") })).toBe("Em XP não havia dinheiro sem detalhe. De onde vieram os R$ 6.000,00?");
  });

  it("balde já reconhecido como parado: “parados” no lugar de “sem detalhe”", () => {
    expect(excessQuestion({ ...base, acknowledged: true })).toBe("Em XP havia R$ 5.000,00 parados, e este investimento é de R$ 6.000,00. De onde vieram os outros R$ 1.000,00?");
    expect(excessQuestion({ ...base, acknowledged: true, available: money("0.00") })).toContain("não havia dinheiro parado");
  });

  it("os números do servidor chegam como texto decimal: vale a moeda da instituição", () => {
    expect(excessQuestion({ institutionShortName: "Avenue", available: "100.00", value: "250.00", excess: "150.00", currency: "USD" })).toBe("Em Avenue havia US$ 100,00 sem detalhe, e este investimento é de US$ 250,00. De onde vieram os outros US$ 150,00?");
  });
});

describe("excessAnswers (voz)", () => {
  it("própria pessoa e consultora, com e sem nome", () => {
    expect(excessAnswers({ institutionShortName: "XP" }).map((a) => a.label)).toEqual(["Coloquei mais dinheiro em XP", "Já estava em XP. Conferir o total"]);
    expect(excessAnswers({ institutionShortName: "XP", audience: "consultant", clientName: "Camila" })[0].label).toBe("Camila colocou mais dinheiro em XP");
    expect(excessAnswers({ institutionShortName: "XP", audience: "consultant", clientName: null })[0].label).toBe("Seu cliente colocou mais dinheiro em XP");
  });
});

describe("excessPromptFromError (o 422 abre a pergunta)", () => {
  it("EXCESS_ANSWER_REQUIRED devolve os números; outro erro, `null`", () => {
    const prompt = excessPromptFromError(httpError(422, "EXCESS_ANSWER_REQUIRED", { source_bucket: "idle_cash", available: "5000.00", value: "6000.00", excess: "1000.00" }), { currency: "BRL" });
    expect(prompt).toEqual({ sourceBucket: "idle_cash", available: "5000.00", value: "6000.00", excess: "1000.00", currency: "BRL" });
    expect(excessPromptFromError(httpError(422, "INVESTMENT_FIELD_REQUIRED", { field: "value" }))).toBeNull();
    expect(excessPromptFromError(new Error("rede"))).toBeNull();
  });
});

describe("ExcessSourceDialog", () => {
  it("pergunta, duas respostas e Cancelar", () => {
    render(<ExcessSourceDialog {...base} onAnswer={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("dialog", { name: "De onde veio o resto?" })).toBeInTheDocument();
    expect(screen.getByText(/Em XP havia R\$\s5\.000,00 sem detalhe/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Já estava em XP. Conferir o total" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });

  it("cada resposta chama onAnswer com o valor do servidor; Cancelar não grava", async () => {
    const onAnswer = vi.fn();
    const onCancel = vi.fn();
    render(<ExcessSourceDialog {...base} onAnswer={onAnswer} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    expect(onAnswer).toHaveBeenLastCalledWith("new_money");
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Já estava em XP/ }));
    expect(onAnswer).toHaveBeenLastCalledWith("already_in_total");
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it("enquanto grava, trava os botões (sem toque duplo); se falha, mostra o erro e continua aberta", async () => {
    let reject;
    const onAnswer = vi.fn(() => new Promise((_, r) => { reject = r; }));
    render(<ExcessSourceDialog {...base} onAnswer={onAnswer} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    fireEvent.click(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await act(async () => { reject(httpError(500, "BOOM")); await Promise.resolve(); });
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível salvar. Tente de novo.");
    expect(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" })).not.toBeDisabled();
  });

  it("Esc cancela (volta ao formulário sem gravar)", () => {
    const onCancel = vi.fn();
    render(<ExcessSourceDialog {...base} onAnswer={() => {}} onCancel={onCancel} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("celular: a folha traz a mesma pergunta e as mesmas respostas", () => {
    render(<ExcessSourceDialog {...base} isMobile onAnswer={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/Em XP havia/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" })).toBeInTheDocument();
  });
});

describe("fluxo completo: o 422 abre a pergunta e a resposta reenvia", () => {
  function Form() {
    const [prompt, setPrompt] = React.useState(null);
    const [sent, setSent] = React.useState([]);
    const save = async (excessAnswer = null) => {
      const error = excessAnswer ? null : httpError(422, "EXCESS_ANSWER_REQUIRED", { source_bucket: "idle_cash", available: "5000.00", value: "6000.00", excess: "1000.00" });
      setSent((list) => [...list, excessAnswer]);
      if (error) { setPrompt(excessPromptFromError(error, { currency: "BRL" })); return; }
      setPrompt(null);
    };
    return (
      <div>
        <button type="button" onClick={() => save()}>Salvar</button>
        <span data-testid="sent">{JSON.stringify(sent)}</span>
        {prompt ? <ExcessSourceDialog institutionShortName="XP" available={prompt.available} value={prompt.value} excess={prompt.excess} currency={prompt.currency} onAnswer={save} onCancel={() => setPrompt(null)} /> : null}
      </div>
    );
  }

  it("salvar → 422 → “De onde veio o resto?” → resposta → reenvia com `excess_answer`; cancelar volta sem gravar", async () => {
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.getByRole("dialog", { name: "De onde veio o resto?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("sent").textContent).toBe("[null]");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    fireEvent.click(screen.getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    await flush();
    expect(screen.getByTestId("sent").textContent).toBe('[null,null,"new_money"]');
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Esc fecha só a janela de cima", () => {
  it("a pergunta empilhada sobre o formulário fecha com Esc e o formulário continua aberto; o Esc seguinte fecha o formulário", async () => {
    const { CheckValueDialog } = await import("../CheckValueDialog.jsx");
    const { installHttp, ok } = await import("../../model/__tests__/portfolioHttpDouble.js");
    const http = installHttp([{ method: "GET", match: /checks\/draft/, reply: () => ok({ today: "2026-12-15", client_first_name: null, rows: [{ account_id: "a-xp", name: "XP", short_name: "XP", currency: "BRL", last_check: null, stale: false, stale_alert: null, question_since: null, prefill: null, pending_answers: [] }] }) }]);
    const onClose = vi.fn();
    const onCancel = vi.fn();
    function Stack() {
      const [asking, setAsking] = React.useState(false);
      React.useEffect(() => { const t = setTimeout(() => setAsking(true), 50); return () => clearTimeout(t); }, []);
      return (
        <>
          <CheckValueDialog organizationId="org-1" accountId="a-xp" onClose={onClose} />
          {asking ? <ExcessSourceDialog institutionShortName="XP" available={money("1.00")} value={money("2.00")} excess={money("1.00")} onAnswer={() => {}} onCancel={() => { onCancel(); setAsking(false); }} /> : null}
        </>
      );
    }
    render(<Stack />);
    await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.keyDown(document, { key: "Escape" });
    await flush();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    http.uninstall();
  });
});
