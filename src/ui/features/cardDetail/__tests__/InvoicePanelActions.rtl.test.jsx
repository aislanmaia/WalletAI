// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const text = (el) => el.textContent.replace(/ /g, " ");
const SITUATIONS = {
  aberta: { status: "open", closing_date: "2026-11-30", due_date: "2026-12-07" },
  fechada: { status: "open", closing_date: "2026-11-25", due_date: "2026-12-02" },
  vencida: { status: "open", closing_date: "2026-11-10", due_date: "2026-11-17", is_overdue: true, days_overdue: 10 },
  paga: { status: "paid", closing_date: "2026-10-30", due_date: "2026-11-07", paid_date: "2026-11-07" },
};
const RECS = {
  nunca: null,
  ok: { import_id: "imp-1", concluded_at: "2026-11-26T12:00:00", final_difference: money(0) },
  diferenca: { import_id: "imp-2", concluded_at: "2026-11-26T12:00:00", final_difference: money(42.5) },
};
const ROLES = { dono: true, consultor: true, membro: false };

function mount({ situation, rec, role, extraRoutes = [] }) {
  http = installHttp(routesFor({ invoice: invoiceWire({ ...SITUATIONS[situation], last_reconciliation: RECS[rec] }), extra: extraRoutes }));
  const onReconcileInvoice = ROLES[role] ? vi.fn() : null;
  const navigate = vi.fn();
  render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={navigate} organizationId={ORG} onReconcileInvoice={onReconcileInvoice} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
  return { onReconcileInvoice, navigate };
}

// Esperado por célula (N20 · N65 · N66 · FA.05–FA.08): [aviso, botão Conciliar, link Conciliar ›, selo, Ver diferença, Marcar como paga, dica "fecha em"]
const CELL = {
  aberta: {
    nunca: { dono: [0, 0, 1, null, 0, 0, 1 - 1], membro: [0, 0, 0, null, 0, 0, 1] },
    ok: { dono: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 0, 1], membro: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 0, 1] },
    diferenca: { dono: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 1, 0, 1], membro: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 0, 0, 1] },
  },
  fechada: {
    nunca: { dono: [1, 1, 0, null, 0, 1, 0], membro: [0, 0, 0, null, 0, 1, 0] },
    ok: { dono: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 1, 0], membro: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 1, 0] },
    diferenca: { dono: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 1, 1, 0], membro: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 0, 1, 0] },
  },
  vencida: {
    nunca: { dono: [1, 1, 0, null, 0, 1, 0], membro: [0, 0, 0, null, 0, 1, 0] },
    ok: { dono: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 1, 0], membro: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 1, 0] },
    diferenca: { dono: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 1, 1, 0], membro: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 0, 1, 0] },
  },
  paga: {
    nunca: { dono: [0, 0, 0, null, 0, 0, 0], membro: [0, 0, 0, null, 0, 0, 0] },
    ok: { dono: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 0, 0], membro: [0, 0, 0, "✓ Conciliada com a fatura do banco em 26/11", 0, 0, 0] },
    diferenca: { dono: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 1, 0, 0], membro: [0, 0, 0, "⚠ Diferença de R$ 42,50 com a fatura do banco · conciliada em 26/11", 0, 0, 0] },
  },
};
CELL.aberta.nunca.dono[6] = 0; // dono com aberta/nunca vê o link, não a dica

describe("Ações da fatura na tela: 4 situações × 3 estados da conferência × 3 papéis (N20 · N65 · N66)", () => {
  for (const situation of Object.keys(CELL)) {
    for (const rec of Object.keys(CELL[situation])) {
      for (const role of Object.keys(ROLES)) {
        const expectation = CELL[situation][rec][role === "membro" ? "membro" : "dono"];
        it(`${situation} · ${rec} · ${role}`, async () => {
          const { onReconcileInvoice } = mount({ situation, rec, role });
          const p = await screen.findByTestId("invoice-panel");
          await waitFor(() => expect(p.dataset.status).toBeTruthy());
          const [notice, button, link, seal, seeDiff, markPaid, hint] = expectation;
          expect(Boolean(within(p).queryByTestId("reconcile-notice"))).toBe(Boolean(notice));
          if (notice) expect(text(within(p).getByTestId("reconcile-notice"))).toBe("A fatura fechou. Concilie com a fatura do banco antes de pagar.");
          expect(Boolean(within(p).queryByRole("button", { name: "Conciliar com a fatura do banco" }))).toBe(Boolean(button));
          expect(Boolean(within(p).queryByRole("button", { name: "Conciliar com a fatura do banco ›" }))).toBe(Boolean(link));
          if (seal) expect(text(p)).toContain(seal); else expect(text(p)).not.toMatch(/Conciliada com a fatura do banco em|Diferença de/);
          expect(Boolean(within(p).queryByRole("button", { name: "Ver diferença" }))).toBe(Boolean(seeDiff));
          expect(Boolean(within(p).queryByRole("button", { name: "Marcar como paga" }))).toBe(Boolean(markPaid));
          expect(Boolean(within(p).queryByText("fecha em 3 dias"))).toBe(Boolean(hint));
          if (!ROLES[role]) expect(onReconcileInvoice).toBeNull();
        });
      }
    }
  }

  it("a conferência mais recente manda: o selo vem só de last_reconciliation (OK antigo + diferença nova → alerta; diferença antiga + OK novo → ✓)", async () => {
    // O BE devolve só a mais recente (BE-15); a tela não escolhe entre duas: trocar a resposta troca o selo.
    http = installHttp(routesFor({ invoice: invoiceWire({ ...SITUATIONS.fechada, last_reconciliation: RECS.diferenca }) }));
    const { rerender } = render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    expect(text(await screen.findByTestId("invoice-panel"))).toContain("⚠ Diferença de R$ 42,50");
    cleanup(); http.uninstall(); clearRequestMemory();
    http = installHttp(routesFor({ invoice: invoiceWire({ ...SITUATIONS.fechada, last_reconciliation: RECS.ok }) }));
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    const p = await screen.findByTestId("invoice-panel");
    expect(text(p)).toContain("✓ Conciliada com a fatura do banco em 26/11");
    expect(text(p)).not.toContain("Diferença de");
    void rerender;
  });

  it("last_reconciliation ausente da resposta = desconhecido: nenhum aviso nem selo, só o link (§5)", async () => {
    const wire = invoiceWire({ ...SITUATIONS.fechada });
    delete wire.last_reconciliation;
    http = installHttp(routesFor({ invoice: wire }));
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    const p = await screen.findByTestId("invoice-panel");
    expect(within(p).queryByTestId("reconcile-notice")).toBeNull();
    expect(text(p)).not.toMatch(/Conciliada com a fatura do banco em|Diferença de/);
    expect(within(p).getByRole("button", { name: "Conciliar com a fatura do banco ›" })).toBeTruthy();
  });

  it("Conciliar chama a conciliação do cartão; 'Ver diferença' abre a conferência mais recente", async () => {
    const { onReconcileInvoice, navigate } = mount({ situation: "fechada", rec: "diferenca", role: "dono" });
    const p = await screen.findByTestId("invoice-panel");
    fireEvent.click(await within(p).findByRole("button", { name: "Ver diferença" }));
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/reconcile/imp-2` });
    fireEvent.click(within(p).getByRole("button", { name: "Conciliar novamente a fatura de novembro" }));
    expect(onReconcileInvoice).toHaveBeenCalledWith(PUB);
  });
});

describe("Marcar como paga e Desfazer pagamento na tela real", () => {
  it("marcar abre a janela, grava com data e conta, avisa com Desfazer e o Desfazer volta ao estado anterior", async () => {
    let paid = false;
    const routes = routesFor({ invoice: invoiceWire({ ...SITUATIONS.fechada, last_reconciliation: RECS.ok }), extra: [
      { method: "PATCH", match: /\/mark-paid$/, reply: () => { paid = true; return ok({ card_id: 1, year: 2026, month: 11, status: "paid", paid_date: "2026-11-27", paid_account_id: "acc-1" }); } },
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => { paid = false; return ok({ card_id: 1, year: 2026, month: 11, status: "open", paid_date: null, paid_account_id: null }); } },
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire(paid ? { ...SITUATIONS.paga, last_reconciliation: RECS.ok } : { ...SITUATIONS.fechada, last_reconciliation: RECS.ok })) },
    ] });
    http = installHttp(routes);
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    const p = await screen.findByTestId("invoice-panel");
    fireEvent.click(await within(p).findByRole("button", { name: "Marcar como paga" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Marcar como paga" }).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Marcar como paga" }));
    await screen.findByText("Fatura de novembro do Principal marcada como paga");
    const patch = http.calls.find((c) => c.method === "PATCH" && /mark-paid$/.test(c.path));
    expect(patch.data).toEqual({ paid_date: "2026-11-27", account_id: "acc-1" });
    await waitFor(() => expect(screen.getByTestId("invoice-panel").dataset.status).toBe("paid"));
    expect(text(screen.getByTestId("invoice-panel"))).toContain("Paga em 07/11 · R$ 1.638,25");
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(screen.getByTestId("invoice-panel").dataset.status).toBe("closed"));
    expect(within(screen.getByTestId("invoice-panel")).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    expect(http.calls.filter((c) => /unmark-paid$/.test(c.path))).toHaveLength(1);
  });

  it("'Desfazer pagamento' do ⋯ do topo (o único da aba) volta ao estado anterior, sem confirmação", async () => {
    let paid = true;
    http = installHttp(routesFor({ invoice: invoiceWire(), extra: [
      { method: "PATCH", match: /\/unmark-paid$/, reply: () => { paid = false; return ok({ card_id: 1, year: 2026, month: 11, status: "open", paid_date: null }); } },
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire(paid ? { ...SITUATIONS.paga } : { ...SITUATIONS.fechada })) },
    ] }));
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    const p = await screen.findByTestId("invoice-panel");
    expect(within(p).queryByRole("button", { name: /Mais ações/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mais ações: Faturas" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(screen.getByTestId("invoice-panel").dataset.status).toBe("closed"));
    expect(http.calls.some((c) => c.method === "PATCH" && /unmark-paid$/.test(c.path))).toBe(true);
  });
});
