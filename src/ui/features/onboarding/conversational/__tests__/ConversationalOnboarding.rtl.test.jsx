// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  linkWhatsAppPhone: vi.fn(),
  listWhatsAppConnections: vi.fn(),
  getAssistantInfo: vi.fn(),
  resolveOnboardingOrganization: vi.fn(),
}));
vi.mock("../../../../../api/whatsappConnections", () => ({
  linkWhatsAppPhone: mocks.linkWhatsAppPhone,
  listWhatsAppConnections: mocks.listWhatsAppConnections,
  getAssistantInfo: mocks.getAssistantInfo,
}));
vi.mock("../../onboardingApi.js", () => ({ resolveOnboardingOrganization: mocks.resolveOnboardingOrganization }));
// O aparelho dos testes não tem fuso (F-K1: America/Sao_Paulo); nunca o da máquina.
vi.mock("../../../../time/timezoneCatalog.js", async (importOriginal) => ({ ...(await importOriginal()), deviceTimezone: () => null }));

import { ConversationalOnboarding } from "../ConversationalOnboarding.jsx";

const btn = (name) => screen.getByRole("button", { name });
const click = (name) => fireEvent.click(btn(name));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** A fala da Ana tem palavras em destaque (elementos separados): confere pelo texto corrido da tela. */
const said = (re) => re.test(document.body.textContent.replace(/\s+/g, " "));
const chip = (groupName, name) => fireEvent.click(within(screen.getByRole("group", { name: groupName })).getByRole("button", { name }));

function mount({ welcome = false, ...props } = {}) {
  const onComplete = vi.fn();
  const utils = render(<ConversationalOnboarding ownerName="Marina Souza" onComplete={onComplete} {...props} />);
  if (!welcome) click("Vamos lá"); // pula a tela de boas-vindas (sem pergunta); o passo 1 é a pergunta dos motivos
  return { onComplete, ...utils };
}

function fillAccount() {
  type("Nome da conta", "Nubank");
  type("Saldo inicial (R$)", "2.450,00");
  click("Criar conta e continuar");
}

function fillCard() {
  click("Sim, uso cartão");
  type("Apelido do cartão", "Roxinho");
  click("Continuar");
  click("Visa");
  type("Últimos 4 dígitos", "7728");
  click("Continuar");
  chip("Fecha no dia", "3");
  chip("Vence no dia", "10");
  click("Continuar");
  click("Salvar cartão");
}

function fillIncome() {
  click("Sim, um valor fixo");
  type("Valor por mês", "4.800,00");
  chip("Cai no dia", "5");
  click("Continuar");
}

function fillGoal() {
  click("Reserva de emergência");
  type("Quanto você quer juntar?", "18.000,00");
  chip("Em quanto tempo?", "1 ano");
  click("Continuar");
}

/** Prazo "1 ano" a partir de hoje (data local), como a tela calcula. Chamado dentro do teste. */
const oneYearAhead = () => {
  const d = new Date();
  const y = d.getFullYear() + 1;
  const m = d.getMonth() + 1;
  const last = new Date(y, m, 0).getDate();
  const short = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][m - 1];
  return { iso: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`, label: `${short}/${y}` };
};

function goToStep(n) {
  click("Controlar o cartão de crédito");
  click("Continuar");
  if (n === 2) return;
  fillAccount();
  if (n === 3) return;
  fillCard();
  if (n === 4) return;
  fillIncome();
  if (n === 5) return;
  fillGoal();
  if (n === 6) return;
  click("Montar minhas categorias");
  if (n === 7) return;
  click("Ficou ótimo");
}

beforeEach(() => {
  mocks.linkWhatsAppPhone.mockReset();
  mocks.listWhatsAppConnections.mockReset().mockResolvedValue({ connections: [] });
  mocks.getAssistantInfo.mockReset().mockResolvedValue({ phone_number: "+5585", display_name: "Ana", wa_me_url: "https://wa.me/5585" });
  mocks.resolveOnboardingOrganization.mockReset().mockResolvedValue({ organization: { id: "org-1" }, reused: false });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ConversationalOnboarding — jornada feliz", () => {
  it.each([["desktop", false], ["mobile", true]])("%s: percorre os passos e entrega os dados no contrato", (_name, isMobile) => {
    const { onComplete } = mount({ isMobile, welcome: true });
    // boas-vindas: só a apresentação da Ana, sem pergunta e sem barra de progresso
    expect(screen.getByText(/Oi, Marina! Sou a/)).toBeTruthy();
    expect(screen.getByText(/Vou te fazer algumas perguntas rápidas/)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button", { name: "Controlar o cartão de crédito" })).toBeNull();
    click("Vamos lá");

    // passo 1: a pergunta dos motivos
    expect(screen.getByText("1/9")).toBeTruthy();
    expect(said(/O que te trouxe até aqui/)).toBe(true);
    click("Controlar o cartão de crédito");
    click("Juntar dinheiro para uma meta");
    click("Continuar");

    // passo 2: a boas-vindas sai de cena. Celular: as respostas continuam como balões; desktop: um passo por vez, e o painel guarda o histórico.
    expect(screen.getByText("2/9")).toBeTruthy();
    expect(screen.queryByText(/Vou te fazer algumas perguntas rápidas/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Sair do vermelho" })).toBeNull();
    expect(said(/vamos criar sua primeira conta/)).toBe(true);
    if (isMobile) expect(screen.getByText("Controlar o cartão de crédito")).toBeTruthy();
    else expect(screen.getByTestId("preview-motive").textContent).toContain("Controlar o cartão de crédito");

    fillAccount();
    expect(screen.getByText("3/9")).toBeTruthy();
    if (isMobile) expect(screen.getByText(/Nubank · Corrente · saldo R\$ 2\.450,00/)).toBeTruthy();
    else expect(screen.getByTestId("preview-account").textContent).toContain("Nubank");

    fillCard();
    expect(screen.getByText("4/9")).toBeTruthy();
    if (isMobile) expect(screen.getByText(/Roxinho · Visa · final 7728/)).toBeTruthy();
    else expect(screen.getByTestId("preview-card").textContent).toContain("Roxinho");

    fillIncome();
    expect(screen.getByText("5/9")).toBeTruthy();
    expect(said(/Tem alguma meta em mente/)).toBe(true);
    fillGoal();
    // passo 6: a vida da pessoa (a Ana monta as categorias a partir disso)
    expect(screen.getByText("6/9")).toBeTruthy();
    expect(said(/quais destes fazem parte da sua vida/)).toBe(true);
    expect(screen.queryByText(/Quais categorias fazem parte do seu mês/)).toBeNull();
    click("Streaming");
    click("Pet");
    click("Montar minhas categorias");

    // passo 7: categorias sugeridas, as da vida dela marcadas "você"
    expect(screen.getByText("7/9")).toBeTruthy();
    expect(said(/Montei estas 6 categorias/)).toBe(true);
    expect(screen.getByText("6 selecionadas")).toBeTruthy();
    fireEvent.click(btn("Lazer"));
    expect(screen.getByText("5 selecionadas")).toBeTruthy();
    click("Ficou ótimo");

    expect(screen.getByText("8/9")).toBeTruthy();
    click("Conectar depois");

    expect(screen.queryByRole("progressbar")).toBeNull(); // sem barra de progresso no final
    expect(screen.getByText("Prontinho, Marina!")).toBeTruthy();
    expect(said(/vamos criar sua primeira conta/)).toBe(false); // última tela exclusiva
    const summary = within(screen.getByRole("list", { name: "Resumo" }));
    expect(summary.getByText("Nubank · Corrente")).toBeTruthy();
    expect(summary.getByText("Roxinho · final 7728")).toBeTruthy();
    expect(summary.getByText(`Reserva de emergência: R$ 18.000,00 até ${oneYearAhead().label}`)).toBeTruthy();
    expect(summary.getByText("WhatsApp").nextSibling.textContent).toBe("Configurar depois");

    click("Ver meu Fincla");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toEqual({
      firstName: "Marina",
      timezone: "America/Sao_Paulo",
      skipAll: false,
      motives: ["control_card", "save_for_goal"],
      account: { name: "Nubank", type: "checking", balance: "2.450,00" },
      card: { nickname: "Roxinho", brand: "visa", last4: "7728", closingDay: 3, dueDay: 10, limit: "" },
      income: { kind: "fixed", amount: "4.800,00", day: 5 },
      goal: { name: "Reserva de emergência", amount: "18.000,00", deadline: oneYearAhead().iso },
      categories: [
        { key: "assinaturas", name: "Assinaturas", flowId: "assinaturas" },
        { key: "c:pet", name: "Pet", flowId: null },
        { key: "alimentacao", name: "Alimentação", flowId: "alimentacao" },
        { key: "moradia", name: "Moradia", flowId: "moradia" },
        { key: "saude", name: "Saúde", flowId: "saude" },
      ],
    });
  });

  it("escolher uma opção deixa só a escolhida (depois do colapso)", async () => {
    mount();
    goToStep(3);
    click("Não uso cartão");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sim, uso cartão" })).toBeNull());
    expect(screen.getByRole("button", { name: /Não uso cartão/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Sem problemas! Se quiser cadastrar um cartão depois/)).toBeTruthy();
    click("Continuar sem cartão");
    expect(screen.getByText("4/9")).toBeTruthy();
  });

  it("cartão: limite opcional e 'Pular limite' salva sem limite", () => {
    const { onComplete } = mount();
    goToStep(3);
    click("Sim, uso cartão");
    type("Apelido do cartão", "Itaú");
    click("Continuar");
    click("Elo");
    type("Últimos 4 dígitos", "0000");
    click("Continuar");
    chip("Fecha no dia", "Outro");
    type("Fecha no dia (outro dia)", "20");
    chip("Vence no dia", "Outro");
    type("Vence no dia (outro dia)", "28");
    click("Continuar");
    expect(said(/Quer informar o limite/)).toBe(true);
    click("Pular limite");
    expect(screen.getByText("4/9")).toBeTruthy();
    // pula o resto até o fim
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].card).toEqual({ nickname: "Itaú", brand: "elo", last4: "0000", closingDay: 20, dueDay: 28, limit: "" });
  });

  it("'Não tenho o cartão agora' não cria cartão e o resumo diz Configurar depois", () => {
    const { onComplete } = mount();
    goToStep(3);
    click("Sim, uso cartão");
    click("Não tenho o cartão agora");
    expect(screen.getByText("4/9")).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].card).toBeNull();
  });
});

describe("ConversationalOnboarding — atalhos", () => {
  it("'Prefiro configurar por conta própria' vai ao passo final com tudo por configurar", () => {
    const { onComplete } = mount({ welcome: true });
    click("Prefiro configurar por conta própria");
    expect(screen.queryByRole("progressbar")).toBeNull();
    // nada configurado: sem "Prontinho", sem resumo, e a Ana explica em vez de comemorar
    expect(screen.queryByText(/Prontinho/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Resumo" })).toBeNull();
    expect(screen.getByText(/Você configura do seu jeito/)).toBeTruthy();
    expect(screen.getByTestId("ana-pop").querySelector("img").getAttribute("src")).toBe("/ana/explicando.webp");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0]).toMatchObject({ skipAll: true, account: null, card: null, goal: null, categories: [], income: { kind: "skip" } });
  });

  it("voltar depois de 'por conta própria' recomeça pelo passo 1 (motivos)", () => {
    mount({ welcome: true });
    click("Prefiro configurar por conta própria");
    click("Voltar");
    expect(screen.getByText("1/9")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
  });

  it("voltar mantém o que foi respondido (celular: a conversa continua na tela)", () => {
    mount({ isMobile: true });
    goToStep(3);
    expect(screen.getByText("3/9")).toBeTruthy();
    click("Voltar");
    expect(screen.getByText("2/9")).toBeTruthy();
    expect(screen.getByLabelText("Nome da conta").value).toBe("Nubank");
    expect(screen.getByLabelText("Saldo inicial (R$)").value).toBe("2.450,00");
    // a pergunta do passo 3 continua abaixo, só leitura
    expect(said(/Você usa cartão de crédito/)).toBe(true);
    click("Criar conta e continuar");
    expect(screen.getByText("3/9")).toBeTruthy();
  });

  it("desktop: voltar mostra só o passo anterior, preenchido, e o painel leva a qualquer etapa respondida", () => {
    mount();
    goToStep(3);
    click("Voltar");
    expect(screen.getByText("2/9")).toBeTruthy();
    expect(screen.getByLabelText("Nome da conta").value).toBe("Nubank");
    expect(said(/Você usa cartão de crédito/)).toBe(false); // um passo por vez
    click("Criar conta e continuar");
    // clicar numa etapa já respondida no painel volta a ela
    fireEvent.click(screen.getByRole("button", { name: "Editar Conta" }));
    expect(screen.getByText("2/9")).toBeTruthy();
    expect(screen.getByLabelText("Saldo inicial (R$)").value).toBe("2.450,00");
  });

  it("boas-vindas e final não têm barra de progresso; o final só tem 'Voltar'; o passo 1 volta às boas-vindas", () => {
    mount({ welcome: true });
    expect(screen.queryByRole("button", { name: "Voltar" })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    click("Vamos lá");
    click("Voltar"); // do passo 1 volta à boas-vindas
    expect(screen.getByText(/Vou te fazer algumas perguntas rápidas/)).toBeTruthy();
    click("Prefiro configurar por conta própria");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pular" })).toBeNull();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeTruthy();
  });

  it("pular cada passo marca 'Configurar depois' e não envia nada", () => {
    const { onComplete } = mount();
    fireEvent.click(btn("Pular")); // passo 1
    for (let i = 0; i < 7; i += 1) fireEvent.click(btn("Pular")); // 2 a 8
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("list", { name: "Resumo" })).toBeNull();
    expect(screen.getByText(/Você configura do seu jeito/)).toBeTruthy();
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0]).toMatchObject({ skipAll: false, motives: [], account: null, card: null, goal: null, categories: [], income: { kind: "skip" } });
  });

  it("'Convidar alguém' abre o campo de e-mail e leva o e-mail junto na conclusão (sem sair da tela)", () => {
    const { onComplete } = mount({ welcome: true });
    click("Prefiro configurar por conta própria");
    click("Convidar");
    expect(onComplete).not.toHaveBeenCalled();
    type("E-mail da pessoa", "amigo@exemplo.com");
    click("Ver meu Fincla");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0]).toHaveLength(1);
    expect(onComplete.mock.calls[0][0]).toMatchObject({ skipAll: true, inviteEmails: ["amigo@exemplo.com"] });
  });

  it("convite: e-mail inválido bloqueia a conclusão; 'Agora não' descarta o campo", () => {
    const { onComplete } = mount({ welcome: true });
    click("Prefiro configurar por conta própria");
    click("Convidar");
    type("E-mail da pessoa", "sem-arroba");
    expect(screen.getByText("Confira o e-mail.")).toBeTruthy();
    expect(btn("Ver meu Fincla").disabled).toBe(true);
    click("Agora não");
    expect(screen.queryByLabelText("E-mail da pessoa")).toBeNull();
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].inviteEmails).toBeUndefined();
  });
});

describe("ConversationalOnboarding — validações", () => {
  it("motivo: não deixa desmarcar o último e exige 1", () => {
    mount();
    expect(btn("Continuar").disabled).toBe(true);
    click("Sair do vermelho");
    expect(btn("Continuar").disabled).toBe(false);
    click("Sair do vermelho"); // R1: desmarcar o último não faz nada
    expect(btn("Sair do vermelho").getAttribute("aria-pressed")).toBe("true");
  });

  it("saldo inválido bloqueia o botão e mostra o erro (nunca vira 0)", () => {
    mount();
    goToStep(2);
    type("Nome da conta", "Itaú");
    expect(btn("Criar conta e continuar").disabled).toBe(true); // saldo vazio
    type("Saldo inicial (R$)", "abc"); // letras não entram no campo mascarado
    expect(screen.getByLabelText("Saldo inicial (R$)").value).toBe("");
    type("Saldo inicial (R$)", "-"); // o sinal sozinho não é número
    fireEvent.blur(screen.getByLabelText("Saldo inicial (R$)"));
    expect(btn("Criar conta e continuar").disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/saldo/i);
    type("Saldo inicial (R$)", "0,00");
    expect(btn("Criar conta e continuar").disabled).toBe(false);
  });

  it("cartão: exige exatamente 4 dígitos", () => {
    mount();
    goToStep(3);
    click("Sim, uso cartão");
    type("Apelido do cartão", "X");
    click("Continuar");
    click("Mastercard");
    expect(screen.getByText(/qualquer número, ex\.: 0000/)).toBeTruthy();
    type("Últimos 4 dígitos", "12ab34");
    expect(screen.getByLabelText("Últimos 4 dígitos").value).toBe("1234");
    type("Últimos 4 dígitos", "12");
    expect(btn("Continuar").disabled).toBe(true);
    type("Últimos 4 dígitos", "1234");
    expect(btn("Continuar").disabled).toBe(false);
  });

  it("renda fixa exige valor e dia válidos; categorias exigem 1", () => {
    mount();
    goToStep(4);
    click("Sim, um valor fixo");
    expect(btn("Continuar").disabled).toBe(true);
    type("Valor por mês", "1.000,00");
    expect(btn("Continuar").disabled).toBe(true); // falta o dia
    chip("Cai no dia", "Outro");
    type("Cai no dia (outro dia)", "40");
    expect(btn("Continuar").disabled).toBe(true);
    type("Cai no dia (outro dia)", "15");
    expect(btn("Continuar").disabled).toBe(false);
    click("Continuar");
    click("Nenhuma por enquanto");
    click("Continuar");
    click("Montar minhas categorias");
    for (const name of ["Moradia", "Alimentação", "Saúde", "Lazer"]) fireEvent.click(btn(name));
    expect(btn("Ficou ótimo").disabled).toBe(true);
    expect(screen.getByText("0 selecionadas")).toBeTruthy();
  });

  it("'Varia todo mês' mostra a resposta da Ana e não cria renda", () => {
    const { onComplete } = mount();
    goToStep(4);
    click("Varia todo mês");
    expect(screen.getByText("Sem problema! A gente acompanha conforme for entrando.")).toBeTruthy();
    click("Continuar");
    click("Nenhuma por enquanto");
    click("Continuar");
    click("Montar minhas categorias");
    click("Ficou ótimo");
    click("Conectar depois");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].income).toEqual({ kind: "varies" });
    expect(onComplete.mock.calls[0][0].goal).toBeNull();
  });
});

describe("ConversationalOnboarding — conclusão e WhatsApp", () => {
  it("mostra o erro ao concluir e permite tentar de novo", () => {
    const onComplete = vi.fn();
    const { rerender } = render(<ConversationalOnboarding ownerName="Marina" onComplete={onComplete} />);
    click("Prefiro configurar por conta própria");
    rerender(<ConversationalOnboarding ownerName="Marina" onComplete={onComplete} errorMessage="Servidor fora do ar." />);
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível concluir agora.");
    expect(screen.getByRole("alert").textContent).toContain("Servidor fora do ar.");
    click("Tentar de novo");
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("desabilita o botão enquanto grava", () => {
    const onComplete = vi.fn();
    render(<ConversationalOnboarding ownerName="Marina" onComplete={onComplete} isSubmitting />);
    click("Prefiro configurar por conta própria");
    expect(btn("Salvando…").disabled).toBe(true);
  });

  it("passo 6: cria a organização só ao gerar o código e libera 'Concluir' ao ativar", async () => {
    mocks.linkWhatsAppPhone.mockResolvedValue({
      status: "pending", connection_id: "c1", phone_number: "+5511987654321", verification_code: "654321",
      expires_at: new Date(Date.now() + 600000).toISOString(), wa_me_url: "https://wa.me/5585?text=654321",
    });
    const { onComplete } = mount();
    goToStep(8);
    expect(mocks.resolveOnboardingOrganization).not.toHaveBeenCalled();
    expect(btn("Concluir").disabled).toBe(true);
    // A pessoa é quem envia o código: a Ana não pode prometer mandar um.
    expect(screen.getByText(/você me envia ele pelo WhatsApp/)).toBeTruthy();
    expect(screen.queryByText(/eu te mando um/)).toBeNull();
    expect(screen.getByRole("button", { name: "Conectar depois" })).toBeTruthy();
    type("Número do WhatsApp", "11 98765-4321");
    click("Gerar código");
    expect(await screen.findByText("654321")).toBeTruthy();
    expect(screen.getByText(/para a assistente no WhatsApp/)).toBeTruthy();
    expect(mocks.resolveOnboardingOrganization).toHaveBeenCalledWith({ name: "Finanças de Marina", description: expect.any(String), org_type: "personal", timezone: "America/Sao_Paulo" });
    expect(mocks.linkWhatsAppPhone).toHaveBeenCalledWith({ organization_id: "org-1", phone_number: "+5511987654321" });

    mocks.listWhatsAppConnections.mockResolvedValue({ connections: [{ id: "c1", phone_number: "+5511987654321", is_active: true }] });
    expect(await screen.findByText("Pronto, o WhatsApp está conectado", {}, { timeout: 5000 })).toBeTruthy();
    expect(btn("Concluir").disabled).toBe(false);
    // Já conectado: a Ana confirma e "Conectar depois" some.
    expect(screen.getByText(/Recebi o seu código!/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar depois" })).toBeNull();
    click("Concluir");
    expect(within(screen.getByRole("list", { name: "Resumo" })).getByText("Conectado")).toBeTruthy();
    click("Ver meu Fincla");
    expect(onComplete).toHaveBeenCalledTimes(1);
  }, 30000);

  it("Open Finance nunca é renderizado", () => {
    mount();
    goToStep(8);
    expect(screen.getByTestId("conversational-onboarding").dataset.openFinance).toBe("off");
    expect(screen.queryByText(/Conectar banco/)).toBeNull();
    expect(screen.queryByText(/Open Finance/i)).toBeNull();
  });
});

describe("ConversationalOnboarding — layout e movimento", () => {
  it("desktop tem o painel 'Seu Fincla está ficando assim' atualizado a cada resposta; celular não", () => {
    mount();
    const panel = screen.getByTestId("live-preview");
    expect(within(panel).getByText("Finanças de Marina")).toBeTruthy();
    click("Controlar o cartão de crédito");
    expect(within(panel).getByText("Controlar o cartão de crédito")).toBeTruthy();
    click("Continuar");
    type("Nome da conta", "Itaú");
    type("Saldo inicial (R$)", "10,00");
    // respostas viram etiquetas separadas no painel
    expect(screen.getByTestId("preview-account").textContent).toContain("Itaú");
    expect(screen.getByTestId("preview-account").textContent).toContain("Corrente");
    expect(screen.getByTestId("preview-account").dataset.active).toBe("true");
    expect(screen.getByTestId("clean-center")).toBeTruthy();
  });

  it("celular: coluna única, sem painel, aurora na boas-vindas e no final, manchas nos passos 1 a 6", () => {
    mount({ isMobile: true, welcome: true });
    expect(screen.queryByTestId("live-preview")).toBeNull();
    expect(screen.queryByTestId("clean-center")).toBeNull();
    expect(screen.getByTestId("onboarding-backdrop").dataset.mode).toBe("aurora");
    click("Vamos lá");
    expect(screen.getByTestId("onboarding-backdrop").dataset.mode).toBe("mobile-blobs");
    fireEvent.click(btn("Voltar"));
    expect(screen.getByTestId("onboarding-backdrop").dataset.mode).toBe("aurora");
    click("Prefiro configurar por conta própria");
    expect(screen.getByTestId("onboarding-backdrop").dataset.mode).toBe("aurora");
  });

  it("desktop usa as manchas em tela toda", () => {
    mount();
    expect(screen.getByTestId("onboarding-backdrop").dataset.mode).toBe("desktop-blobs");
  });

  it("sem reduced-motion, as outras opções colapsam em seguida; com reduced-motion somem na hora", async () => {
    mount();
    goToStep(3);
    click("Não uso cartão");
    expect(screen.queryByRole("button", { name: "Sim, uso cartão", hidden: true })).not.toBeNull();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sim, uso cartão" })).toBeNull());
    cleanup();

    vi.stubGlobal("matchMedia", (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
    mount();
    goToStep(3);
    click("Não uso cartão");
    expect(screen.queryByRole("button", { name: "Sim, uso cartão" })).toBeNull();
  });
});

describe("ConversationalOnboarding — meta é opcional, mas a escolhida exige valor e prazo", () => {
  it("sem escolher nada o botão fica travado; 'Nenhuma por enquanto' e 'Pular esta etapa' liberam", () => {
    mount();
    goToStep(5);
    expect(said(/Tem alguma meta em mente/)).toBe(true);
    expect(btn("Continuar").disabled).toBe(true);
    click("Nenhuma por enquanto");
    expect(btn("Continuar").disabled).toBe(false);
    click("Mudar resposta");
    click("Pular esta etapa");
    expect(screen.getByText("6/9")).toBeTruthy();
  });

  it("escolhida a meta, 'Continuar' só libera com valor e prazo, e mostra quanto dá por mês", () => {
    const { onComplete } = mount();
    goToStep(5);
    click("Viagem");
    expect(btn("Continuar").disabled).toBe(true);
    expect(said(/Informe o valor e o prazo para continuar/)).toBe(true);
    type("Quanto você quer juntar?", "6.000,00");
    expect(btn("Continuar").disabled).toBe(true); // falta o prazo
    chip("Em quanto tempo?", "6 meses");
    expect(btn("Continuar").disabled).toBe(false);
    expect(screen.getByTestId("goal-monthly").textContent.replace(/\s+/g, " ")).toMatch(/Dá cerca de R\$ 1\.000 por mês, até /);
    type("Quanto você quer juntar?", "xx"); // letras não entram: o campo volta a vazio
    expect(screen.getByLabelText("Quanto você quer juntar?").value).toBe("");
    expect(btn("Continuar").disabled).toBe(true);
    expect(screen.queryByTestId("goal-monthly")).toBeNull();
    type("Quanto você quer juntar?", "0");
    expect(btn("Continuar").disabled).toBe(true);
    expect(said(/Informe um valor maior que zero/)).toBe(true);
    type("Quanto você quer juntar?", "6.000,00");
    click("Continuar");
    click("Montar minhas categorias");
    click("Ficou ótimo");
    click("Conectar depois");
    expect(within(screen.getByRole("list", { name: "Resumo" })).getByText(/^Viagem: R\$ 6\.000,00 até [a-z]{3}\/\d{4}$/)).toBeTruthy();
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].goal).toMatchObject({ name: "Viagem", amount: "6.000,00" });
    expect(onComplete.mock.calls[0][0].goal.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("'Outra data' pede mês e ano, e recusa um mês que já passou", () => {
    mount();
    goToStep(5);
    click("Quitar dívidas");
    type("Quanto você quer juntar?", "2.000,00");
    chip("Em quanto tempo?", "Outra data");
    const year = new Date().getFullYear();
    fireEvent.change(screen.getByLabelText("Mês do prazo"), { target: { value: String(new Date().getMonth() + 1) } });
    fireEvent.change(screen.getByLabelText("Ano do prazo"), { target: { value: String(year) } });
    expect(btn("Continuar").disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("Escolha um mês depois deste.");
    fireEvent.change(screen.getByLabelText("Ano do prazo"), { target: { value: String(year + 1) } });
    expect(btn("Continuar").disabled).toBe(false);
  });

  it("'Mudar resposta' limpa valor e prazo", () => {
    mount();
    goToStep(5);
    click("Viagem");
    type("Quanto você quer juntar?", "6.000,00");
    chip("Em quanto tempo?", "1 ano");
    click("Mudar resposta");
    click("Viagem");
    expect(screen.getByLabelText("Quanto você quer juntar?").value).toBe("");
    expect(btn("Continuar").disabled).toBe(true);
  });
});

describe("ConversationalOnboarding — a vida da pessoa e as categorias sugeridas", () => {
  it("'Pular esta etapa' na vida mantém as categorias de fábrica e o painel mostra o dia a dia", () => {
    const { onComplete } = mount();
    goToStep(6);
    click("Pet");
    expect(screen.getByTestId("preview-life").textContent).toContain("Pet");
    click("Pular esta etapa");
    expect(screen.getByText("7/9")).toBeTruthy();
    expect(screen.getByText("4 selecionadas")).toBeTruthy(); // só as de fábrica; Pet saiu junto com a resposta
    click("Ficou ótimo");
    click("Conectar depois");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].categories.map((c) => c.name)).toEqual(["Alimentação", "Moradia", "Saúde", "Lazer"]);
  });

  it("'+ Criar outra categoria' adiciona uma categoria nova marcada 'você' e a entrega no contrato", () => {
    const { onComplete } = mount();
    goToStep(7);
    click("+ Criar outra categoria");
    type("Nome da categoria", "Presentes");
    click("Adicionar");
    expect(screen.getByText("5 selecionadas")).toBeTruthy();
    expect(btn(/^Presentes/)).toBeTruthy();
    click("Ficou ótimo");
    click("Conectar depois");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].categories.at(-1)).toEqual({ key: "c:presentes", name: "Presentes", flowId: null });
  });
});

describe("ConversationalOnboarding — Ana no notebook e no celular", () => {
  it("o notebook é o vídeo recortado (sem fundo próprio) dentro da mesma moldura circular das outras poses", () => {
    mount();
    goToStep(4);
    const pop = screen.getByTestId("ana-pop");
    expect(pop.dataset.pose).toBe("laptop");
    const video = screen.getByTestId("ana-laptop-video");
    expect(video.querySelector("source").getAttribute("src")).toMatch(/digitando\.webm/);
  });

  it("a pose do celular usa a moldura larga (o braço não é cortado)", () => {
    mount();
    goToStep(8);
    const img = screen.getByTestId("ana-pop").querySelector("img");
    expect(img.getAttribute("src")).toBe("/ana/celular.webp");
    expect(img.style.maskImage || img.style.webkitMaskImage || img.getAttribute("style")).toMatch(/38%/);
  });
});
