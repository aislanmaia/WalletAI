// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountFormModal } from "../AccountFormModal.jsx";
import {
  clearCurrencyRegistry,
  setCurrencyRegistry,
} from "../../../money/currencyRegistry.js";
import { backspaceMoney, typeMoney } from "../../../money/__tests__/moneyTyping.js";

// O registro vem do backend (`GET /v1/currencies`, #136); aqui ele é semeado com
// o que produção tem, para o teste medir a TELA e não a requisição.
const REGISTRO = [
  { code: "BRL", name: "Real brasileiro", symbol: "R$", decimal_places: 2, is_active: true },
  { code: "EUR", name: "Euro", symbol: "€", decimal_places: 2, is_active: true },
  { code: "USD", name: "Dólar americano", symbol: "US$", decimal_places: 2, is_active: true },
  { code: "JPY", name: "Iene japonês", symbol: "¥", decimal_places: 0, is_active: true },
];

beforeEach(() => setCurrencyRegistry(REGISTRO));
afterEach(() => {
  cleanup();
  clearCurrencyRegistry();
});

/**
 * Sem seletor de moeda, a conta em dólar era inalcançável pela tela: o backend
 * aceitava desde o registro de moedas, e nenhum usuário conseguia pedir.
 */
const renderModal = (props = {}) => {
  const onSubmit = vi.fn();
  render(<AccountFormModal onClose={() => {}} onSubmit={onSubmit} {...props} />);
  return onSubmit;
};

describe("AccountFormModal: moeda", () => {
  it("cria em real por padrão — quem não escolhe nada não muda de comportamento", () => {
    const onSubmit = renderModal();
    fireEvent.change(screen.getByPlaceholderText(/Conta corrente/i), { target: { value: "Minha conta" } });
    fireEvent.click(screen.getByText(/Salvar conta/i));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "BRL" }));
  });

  it("envia a moeda escolhida", () => {
    const onSubmit = renderModal();
    fireEvent.change(screen.getByPlaceholderText(/Conta corrente/i), { target: { value: "Conta lá fora" } });
    fireEvent.click(screen.getByText(/Dólar/i));
    fireEvent.click(screen.getByText(/Salvar conta/i));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD" }));
  });

  it("o placeholder do saldo inicial segue a moeda escolhida", () => {
    // "R$ 0,00" numa conta em euro pede o número na unidade errada.
    renderModal();
    expect(screen.getByPlaceholderText("R$ 0,00")).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Euro/i));
    expect(screen.getByPlaceholderText("€ 0,00")).toBeInTheDocument();

    // O caso do smoke em prod (#289): US$ escolhido, placeholder em US$.
    fireEvent.click(screen.getByText(/Dólar/i));
    expect(screen.getByPlaceholderText("US$ 0,00")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("R$ 0,00")).toBeNull();
  });

  it("na edição sem `currency_locked`, parte da moeda da conta e explica a regra", () => {
    // Sem o campo, a tela não sabe se esta conta tem movimento (`null` é "ninguém
    // perguntou"): ela mostra a moeda atual e explica a regra em termos gerais,
    // deixando o backend recusar se for o caso. A conta que SABE estar travada
    // recebe outra copy, presa em `AccountFormModal.lock.rtl.test.jsx`.
    renderModal({ account: { name: "Conta EUR", type: "checking", currency: "EUR" } });

    // O campo NÃO é escondido: o usuário não saberia que dá para corrigir.
    expect(screen.getByText(/Euro/i)).toBeInTheDocument();
    expect(screen.getByText(/enquanto a conta não tiver nenhum lançamento/i)).toBeInTheDocument();
  });

  it("a edição envia a moeda junto, para o backend decidir", () => {
    const onSubmit = renderModal({ account: { name: "Conta", type: "checking", currency: "BRL" } });
    fireEvent.click(screen.getByText(/Salvar conta/i));

    // Reenviar a moeda atual não é mudança e o backend não barra.
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "BRL" }));
  });
});

/**
 * #290 + F53 — trocar a moeda depois de digitar o saldo inicial não pode mudar o NÚMERO: o campo é
 * mascarado pela moeda (centavos primeiro), então a troca reescreve o mesmo número na convenção
 * da moeda nova ("1.500,00" ↔ "1,500.00"). Quando a moeda nova guarda menos casas (¥ não tem
 * centavos), não há como levar o número sem arredondá-lo: o texto fica e a tela pede para conferir.
 */
describe("AccountFormModal: trocar a moeda com o saldo já digitado (#290)", () => {
  const fillName = () =>
    fireEvent.change(screen.getByPlaceholderText(/Conta corrente/i), { target: { value: "Conta" } });
  const field = () => screen.getByRole("textbox", { name: "Saldo inicial" });

  it("R$ → US$: 150 ('1,50') vira '1.50' no campo e 1,5 no envio", () => {
    const onSubmit = renderModal();
    fillName();
    typeMoney(field(), "150");
    expect(field()).toHaveValue("1,50");
    fireEvent.click(screen.getByText(/Dólar/i));

    expect(field()).toHaveValue("1.50");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD", initial_balance: 1.5 }));
  });

  it("US$ → R$: '1,500.00' vira '1.500,00' no campo e 1500 no envio", () => {
    const onSubmit = renderModal();
    fillName();
    fireEvent.click(screen.getByText(/Dólar/i));
    typeMoney(field(), "150000");
    expect(field()).toHaveValue("1,500.00");
    fireEvent.click(screen.getByText(/Real/i));

    expect(field()).toHaveValue("1.500,00");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "BRL", initial_balance: 1500 }));
  });

  it("US$ → R$: '52.40' continua 52,40", () => {
    const onSubmit = renderModal();
    fillName();
    fireEvent.click(screen.getByText(/Dólar/i));
    typeMoney(field(), "5240");
    expect(field()).toHaveValue("52.40");
    fireEvent.click(screen.getByText(/Real/i));

    expect(field()).toHaveValue("52,40");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ initial_balance: 52.4 }));
  });

  it("saldo negativo: o '-' continua valendo e atravessa a troca de moeda", () => {
    const onSubmit = renderModal();
    fillName();
    typeMoney(field(), "-150000");
    expect(field()).toHaveValue("-1.500,00");
    fireEvent.click(screen.getByText(/Dólar/i));

    expect(field()).toHaveValue("-1,500.00");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD", initial_balance: -1500 }));
  });

  it("moeda nova sem centavos: não arredonda — mantém o texto e avisa para conferir", () => {
    const onSubmit = renderModal();
    fillName();
    typeMoney(field(), "123456");
    fireEvent.click(screen.getByText(/Iene/i));

    expect(field()).toHaveValue("1.234,56");
    expect(screen.getByRole("status")).toHaveTextContent(/Confira o saldo inicial/);
    const save = screen.getByText(/Salvar conta/i).closest("button");
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("valor inteiro passa para a moeda sem centavos: '1.500,00' vira '1,500'", () => {
    const onSubmit = renderModal();
    fillName();
    typeMoney(field(), "150000");
    fireEvent.click(screen.getByText(/Iene/i));

    expect(field()).toHaveValue("1,500");
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "JPY", initial_balance: 1500 }));
  });

  it("editar o campo tira o aviso e destrava", () => {
    const onSubmit = renderModal();
    fillName();
    typeMoney(field(), "123456");
    fireEvent.click(screen.getByText(/Iene/i));
    expect(screen.getByRole("status")).toBeInTheDocument();

    backspaceMoney(field(), 2); // 1.234,56 → 12,34 → o campo (agora ¥) segue o texto digitado
    typeMoney(field(), "0");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/Salvar conta/i).closest("button")).not.toBeDisabled();
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "JPY" }));
  });

  it("campo vazio: trocar a moeda não escreve nada", () => {
    renderModal();
    fireEvent.click(screen.getByText(/Dólar/i));
    expect(field()).toHaveValue("");
  });
});
