/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditCardDialog } from "../EditCardDialog.jsx";

const card = { id: 7, brand: "Visa", description: "Azul", last4: "7112", credit_limit: 5000, due_day: 10, closing_day: 3, color: null };

function setup(overrides = {}, props = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<EditCardDialog card={{ ...card, ...overrides }} organizationId="org" isMobile={false} onSave={onSave} onClose={() => {}} {...props} />);
  return { onSave, save: () => screen.getByRole("button", { name: /Salvar/ }) };
}

afterEach(cleanup);

describe("EditCardDialog — o fechamento é obrigatório", () => {
  it("salva com o fechamento atual", async () => {
    const { onSave, save } = setup();
    expect(save()).toBeEnabled();
    await userEvent.setup().click(save());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ closing_day: 3 }));
  });

  it("não deixa salvar com o fechamento vazio e sugere 7 dias antes do vencimento", async () => {
    const user = userEvent.setup();
    const { save } = setup();
    await user.clear(screen.getAllByLabelText("Dia do fechamento")[0]);
    expect(save()).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Usar dia 3/ }));
    expect(screen.getAllByLabelText("Dia do fechamento")[0]).toHaveValue("3");
    expect(save()).toBeEnabled();
  });
});

describe("EditCardDialog — desde quando os novos dias valem", () => {
  it("manda apply_from escolhido quando o vencimento muda, com a próxima fatura pré-selecionada", async () => {
    const user = userEvent.setup();
    const { onSave, save } = setup();
    const due = screen.getAllByLabelText("Dia do vencimento")[0];
    await user.clear(due);
    await user.type(due, "15");

    expect(screen.getByRole("radio", { name: /A partir da próxima fatura/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /A partir da fatura aberta/ }));
    await user.click(save());

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ due_day: 15, apply_from: "open_invoice" }));
  });

  it("não manda apply_from quando os dias não mudam", async () => {
    const { onSave, save } = setup();
    await userEvent.setup().click(save());

    expect(onSave.mock.calls[0][0]).not.toHaveProperty("apply_from");
  });

  it("corrigir o histórico só salva depois da confirmação", async () => {
    const user = userEvent.setup();
    const { onSave, save } = setup();
    const due = screen.getAllByLabelText("Dia do vencimento")[0];
    await user.clear(due);
    await user.type(due, "15");

    await user.click(screen.getByRole("radio", { name: /Corrigir todo o histórico/ }));
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(save());

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ apply_from: "all_history" }));
  });
});

describe("EditCardDialog — cancelar a mudança agendada", () => {
  const withSchedule = {
    due_day: 10, closing_day: 3,
    cycle_rules: [
      { effective_year: 1900, effective_month: 1, due_day: 10, closing_day: 3 },
      { effective_year: 2099, effective_month: 3, due_day: 20, closing_day: 13 },
    ],
  };

  it("oferece cancelar quando há mudança agendada e chama o handler do hub", async () => {
    const onCancelScheduled = vi.fn().mockResolvedValue(undefined);
    render(<EditCardDialog card={{ ...card, ...withSchedule }} organizationId="org" isMobile={false} onSave={vi.fn()} onCancelScheduled={onCancelScheduled} onClose={() => {}} />);

    expect(screen.getByText(/a partir da fatura de mar\/2099, vence dia 20 e fecha dia 13/)).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Cancelar mudança agendada/ }));
    await user.click(screen.getByRole("button", { name: /Sim, cancelar a mudança/ }));

    expect(onCancelScheduled).toHaveBeenCalledTimes(1);
  });

  it("não deixa salvar o formulário enquanto o cancelamento está em andamento", async () => {
    const onSave = vi.fn();
    let finish;
    const onCancelScheduled = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<EditCardDialog card={{ ...card, ...withSchedule }} organizationId="org" isMobile={false} onSave={onSave} onCancelScheduled={onCancelScheduled} onClose={() => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /Cancelar mudança agendada/ }));
    await user.click(screen.getByRole("button", { name: /Sim, cancelar a mudança/ }));

    expect(screen.getByRole("button", { name: /Salvar/ }).disabled).toBe(true);
    finish();
    await waitFor(() => expect(screen.getByRole("button", { name: /Salvar/ }).disabled).toBe(false));
  });

  it("sem mudança agendada não há o que cancelar", () => {
    render(<EditCardDialog card={card} organizationId="org" isMobile={false} onSave={vi.fn()} onCancelScheduled={vi.fn()} onClose={() => {}} />);

    expect(screen.queryByRole("button", { name: /Cancelar mudança agendada/ })).toBeNull();
  });
});

describe("EditCardDialog — limite na moeda do cartão (#284 + máscara F53)", () => {
  const limitField = () => screen.getByLabelText(/Limite total/);
  const paste = (text) => fireEvent.paste(limitField(), { clipboardData: { getData: () => text } });

  it("cartão em US$: digitar 150000 ou colar '1,500' dá '1,500.00' e 1500; o limite atual (5.000,00) aparece mascarado e válido", async () => {
    const user = userEvent.setup();
    const { onSave, save } = setup({ currency: "USD" });
    expect(limitField()).toHaveValue("5,000.00");
    expect(save()).toBeEnabled();
    await user.clear(limitField());
    await user.type(limitField(), "150000");
    expect(limitField()).toHaveValue("1,500.00");
    paste("1,500");
    expect(limitField()).toHaveValue("1,500.00");
    await user.click(save());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ credit_limit: 1500 }));
  });

  it("cartão em US$: '1234,567' colado é ambíguo e é recusado — o campo não muda", async () => {
    const user = userEvent.setup();
    setup({ currency: "USD" });
    await user.clear(limitField());
    paste("1234,567");
    expect(limitField()).toHaveValue("");
  });

  it("cartão em R$: digitar 150050 dá '1.500,50' e salva 1500,5; colar '1,500.00' cai em '1.500,00'", async () => {
    const user = userEvent.setup();
    const { onSave, save } = setup({ currency: "BRL" });
    await user.clear(limitField());
    paste("1,500.00");
    expect(limitField()).toHaveValue("1.500,00");
    await user.clear(limitField());
    await user.type(limitField(), "150050");
    expect(limitField()).toHaveValue("1.500,50");
    await user.click(save());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ credit_limit: 1500.5 }));
  });

  it("cartão em US$, salvando sem sair do campo: 150000 ainda vai 1500", async () => {
    const user = userEvent.setup();
    const { onSave, save } = setup({ currency: "USD" });
    await user.clear(limitField());
    await user.type(limitField(), "150000");
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ credit_limit: 1500 })));
  });
});

describe("EditCardDialog: focusField='limit' (Alterar limite, F09)", () => {
  it("abre com o foco no campo de limite total", async () => {
    setup({}, { focusField: "limit" });
    await waitFor(() => expect(screen.getByPlaceholderText("Não cadastrado")).toHaveFocus());
  });

  it("sem focusField o foco fica no painel, como sempre (o limite não rouba o foco)", async () => {
    setup();
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveFocus());
    expect(screen.getByPlaceholderText("Não cadastrado")).not.toHaveFocus();
  });

  it("um focusField desconhecido não faz nada", async () => {
    setup({}, { focusField: "name" });
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveFocus());
  });

  it("também vale no celular", async () => {
    render(<EditCardDialog card={card} organizationId="org" isMobile onSave={vi.fn()} onClose={() => {}} focusField="limit" />);
    await waitFor(() => expect(screen.getByPlaceholderText("Não cadastrado")).toHaveFocus());
  });
});

describe("EditCardDialog — Excluir cartão (TI.106, D95)", () => {
  const deleteCard = (over = {}) => ({ loadCounts: vi.fn(async () => ({ invoices_count: 14, purchases_count: 212 })), onDelete: vi.fn(async () => ({ ok: true })), onArchiveInstead: vi.fn(), ...over });

  it("sem a configuração de exclusão o botão não existe", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Excluir cartão" })).toBeNull();
  });

  it("o botão abre a janela de excluir com as contagens reais e Cancelar volta ao editar", async () => {
    const user = userEvent.setup();
    const dc = deleteCard();
    setup({}, { deleteCard: dc });
    await user.click(screen.getByRole("button", { name: "Excluir cartão" }));
    expect(await screen.findByRole("alertdialog", { name: "Excluir Azul ••7112?" })).toBeInTheDocument();
    expect(await screen.findByText("apaga as 14 faturas")).toBeInTheDocument();
    await user.click(within(screen.getByRole("alertdialog", { name: "Excluir Azul ••7112?" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog", { name: "Excluir Azul ••7112?" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Editar cartão" })).toBeInTheDocument();
    expect(dc.onDelete).not.toHaveBeenCalled();
  });

  it("Esc com a confirmação aberta fecha SÓ a confirmação; a edição fica com o que foi mudado", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    setup({}, { deleteCard: deleteCard(), onClose });
    const limit = screen.getByPlaceholderText("Não cadastrado");
    await user.clear(limit); await user.type(limit, "7777");
    await user.click(screen.getByRole("button", { name: "Excluir cartão" }));
    await screen.findByRole("alertdialog", { name: "Excluir Azul ••7112?" });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Editar cartão" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Não cadastrado")).toHaveValue("77,77");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("confirmar chama onDelete uma vez e fecha a edição", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const dc = deleteCard();
    setup({}, { deleteCard: dc, onClose });
    await user.click(screen.getByRole("button", { name: "Excluir cartão" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Excluir Azul ••7112?" });
    await user.click(within(dialog).getByRole("button", { name: "Excluir cartão" }));
    await waitFor(() => expect(dc.onDelete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("'arquivar' dentro da janela chama onArchiveInstead", async () => {
    const user = userEvent.setup();
    const dc = deleteCard();
    setup({}, { deleteCard: dc });
    await user.click(screen.getByRole("button", { name: "Excluir cartão" }));
    await user.click(await screen.findByRole("button", { name: "arquivar" }));
    expect(dc.onArchiveInstead).toHaveBeenCalledTimes(1);
  });
});

