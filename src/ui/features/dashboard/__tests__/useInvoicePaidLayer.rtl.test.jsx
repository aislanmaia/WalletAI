/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/creditCards", () => ({ markInvoicePaid: vi.fn(), unmarkInvoicePaid: vi.fn() }));
import { markInvoicePaid, unmarkInvoicePaid } from "../../../../api/creditCards";
import { useInvoicePaidLayer } from "../useInvoicePaidLayer.js";

const entry = (over = {}) => ({ cardId: 7, year: 2026, month: 12, status: "open", shortName: "Principal", ...over });
const mount = (props) => renderHook((p) => useInvoicePaidLayer(p), { initialProps: { organizationId: "a", today: "2026-12-15", dataKey: {}, ...props } });

beforeEach(() => {
  markInvoicePaid.mockReset().mockResolvedValue({ paid_date: "2026-12-15" });
  unmarkInvoicePaid.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup());

describe("useInvoicePaidLayer — aviso e desfazer (rodada 2)", () => {
  it("o aviso não volta quando a organização muda e volta (consultor A → B → A)", async () => {
    const view = mount();
    await act(async () => { await view.result.current.markPaid(entry(), { announce: true }); });
    expect(view.result.current.notice).not.toBeNull();
    view.rerender({ organizationId: "b", today: "2026-12-15", dataKey: {} });
    expect(view.result.current.notice).toBeNull();
    view.rerender({ organizationId: "a", today: "2026-12-15", dataKey: {} });
    expect(view.result.current.notice).toBeNull();
  });

  it("o aviso some na virada de dia", async () => {
    const view = mount();
    await act(async () => { await view.result.current.markPaid(entry(), { announce: true }); });
    view.rerender({ organizationId: "a", today: "2026-12-16", dataKey: {} });
    view.rerender({ organizationId: "a", today: "2026-12-15", dataKey: {} });
    expect(view.result.current.notice).toBeNull();
  });

  it("desfazer é idempotente por fatura: o segundo pedido não chama a API e fecha o aviso", async () => {
    const view = mount();
    await act(async () => { await view.result.current.markPaid(entry(), { announce: true }); });
    await act(async () => { await Promise.all([view.result.current.undoPaid(entry()), view.result.current.undoPaid(entry())]); });
    await act(async () => { await view.result.current.undoPaid(entry()); });
    expect(unmarkInvoicePaid).toHaveBeenCalledTimes(1);
    expect(view.result.current.notice).toBeNull();
  });

  it("desfazer devolve o status que a fatura tinha (aberta), mesmo chamado com a entrada do aviso", async () => {
    const view = mount();
    await act(async () => { await view.result.current.markPaid(entry({ status: "open" }), { announce: true }); });
    await act(async () => { await view.result.current.undoPaid(entry({ status: "open" })); });
    expect(Object.values(view.result.current.layer)[0].entry.status).toBe("open");
  });

  it("falha no unmark: o aviso continua e a camada segue paga", async () => {
    unmarkInvoicePaid.mockRejectedValueOnce(new Error("x"));
    const view = mount();
    await act(async () => { await view.result.current.markPaid(entry(), { announce: true }); });
    await act(async () => { await view.result.current.undoPaid(entry()); });
    expect(view.result.current.notice).not.toBeNull();
    expect(Object.values(view.result.current.layer)[0].entry.status).toBe("paid");
    await act(async () => { await view.result.current.undoPaid(entry()); });
    expect(unmarkInvoicePaid).toHaveBeenCalledTimes(2);
    expect(view.result.current.notice).toBeNull();
  });
});
