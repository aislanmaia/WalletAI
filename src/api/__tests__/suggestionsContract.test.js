/**
 * Contrato E19 (SPEC-servidor.md §4.4) preso à fixture `suggestions_list.json`. A fixture foi escrita à mão a partir do
 * contrato (C9 ainda em construção); antes do merge o orquestrador troca o arquivo pela fixture real do servidor
 * (`tests/contract_fixtures/investments/suggestions_list.json`) e roda este teste de novo: tudo aqui lê o arquivo, nada
 * é repetido em literal, e a troca é só substituir o arquivo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import * as api from "../portfolioSuggestions";
import list from "../__fixtures__/investments/suggestions_list.json";
import { cardView, consultantRowText, orderForConsultant } from "../../ui/features/portfolio/suggestions/suggestionModel.js";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn(), request: vi.fn() } }));

const ORG = "org-1";
const P = { params: { organization_id: ORG } };
const KEY = { idempotencyKey: "11111111-1111-4111-8111-111111111111" };
const H = { ...P, headers: { "Idempotency-Key": KEY.idempotencyKey } };
const reply = (data) => ({ data, headers: {} });
const byStatus = (status) => list.find((c) => c.status === status);

beforeEach(() => {
  for (const m of ["get", "post", "patch", "put", "delete", "request"]) {
    apiClient[m].mockReset();
    apiClient[m].mockResolvedValue(reply({ ok: true }));
  }
});

describe("cliente E19", () => {
  it("E19a lista todas por padrão e filtra por status", async () => {
    apiClient.get.mockResolvedValue(reply(list));
    expect(await api.listSuggestions(ORG)).toEqual(list);
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/suggestions", { params: { organization_id: ORG, status: "all" } });
    await api.listSuggestions(ORG, { status: "open" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/suggestions", { params: { organization_id: ORG, status: "open" } });
  });
  it("E19a aceita `signal`", async () => {
    const signal = new AbortController().signal;
    await api.listSuggestions(ORG, {}, { signal });
    expect(apiClient.get.mock.calls.at(-1)[1].signal).toBe(signal);
  });
  it("E19b cria com Idempotency-Key e devolve o corpo do servidor", async () => {
    const body = { asset_class: "fixed_income", name: "Tesouro Selic 2029", account_id: "a-xp", amount: "5000.00" };
    const created = { suggestion: byStatus("open"), undo: { method: "DELETE", path: "/v1/investments/suggestions/sg-open", body: null } };
    apiClient.post.mockResolvedValue(reply(created));
    expect(await api.createSuggestion(ORG, body, KEY)).toEqual(created);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions", body, H);
  });
  it("E19g prévia: mesmo corpo, rota própria, sem chave", async () => {
    const body = { asset_class: "fixed_income", name: "X", institution_name: "Inter", amount: "10.00" };
    await api.previewSuggestion(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions/preview", body, P);
  });
  it("E19c retira (DELETE) e E19h restaura (POST)", async () => {
    await api.withdrawSuggestion(ORG, "sg-open");
    expect(apiClient.delete).toHaveBeenLastCalledWith("/investments/suggestions/sg-open", P);
    await api.restoreSuggestion(ORG, "sg-open");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions/sg-open/restore", undefined, P);
  });
  it("E19d fulfill leva o corpo mínimo e a chave; E19e dismiss e E19f reopen são POST sem corpo", async () => {
    const body = { value: "4800.00", as_of: "2026-12-15" };
    await api.fulfillSuggestion(ORG, "sg-open", body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions/sg-open/fulfill", body, H);
    await api.dismissSuggestion(ORG, "sg-open");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions/sg-open/dismiss", undefined, P);
    await api.reopenSuggestion(ORG, "sg-open");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/suggestions/sg-open/reopen", undefined, P);
  });
  it("o id da sugestão é escapado no caminho", async () => {
    await api.withdrawSuggestion(ORG, "a/b");
    expect(apiClient.delete).toHaveBeenLastCalledWith("/investments/suggestions/a%2Fb", P);
  });
});

describe("a fixture lida pelas funções da tela (R-S8, R-S10)", () => {
  const institutions = [{ account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL" }];
  it("a linha legal é a que o servidor mandou, letra por letra", () => {
    for (const card of list) expect(cardView(card, { institutions }).legalLine).toBe("Ricardo acompanha suas finanças. O Fincla não recomenda investimentos.");
  });
  it("R-S10: feita mostra o informado (4.800,00 em 15/12) e dispensada a data da mudança", () => {
    const today = "2026-12-18";
    expect(consultantRowText(byStatus("done"), { clientName: "Camila", today }).detail).toBe("a Camila informou R$ 4.800,00 em 15/12");
    expect(consultantRowText(byStatus("dismissed"), { clientName: "Camila", today }).detail).toBe("enviada em 01/12 · dispensada em 08/12");
    expect(consultantRowText(byStatus("open"), { clientName: "Camila", today }).detail).toBe("enviada em 15/12 · Camila ainda não respondeu");
  });
  it("Q-B13-6: abertas primeiro, depois a mais nova", () => {
    expect(orderForConsultant([...list].reverse()).map((c) => c.suggestion_id)).toEqual(["sg-open", "sg-done", "sg-dismissed"]);
  });
});
