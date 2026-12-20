// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import effectFixture from "../../../../api/__fixtures__/investments/transfer_to_investment_effect.json";
import { TransferModal } from "../TransferModal.jsx";
import { transferDoneCopy } from "../TransferDoneStep.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(cleanup);

const ACCOUNTS = [
  { account_id: "<id:3>", id: "<id:3>", name: "Conta principal", type: "checking", currency: "BRL", balance: 30678.67 },
  { account_id: "<id:8>", id: "<id:8>", name: "Reserva", type: "savings", currency: "BRL", balance: 8450 },
  { account_id: "<id:4>", id: "<id:4>", name: "XP Investimentos", type: "investment", currency: "BRL", balance: 68000 },
];

/** A transferência como o POST devolve: o contrato real com `Money` já normalizado nos números da tela. */
const created = (overrides = {}) => ({ ...effectFixture, amount: 500, to_amount: 500, from_currency: "BRL", to_currency: "BRL", ...overrides });

function open({ onSubmit, ...props } = {}) {
  const submit = onSubmit ?? vi.fn().mockResolvedValue(created());
  const onClose = vi.fn();
  const onDeclare = vi.fn();
  render(
    <TransferModal accounts={ACCOUNTS} onClose={onClose} onSubmit={submit} onQuote={vi.fn().mockResolvedValue(null)} onDeclare={onDeclare} shortNameOf={(id) => (id === "<id:4>" ? "XP" : null)} initialFromId="<id:3>" initialToId="<id:4>" {...props} />,
  );
  return { submit, onClose, onDeclare };
}

async function send() {
  fireEvent.change(screen.getByPlaceholderText("R$ 0,00"), { target: { value: "500" } });
  await userEvent.click(screen.getByRole("button", { name: "Transferir" }));
}

describe("B9 · Transferência feita", () => {
  it("para uma conta da carteira, o modal vira 'Transferência feita' com antes → depois do servidor", async () => {
    open();
    await send();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Transferência/)).toBeInTheDocument();
    expect(dialog.textContent).toContain("feita");
    // R-TR2: os números vêm da resposta; nada é somado na tela.
    expect(dialog.textContent).toContain("30.678,67 → R$ 30.178,67");
    expect(dialog.textContent).toContain("68.000,00 → R$ 68.500,00");
    expect(dialog.textContent).toContain("Quer dizer onde aplicou?");
    expect(dialog.textContent).toContain("ficam sem detalhe em XP (R$ 5.000,00 → R$ 5.500,00), dentro do total.");
  });

  it("mutação: se o servidor diz 70.000, a tela diz 70.000 (não 68.000 + 500)", async () => {
    const effect = { ...effectFixture.investment_effect, value_after: { amount: "70000.00", currency: "BRL" } };
    open({ onSubmit: vi.fn().mockResolvedValue(created({ investment_effect: effect })) });
    await send();
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("68.000,00 → R$ 70.000,00");
    expect(dialog.textContent).not.toContain("68.500,00");
  });

  it("sem investment_effect (servidor antigo): só a frase e o convite, sem linhas de antes → depois", async () => {
    open({ onSubmit: vi.fn().mockResolvedValue(created({ investment_effect: null })) });
    await send();
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("[data-spec='TR6']")).toBeNull();
    expect(dialog.textContent).toContain("Quer dizer onde aplicou?");
    // Sem o intervalo do dinheiro parado, sem parênteses vazios.
    expect(dialog.textContent).toContain("ficam sem detalhe em XP, dentro do total.");
  });

  it("'Depois' fecha; 'Dizer onde apliquei' fecha e entrega a instituição e o valor", async () => {
    const first = open();
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Depois" }));
    expect(first.onClose).toHaveBeenCalledTimes(1);
    expect(first.onDeclare).not.toHaveBeenCalled();
    cleanup();

    const second = open();
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Dizer onde apliquei" }));
    expect(second.onClose).toHaveBeenCalledTimes(1);
    expect(second.onDeclare).toHaveBeenCalledWith({ accountId: "<id:4>", amount: { amount: "500.00", currency: "BRL" } });
  });

  it("transferência comum (Para = conta de dinheiro) segue como hoje: não vira 'feita'", async () => {
    const { submit } = open({ initialToId: "<id:8>", onSubmit: vi.fn().mockResolvedValue({ ...created(), investment_effect: null }) });
    await send();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Quer dizer onde aplicou?")).toBeNull();
    expect(screen.getByRole("button", { name: "Transferir" })).toBeInTheDocument();
  });

  it("se a gravação falha, o formulário continua (nada de 'feita' sem ter feito)", async () => {
    open({ onSubmit: vi.fn().mockResolvedValue(null) });
    await send();
    expect(screen.queryByText("Quer dizer onde aplicou?")).toBeNull();
    expect(screen.getByRole("button", { name: "Transferir" })).toBeInTheDocument();
  });
});

describe("B9 · frases (função pura)", () => {
  it("entre moedas a frase diz os dois valores, e o convite usa o que entrou", () => {
    const copy = transferDoneCopy({
      created: { amount: 100, to_amount: 540, from_currency: "USD", to_currency: "BRL", day: "2026-12-15", investment_effect: null },
      fromName: "Conta Dólar",
      toName: "XP Investimentos",
      shortName: "XP",
      today: "2026-12-15",
    });
    expect(copy.amountOut).toContain("100,00");
    expect(copy.tail).toContain("540,00");
    expect(copy.inviteAmount).toContain("540,00");
  });
});
