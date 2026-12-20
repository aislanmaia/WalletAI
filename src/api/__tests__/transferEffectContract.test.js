/**
 * `investment_effect` de `POST /v1/transfers` (B9, R-TR2/R-TR4): a transferência para uma conta da carteira, lida do jeito
 * que o servidor entrega. A fixture `transfer_to_investment_effect.json` repete a resposta do teste de integração do servidor
 * (`tests/integration/interface/transfer_investment_effect`, API main 8c5d4029: Camila, R$ 500,00 da Conta principal para a XP,
 * em 15/12/2026). O servidor ainda não publica esta fixture em `tests/contract_fixtures/investments/`: ela foi escrita à mão
 * com os valores EXATOS daquele teste (a fonte dos números é o teste do servidor, não o código da tela).
 * As chaves do efeito também são conferidas contra o tipo em `transferEffectContractKeys.ts` (tsc).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { createTransfer } from "../transfers";
import fixture from "../__fixtures__/investments/transfer_to_investment_effect.json";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const ORG = "org-1";
const BODY = { from_account_id: "a-main", to_account_id: "a-xp", amount: 500, date: "2026-12-15T12:00:00", note: null };

beforeEach(() => {
  apiClient.post.mockReset();
});

describe("POST /v1/transfers — investment_effect", () => {
  it("devolve o efeito do servidor sem tocar nos valores (antes → depois vêm da resposta, R-TR2)", async () => {
    apiClient.post.mockResolvedValue({ data: fixture });
    const done = await createTransfer(ORG, BODY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/transfers", BODY, { params: { organization_id: ORG } });
    expect(done.investment_effect).toEqual(fixture.investment_effect);
    expect(done.investment_effect.value_before).toEqual({ amount: "68000.00", currency: "BRL" });
    expect(done.investment_effect.value_after).toEqual({ amount: "68500.00", currency: "BRL" });
    expect(done.investment_effect.idle_cash_after).toEqual({ amount: "5500.00", currency: "BRL" });
    expect(done.investment_effect.source_account.balance_after).toEqual({ amount: "30178.67", currency: "BRL" });
    expect(done.investment_effect.value_status).toBe("estimated");
  });

  it("a transferência continua legível como hoje: valor que saiu e que entrou, moedas de cada ponta", async () => {
    apiClient.post.mockResolvedValue({ data: fixture });
    const done = await createTransfer(ORG, BODY);
    expect(done).toMatchObject({ amount: 500, to_amount: 500, from_currency: "BRL", to_currency: "BRL", from_account_id: "<id:3>", to_account_id: "<id:4>" });
  });

  it("entre contas comuns o efeito é null; resposta sem o campo também vira null (nunca um efeito inventado)", async () => {
    apiClient.post.mockResolvedValue({ data: { ...fixture, investment_effect: null } });
    expect((await createTransfer(ORG, BODY)).investment_effect).toBeNull();
    const { investment_effect: _omit, ...withoutField } = fixture;
    apiClient.post.mockResolvedValue({ data: withoutField });
    expect((await createTransfer(ORG, BODY)).investment_effect).toBeNull();
  });

  it("instituição ainda não declarada: parado antes/depois chegam null e continuam null", async () => {
    const undeclared = { ...fixture, investment_effect: { ...fixture.investment_effect, idle_cash_before: null, idle_cash_after: null } };
    apiClient.post.mockResolvedValue({ data: undeclared });
    const effect = (await createTransfer(ORG, BODY)).investment_effect;
    expect(effect.idle_cash_before).toBeNull();
    expect(effect.idle_cash_after).toBeNull();
  });

  it("as chaves da fixture são as do contrato (§4.8: account_id, name, value_*, idle_cash_*, source_account)", () => {
    expect(Object.keys(fixture.investment_effect).sort()).toEqual(
      ["account_id", "idle_cash_after", "idle_cash_before", "name", "source_account", "value_after", "value_before", "value_status"],
    );
    expect(Object.keys(fixture.investment_effect.source_account).sort()).toEqual(["account_id", "balance_after", "balance_before"]);
  });
});
