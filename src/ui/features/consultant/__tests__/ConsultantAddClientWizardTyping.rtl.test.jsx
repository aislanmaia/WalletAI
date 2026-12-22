// @vitest-environment jsdom
// QA 2026-12-22: cada campo do assistente "Adicionar cliente" aceita uma digitação
// inteira sem perder o foco (um componente recriado a cada render deixaria entrar só
// o primeiro caractere), e nenhuma tela promete um e-mail de convite que a API não manda.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("../../../../api/consultant", () => ({
  createConsultantClient: vi.fn(),
  listConsultantCategoryTemplates: vi.fn().mockResolvedValue([]),
}));

import { createConsultantClient } from "../../../../api/consultant";
import { ConsultantAddClientWizard } from "../ConsultantAddClientWizard.jsx";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// user-event lê `{` e `[` como início de tecla especial: dobrados, viram o caractere.
const literal = (ch) => (ch === "{" || ch === "[" ? ch + ch : ch);

/** Digita tecla a tecla e confere, depois de CADA tecla, que o foco ficou no campo. */
async function typeKeepingFocus(user, field, text) {
  await user.click(field);
  await user.clear(field);
  for (let i = 0; i < text.length; i += 1) {
    await user.keyboard(literal(text[i]));
    expect(document.activeElement, `foco depois de "${text.slice(0, i + 1)}"`).toBe(field);
  }
  return field.value;
}

const next = (user) => user.click(screen.getByRole("button", { name: /Continuar/ }));

/** Abre o assistente e avança até o passo pedido (1 a 7) com o mínimo válido. */
async function openAt(step) {
  const user = userEvent.setup();
  render(<ConsultantAddClientWizard open onClose={() => {}} />);
  if (step > 1) {
    await user.type(screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana");
    await user.type(screen.getByPlaceholderText("mariana@email.com"), "ana@x.com");
    await next(user);
  }
  if (step > 2) {
    await user.type(screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Org");
    await next(user);
  }
  for (let s = 3; s < step; s += 1) await next(user);
  return user;
}

describe("<ConsultantAddClientWizard> digitação mantém o foco", () => {
  it("passo 01: nome, e-mail, telefone e ocupação", async () => {
    const user = await openAt(1);
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana Lúcia D'Ávila-Souza")).toBe("Ana Lúcia D'Ávila-Souza");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("mariana@email.com"), "ana.lucia+teste@exemplo.com.br")).toBe("ana.lucia+teste@exemplo.com.br");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("(11) 90000-0000"), "(85) 98888-7777")).toBe("(85) 98888-7777");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Autônomo · TI"), "Médica · Plantão & Clínica [PJ]")).toBe("Médica · Plantão & Clínica [PJ]");
  });

  it("passo 02: nome da organização e renda em R$", async () => {
    const user = await openAt(2);
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Família D'Ávila & Cia.")).toBe("Família D'Ávila & Cia.");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "850000")).toBe("8.500,00");
  });

  it("passo 03: saldo inicial em R$", async () => {
    const user = await openAt(3);
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "123456")).toBe("1.234,56");
  });

  it("passo 04: cartão (apelido, limite, dias; dias só com dígitos)", async () => {
    const user = await openAt(4);
    await user.click(screen.getByRole("button", { name: "Sim, usa cartão" }));
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Nubank Roxinho"), "Itaú Personnalité Black")).toBe("Itaú Personnalité Black");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "500000")).toBe("5.000,00");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("10"), "a1b2c3")).toBe("12");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("3"), "8")).toBe("8");
  });

  it("passo 05: receita (descrição, valor, dia)", async () => {
    const user = await openAt(5);
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("Ex.: Salário, Pró-labore…"), "Pró-labore (líquido)")).toBe("Pró-labore (líquido)");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("0,00"), "620000")).toBe("6.200,00");
    expect(await typeKeepingFocus(user, screen.getByPlaceholderText("5"), "6")).toBe("6");
  });

  it("passo 06: observações com quebra de linha", async () => {
    const user = await openAt(6);
    const notes = screen.getByPlaceholderText(/Contexto, histórico/);
    expect(await typeKeepingFocus(user, notes, "Quitar o cartão.")).toBe("Quitar o cartão.");
    await user.keyboard("{Enter}Revisar em março!");
    expect(document.activeElement).toBe(notes);
    expect(notes.value).toBe("Quitar o cartão.\nRevisar em março!");
  });
});

describe("<ConsultantAddClientWizard> o link é do consultor, não um e-mail", () => {
  const promisesEmail = /convite|enviamos|enviaremos|por e-mail|recebe(rá)? um e-mail/i;

  it("nenhum passo nem a tela de sucesso promete e-mail ao cliente", async () => {
    createConsultantClient.mockResolvedValue({
      organization_id: "org-1",
      client_name: "Ana Souza",
      set_password_link: "https://fincla.com/?reset_token=abc",
    });
    const user = await openAt(1);
    const dialog = () => screen.getByRole("dialog");
    expect(dialog().textContent).not.toMatch(promisesEmail);
    await user.type(screen.getByPlaceholderText("Ex.: Mariana Torres"), "Ana Souza");
    await user.type(screen.getByPlaceholderText("mariana@email.com"), "ana@x.com");
    for (let step = 2; step <= 7; step += 1) {
      await next(user);
      if (step === 2) await user.type(screen.getByPlaceholderText("Ex.: Finanças de Mariana"), "Org");
      expect(dialog().textContent, `passo ${step}`).not.toMatch(promisesEmail);
    }
    expect(within(dialog()).getByText(/você recebe o link de acesso para enviar ao cliente/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Criar cliente/ }));

    expect(await screen.findByText("Cliente adicionado!")).toBeInTheDocument();
    expect(screen.getByLabelText("Link de definição de senha")).toHaveValue("https://fincla.com/?reset_token=abc");
    expect(dialog().textContent).not.toMatch(promisesEmail);
  });
});
