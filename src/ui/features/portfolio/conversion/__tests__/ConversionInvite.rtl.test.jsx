/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const previewMock = vi.fn();
const decideMock = vi.fn();
const undoMock = vi.fn();
vi.mock("../../../../../api/incomeConversions", () => ({
  getIncomeConversionPreview: (...a) => previewMock(...a),
  decideIncomeConversion: (...a) => decideMock(...a),
  undoIncomeConversion: (...a) => undoMock(...a),
}));

import { renderHook } from "@testing-library/react";
import { ConversionInvite, ConvertedUndo, YieldTag, useConversionNotice } from "../ConversionInvite.jsx";
import preview from "../../../../../api/__fixtures__/investments/income_conversion_preview.json";

const CAND = { status: "candidate", review_id: null, institution_name: "Nubank", author_label: null };
const tx = (over = {}) => ({ id: 101, desc: "Rendimento", paidOn: "2026-10-31", investmentYield: CAND, ...over });
const wireError = (status) => Object.assign(new Error(String(status)), { response: { status } });
const show = (props = {}) => render(<ConversionInvite tx={tx()} organizationId="org-1" onDecided={vi.fn()} onStale={vi.fn()} {...props} />);

beforeEach(() => {
  previewMock.mockReset().mockResolvedValue(preview);
  decideMock.mockReset().mockResolvedValue({ review_id: "rev-1", transaction_id: 101, decision: "convert", undo: {} });
  undoMock.mockReset().mockResolvedValue({ review_id: "rev-1", undone: true });
});
afterEach(cleanup);

describe("convite: estados (B7 §5)", () => {
  it("sem oferta (investment_yield null ou ausente): nada no DOM e nenhuma chamada", () => {
    const { container, rerender } = show({ tx: tx({ investmentYield: null }) });
    expect(container.innerHTML).toBe("");
    rerender(<ConversionInvite tx={{ id: 1 }} organizationId="org-1" />);
    expect(container.innerHTML).toBe("");
    expect(previewMock).not.toHaveBeenCalled();
  });
  it("linha já convertida: o convite não aparece", () => {
    const { container } = show({ tx: tx({ investmentYield: { ...CAND, status: "converted", review_id: "r" } }) });
    expect(container.innerHTML).toBe("");
  });
  it("com oferta: pede o preview do lançamento e mostra pergunta, efeito e os dois botões (CV3–CV6)", async () => {
    show();
    const note = await screen.findByRole("note", { name: "Convite para converter em rendimento" });
    expect(previewMock).toHaveBeenCalledWith("org-1", 101, expect.objectContaining({ signal: expect.anything() }));
    expect(note.textContent).toContain("Este valor parece ser o quanto seu dinheiro rendeu em Nubank, e não uma renda nova.");
    expect(note.textContent).toContain("Quer contar como rendimento do investimento?");
    expect(note.textContent).toContain("Receitas de outubro: R$ 6.296,15 → R$ 6.200,00");
    expect(note.textContent).toContain("Nubank rendeu em outubro: +R$ 96,15");
    expect(note.textContent).toContain("Nubank: valor continua R$ 12.098,40");
    expect(within(note).getByRole("button", { name: "Contar como rendimento" })).toBeTruthy();
    expect(within(note).getByRole("button", { name: "Deixar como receita" })).toBeTruthy();
    expect(screen.queryByText(/Converter todas/i)).toBeNull();
  });
  it("ganho null: a frase 'rendeu em' não aparece e nunca '+R$ 0,00'", async () => {
    previewMock.mockResolvedValue({ ...preview, institution_month_gain: null, institution_month_gain_reason: { code: "FIRST_CHECK", params: {} } });
    show();
    const note = await screen.findByRole("note");
    expect(note.textContent).not.toContain("rendeu em outubro");
    expect(note.textContent).not.toMatch(/R\$ 0,00/);
  });
  it("ordem de foco: Contar como rendimento, depois Deixar como receita (B7 §6)", async () => {
    show();
    await screen.findByRole("note");
    await userEvent.tab();
    expect(document.activeElement.textContent).toBe("Contar como rendimento");
    await userEvent.tab();
    expect(document.activeElement.textContent).toBe("Deixar como receita");
  });
  it("preview com 409: o convite nem aparece e a página é avisada", async () => {
    previewMock.mockRejectedValue(wireError(409));
    const onStale = vi.fn();
    const { container } = show({ onStale });
    await waitFor(() => expect(onStale).toHaveBeenCalledTimes(1));
    expect(container.innerHTML).toBe("");
  });
});

describe("convite: escrever (E20b)", () => {
  it("Contar como rendimento: manda convert, mostra '…' e desabilita os dois enquanto grava", async () => {
    let finish;
    decideMock.mockReturnValue(new Promise((r) => { finish = r; }));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    expect(decideMock).toHaveBeenCalledWith("org-1", 101, "convert");
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["…", "Deixar como receita"]);
    expect(buttons.every((b) => b.disabled)).toBe(true);
    await userEvent.click(buttons[1]);
    expect(decideMock).toHaveBeenCalledTimes(1);
    finish({ review_id: "rev-1" });
  });
  it("sucesso: avisa a página com a frase CV10 e o review_id; o convite sai", async () => {
    const onDecided = vi.fn();
    const { container } = show({ onDecided });
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith({
      decision: "convert", reviewId: "rev-1", organizationId: "org-1", text: "Agora conta como rendimento: Nubank. Saiu das receitas de outubro.",
    }));
    // O convite recolhe (CollapsibleSection) e só então sai do DOM; nunca depende de onAnimationEnd.
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
  it("sucesso: o convite fica recolhido (invisível) enquanto sai e some por tempo", async () => {
    const { container } = show();
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await waitFor(() => expect(container.querySelector('[data-spec="CV3"]').parentElement.style.visibility).toBe("hidden"));
    expect(container.querySelector('[data-spec="CV3"]').parentElement.parentElement.style.gridTemplateRows).toBe("0fr");
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
  it("movimento reduzido: o convite some na hora, sem recolher", async () => {
    vi.stubGlobal("matchMedia", (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    const { container } = show();
    await userEvent.click(await screen.findByRole("button", { name: "Deixar como receita" }));
    await waitFor(() => expect(decideMock).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
    vi.unstubAllGlobals();
  });
  it("Deixar como receita: manda keep e avisa 'Convite dispensado.'", async () => {
    const onDecided = vi.fn();
    show({ onDecided });
    await userEvent.click(await screen.findByRole("button", { name: "Deixar como receita" }));
    expect(decideMock).toHaveBeenCalledWith("org-1", 101, "keep");
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith({ decision: "keep", reviewId: "rev-1", organizationId: "org-1", text: "Convite dispensado." }));
  });
  it("erro 5xx: linha em T.redDeep, botões voltam, convite continua", async () => {
    decideMock.mockRejectedValue(wireError(500));
    const onDecided = vi.fn();
    show({ onDecided });
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    expect(await screen.findByText("Não foi possível converter. Tente de novo.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Contar como rendimento" }).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Deixar como receita" }).disabled).toBe(false);
    expect(onDecided).not.toHaveBeenCalled();
  });
  it("409 na decisão (oferta vencida): o convite some e a página recarrega", async () => {
    decideMock.mockRejectedValue(wireError(409));
    const onStale = vi.fn(); const onDecided = vi.fn();
    const { container } = show({ onStale, onDecided });
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await waitFor(() => expect(onStale).toHaveBeenCalledTimes(1));
    expect(container.innerHTML).toBe("");
    expect(onDecided).not.toHaveBeenCalled();
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
  });
});

describe("convite: celular (CV-M3)", () => {
  it("botões com altura 44, um embaixo do outro, e o convite com margem 0 12px", async () => {
    show({ isMobile: true });
    const note = await screen.findByRole("note");
    expect(note.style.margin).toBe("12px 12px 0px");
    const [a, b] = within(note).getAllByRole("button");
    expect(a.style.height).toBe("44px");
    expect(b.style.height).toBe("44px");
    expect(a.parentElement.style.flexDirection).toBe("column");
    expect(a.parentElement).toBe(b.parentElement);
  });
  it("computador: botões de 30 e margem alinhada aos campos (107 à esquerda, 14 à direita)", async () => {
    show();
    const note = await screen.findByRole("note");
    expect(note.style.margin).toBe("12px 14px 0px 107px");
    expect(within(note).getAllByRole("button")[0].style.height).toBe("30px");
  });
});

describe("etiqueta da linha (CV1, CV8)", () => {
  it("'parece rendimento' na oferta, 'investimento' na convertida, nada sem oferta", () => {
    const { container, rerender } = render(<YieldTag tx={tx()} />);
    expect(container.textContent).toBe("parece rendimento");
    rerender(<YieldTag tx={tx({ investmentYield: { ...CAND, status: "converted", review_id: "r" } })} />);
    expect(container.textContent).toBe("investimento");
    rerender(<YieldTag tx={tx({ investmentYield: null })} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Desfazer conversão (CV8, E20c)", () => {
  const converted = tx({ investmentYield: { ...CAND, status: "converted", review_id: "rev-9" } });
  it("só na linha convertida, pelo review_id da linha, e avisa a página depois do 200", async () => {
    const onUndone = vi.fn();
    render(<ConvertedUndo tx={converted} organizationId="org-1" onUndone={onUndone} />);
    await userEvent.click(screen.getByRole("button", { name: "Desfazer conversão" }));
    expect(undoMock).toHaveBeenCalledWith("org-1", "rev-9");
    await waitFor(() => expect(onUndone).toHaveBeenCalledTimes(1));
  });
  it("falha: mostra o erro e não avisa a página", async () => {
    undoMock.mockRejectedValue(wireError(500));
    const onUndone = vi.fn();
    render(<ConvertedUndo tx={converted} organizationId="org-1" onUndone={onUndone} />);
    await userEvent.click(screen.getByRole("button", { name: "Desfazer conversão" }));
    expect(await screen.findByText("Não foi possível desfazer. Tente de novo.")).toBeTruthy();
    expect(screen.queryByText(/converter\. Tente/)).toBeNull();
    expect(onUndone).not.toHaveBeenCalled();
  });
  it("candidata ou sem oferta: nada", () => {
    const { container } = render(<ConvertedUndo tx={tx()} organizationId="org-1" />);
    expect(container.innerHTML).toBe("");
  });
});

describe("lista recarregada com o mesmo lançamento (revisão #523, 2 e 3)", () => {
  it("409 no preview com a lista ainda dizendo 'candidate': pergunta e avisa UMA vez, sem laço", async () => {
    previewMock.mockRejectedValue(wireError(409));
    const onStale = vi.fn();
    const view = show({ onStale });
    await waitFor(() => expect(onStale).toHaveBeenCalledTimes(1));
    for (let i = 0; i < 3; i++) { view.rerender(<ConversionInvite tx={tx()} organizationId="org-1" onDecided={vi.fn()} onStale={onStale} />); await new Promise((r) => setTimeout(r, 20)); }
    expect(previewMock).toHaveBeenCalledTimes(1);
    expect(onStale).toHaveBeenCalledTimes(1);
  });
  it("uma recarga no meio da gravação não zera o 'gravando' nem libera clique duplo", async () => {
    let finish;
    decideMock.mockReturnValue(new Promise((r) => { finish = r; }));
    const props = { organizationId: "org-1", onDecided: vi.fn(), onStale: vi.fn() };
    const view = render(<ConversionInvite tx={tx()} {...props} />);
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    view.rerender(<ConversionInvite tx={tx()} {...props} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.every((b) => b.disabled)).toBe(true);
    await userEvent.click(buttons[0]);
    expect(decideMock).toHaveBeenCalledTimes(1);
    expect(previewMock).toHaveBeenCalledTimes(1);
    finish({ review_id: "rev-1" });
  });
  it("uma oferta que volta (outro review/status) refaz o preview", async () => {
    const props = { organizationId: "org-1", onDecided: vi.fn(), onStale: vi.fn() };
    const view = render(<ConversionInvite tx={tx()} {...props} />);
    await screen.findByRole("note");
    view.rerender(<ConversionInvite tx={tx({ id: 102 })} {...props} />);
    await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
  });
});

describe("preview que falha sem ser 409 (revisão #523, 6)", () => {
  it("mostra a linha curta com 'Tentar de novo', que refaz o preview e traz o convite", async () => {
    previewMock.mockRejectedValueOnce(wireError(500));
    show();
    expect(await screen.findByText("Não foi possível carregar o convite. Tente de novo.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Contar como rendimento" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("button", { name: "Contar como rendimento" })).toBeTruthy();
    expect(previewMock).toHaveBeenCalledTimes(2);
  });
});

describe("Desfazer conversão com a conversão já desfeita (revisão #523, 7)", () => {
  const converted = tx({ investmentYield: { ...CAND, status: "converted", review_id: "rev-9" } });
  it.each([404, 409])("%i: recarrega a lista e não diz 'Tente de novo'", async (status) => {
    undoMock.mockRejectedValue(wireError(status));
    const onUndone = vi.fn();
    render(<ConvertedUndo tx={converted} organizationId="org-1" onUndone={onUndone} />);
    await userEvent.click(screen.getByRole("button", { name: "Desfazer conversão" }));
    await waitFor(() => expect(onUndone).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Tente de novo/)).toBeNull();
  });
});

describe("troca de organização com escrita em voo (revisão #523, 5)", () => {
  const toast = (org) => ({ id: "t", label: "x", conversion: { reviewId: "r1", organizationId: org, text: "x" } });
  it("um Desfazer que falha depois da troca não reabre aviso da organização antiga", async () => {
    let fail;
    undoMock.mockReturnValue(new Promise((_, rej) => { fail = rej; }));
    const setUndoToast = vi.fn();
    const hook = renderHook(({ org }) => useConversionNotice({ organizationId: org, setUndoToast, reload: vi.fn() }), { initialProps: { org: "org-1" } });
    const running = hook.result.current.undo(toast("org-1"));
    hook.rerender({ org: "org-2" });
    setUndoToast.mockClear();
    fail(wireError(500));
    await running;
    expect(setUndoToast).not.toHaveBeenCalled();
  });
  it("uma decisão que termina depois da troca não põe aviso nem recarrega", () => {
    const setUndoToast = vi.fn(); const reload = vi.fn();
    const hook = renderHook(({ org }) => useConversionNotice({ organizationId: org, setUndoToast, reload }), { initialProps: { org: "org-1" } });
    hook.rerender({ org: "org-2" });
    setUndoToast.mockClear();
    hook.result.current.onDecided({ decision: "convert", reviewId: "r", text: "t", organizationId: "org-1" });
    expect(setUndoToast).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
