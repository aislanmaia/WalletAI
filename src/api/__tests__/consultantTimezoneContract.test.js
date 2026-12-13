/**
 * Hoje e fuso de cada cliente do consultor (SPEC-backend §4.1, SPEC-telas §4/F-H4).
 *
 * FIXTURE PENDENTE (BE-4): `consultant_family.example.json` ainda não traz `today`/`timezone` por cliente nem
 * `timezones_differ`. Até a cópia byte a byte chegar, o corpo abaixo é o rascunho da forma de SPEC-backend §4.1.
 * Quando chegar: troque `DRAFT` pelos clientes da fixture. `timezones_differ` é tipado e NÃO é desenhado (F-H4).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { getConsultantClients, getConsultantSummary } from "../consultant";

vi.mock("../client", () => ({ default: { get: vi.fn() } }));
beforeEach(() => apiClient.get.mockReset());

const DRAFT = {
  total: 2, health_pending: 0, timezones_differ: true,
  clients: [
    { organization_id: "a", organization_name: "Casa em Lisboa", role: "consultant", membership_created_at: "2026-01-01T00:00:00", client_name: "Rui", health: 50, balance: { amount: "10.00", currency: "EUR" }, today: "2026-12-13", timezone: "Europe/Lisbon" },
    { organization_id: "b", organization_name: "Casa SP", role: "consultant", membership_created_at: "2026-01-01T00:00:00", client_name: "Ana", health: 60, balance: { amount: "20.00", currency: "BRL" }, today: "2026-12-12", timezone: "America/Sao_Paulo" },
  ],
};

describe("consultant clients carry their own day", () => {
  it("keeps today and timezone of each client exactly as the server sent them (no recomputation, no device clock)", async () => {
    apiClient.get.mockResolvedValueOnce({ data: structuredClone(DRAFT) });
    const r = await getConsultantClients();
    expect(r.clients.map((c) => [c.today, c.timezone])).toEqual([["2026-12-13", "Europe/Lisbon"], ["2026-12-12", "America/Sao_Paulo"]]);
  });
  it("keeps timezones_differ typed on the aggregate answers", async () => {
    apiClient.get.mockResolvedValueOnce({ data: structuredClone(DRAFT) });
    expect((await getConsultantClients()).timezones_differ).toBe(true);
    apiClient.get.mockResolvedValueOnce({ data: { timezones_differ: false, total_clients: 0 } });
    expect((await getConsultantSummary()).timezones_differ).toBe(false);
  });
  it("an old contract leaves the day absent (never invented)", async () => {
    const { today, timezone, ...old } = DRAFT.clients[0];
    apiClient.get.mockResolvedValueOnce({ data: { total: 1, health_pending: 0, clients: [old] } });
    expect((await getConsultantClients()).clients[0].today).toBeUndefined();
  });
});
