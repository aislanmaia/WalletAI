/**
 * Dia do pagamento (SPEC-backend §4.4, SPEC-telas §4 "Dia do pagamento"): `TransactionResponse.paid_on`
 * ("YYYY-MM-DD" | null) e `paid_on` no corpo de criar/liquidar.
 *
 * FIXTURE PENDENTE (BE-2): os exemplos `transaction_paid_on` / `statement_import` com `paid_on` ainda não
 * estão no backend. Até a cópia byte a byte chegar, os corpos abaixo são rascunhos da forma de SPEC-backend §4.4.
 * Quando chegar: troque `DRAFT_TX` pelo import da fixture e acrescente a prévia de importação/desfazer dela.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { createTransaction, getTransaction, settleTransaction } from "../transactions";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

const DRAFT_TX = { id: 9, type: "expense", description: "Luz", value: 80, date: "2026-12-12T12:00:00", status: "paid", paid_on: "2026-12-12", payment_method: "pix", tags: {}, recurring: false };

beforeEach(() => { apiClient.get.mockReset(); apiClient.post.mockReset(); apiClient.patch.mockReset(); });

describe("paid_on on the wire", () => {
  it("getTransaction keeps paid_on as the server sent it (a civil day)", async () => {
    apiClient.get.mockResolvedValueOnce({ data: structuredClone(DRAFT_TX) });
    expect((await getTransaction(9, "org-1")).paid_on).toBe("2026-12-12");
  });
  it("settleTransaction sends { paid_on } with the chosen day", async () => {
    apiClient.patch.mockResolvedValueOnce({ data: structuredClone(DRAFT_TX) });
    await settleTransaction(9, "org-1", "2026-12-12");
    expect(apiClient.patch).toHaveBeenCalledWith("/transactions/9/settle", { paid_on: "2026-12-12" }, { params: { organization_id: "org-1" } });
  });
  it("settleTransaction without a day sends an empty body (the server uses the organization's today)", async () => {
    apiClient.patch.mockResolvedValueOnce({ data: structuredClone(DRAFT_TX) });
    await settleTransaction(9, "org-1");
    expect(apiClient.patch.mock.calls[0][1]).toEqual({});
  });
  it("createTransaction posts paid_on as given, and no legacy instant", async () => {
    apiClient.post.mockResolvedValueOnce({ data: structuredClone(DRAFT_TX), headers: {} });
    await createTransaction({ organization_id: "org-1", type: "expense", description: "Luz", tag_ids: [1], value: 80, payment_method: "pix", date: "2026-12-12T12:00:00", paid_on: "2026-12-12" });
    const body = apiClient.post.mock.calls[0][1];
    expect(body.paid_on).toBe("2026-12-12");
    expect(Object.keys(body)).not.toContain("paid" + "_at");
  });
});
