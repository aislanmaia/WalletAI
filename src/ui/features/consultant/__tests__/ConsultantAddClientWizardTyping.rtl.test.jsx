// @vitest-environment jsdom
// QA 2026-12-22: cada campo do assistente "Adicionar cliente" aceita uma digitação
// inteira sem perder o foco (um componente recriado a cada render deixaria entrar só
// o primeiro caractere), e nenhuma tela promete um e-mail de convite que a API não manda.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("../../../../api/consultant", () => ({
  createConsultantClient: vi.fn(),
  listConsultantCategoryTemplates: vi.fn().mockResolvedValue([]),
}));

import { ConsultantAddClientWizard } from "../ConsultantAddClientWizard.jsx";

afterEach(() => cleanup());

/** Digita tecla a tecla e confere, depois de CADA tecla, foco e valor acumulado. */
async function typeKeepingFocus(user, field, text) {
  await user.click(field);
  await user.clear(field);
  for (let i = 0; i < text.length; i += 1) {
    await user.keyboard(text[i] === "{" ? "{{" : text[i]);
    const live = document.activeElement;
    expect(live, `foco depois de "${text.slice(0, i + 1)}"`).toBe(field);
  }
  return field.value;
}

const next = (user) => user.click(screen.getByRole("button", { name: /Continuar/ }));

describe("<ConsultantAddClientWizard> digitação", () => {
  it("todos os campos de texto mantêm o foco e recebem tudo o que foi digitado", async () => {
    const user = userEvent.setup();
    render(<ConsultantAddClientWizard open onClose={() => {}} />);

    // 01 · cliente
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana Lúcia D'Ávila-Souza")).toBe("Ana Lúcia D'Ávila-Souza");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("mariana@email.com"), "ana.lucia+teste@exemplo.com.br")).toBe("ana.lucia+teste@exemplo.com.br");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("(11) 90000-0000"), "(85) 98888-7777")).toBe("(85) 98888-7777");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Autônomo · TI"), "Médica · Plantão & Clínica")).toBe("Médica · Plantão & Clínica");
    await next(user);

    // 02 · organização
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Família D'Ávila & Cia.")).toBe("Família D'Ávila & Cia.");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "850000")).toBe("8.500,00");
    await next(user);

    // 03 · saldo
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "123456")).toBe("1.234,56");
    await next(user);

    // 04 · cartão
    await user.click(screen.getByRole("button", { name: "Sim, usa cartão" }));
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Nubank Roxinho"), "Itaú Personnalité Black")).toBe("Itaú Personnalité Black");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "500000")).toBe("5.000,00");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("10"), "15")).toBe("15");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("3"), "8")).toBe("8");
    await next(user);

    // 05 · receita
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Salário, Pró-labore…"), "Pró-labore (líquido)")).toBe("Pró-labore (líquido)");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "620000")).toBe("6.200,00");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("5"), "6")).toBe("6");
    await next(user);

    // 06 · perfil (textarea, com quebra de linha)
    const notes = screen.getByPlaceholderText(/Contexto, histórico/);
    await user.click(notes);
    await user.keyboard("Quer quitar o cartão.{Enter}Revisar em março!");
    expect(document.activeElement).toBe(notes);
    expect(notes.value).toBe("Quer quitar o cartão.\nRevisar em março!");
    await next(user);

    // 07 · revisão mostra o que foi digitado
    expect(screen.getAllByText("Ana Lúcia D'Ávila-Souza").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Família D'Ávila & Cia.").length).toBeGreaterThan(0);
  });

  it("os dias do cartão e da receita aceitam só dígitos, até 2", async () => {
    const user = userEvent.setup();
    render(<ConsultantAddClientWizard open onClose={() => {}} />);
    await user.type(screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana");
    await user.type(screen.getByPlaceholderText("mariana@email.com"), "ana@x.com");
    await next(user);
    await user.type(screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Org");
    await next(user);
    await next(user);
    await user.click(screen.getByRole("button", { name: "Sim, usa cartão" }));
    const due = screen.getByPlaceholderText("10");
    await user.clear(due);
    await user.type(due, "a1b2c3");
    expect(due.value).toBe("12");
    expect(document.activeElement).toBe(due);
  });

  it("nenhum passo promete convite por e-mail: o consultor é quem envia o link", async () => {
    const user = userEvent.setup();
    render(<ConsultantAddClientWizard open onClose={() => {}} />);
    const promises = /convite por e-mail|convite de acesso é enviado|enviar o convite|recebe um convite/i;
    expect(document.body.textContent).not.toMatch(promises);
    await user.type(screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana");
    await user.type(screen.getByPlaceholderText("mariana@email.com"), "ana@x.com");
    for (let step = 0; step < 6; step += 1) {
      if (step === 1) await user.type(screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Org");
      await next(user);
      expect(document.body.textContent, `passo ${step + 2}`).not.toMatch(promises);
    }
    expect(screen.getByText(/você recebe o link de acesso para enviar ao cliente/)).toBeInTheDocument();
  });
});
