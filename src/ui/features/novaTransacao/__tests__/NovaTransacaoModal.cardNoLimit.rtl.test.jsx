// @vitest-environment jsdom
/**
 * Seletor de cartão da Nova transação: um cartão sem limite informado diz "Limite não informado",
 * nunca "R$ 0,00 disponível"; o cartão com limite segue mostrando o disponível.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const categoryTags = vi.hoisted(() => ({ isLoading: false, error: "", options: [], categories: [] }));
vi.mock("../../tags/useCategoryTagsData.js", () => ({ useCategoryTagsData: () => categoryTags }));
vi.mock("../../tags/useNovaTransacaoDetailTags.js", () => ({
  useNovaTransacaoDetailTags: () => ({ findByLabel: () => null, ensureDetailTag: vi.fn(), labelForDetailId: (id) => String(id), detailTagRowsForCategory: [], error: "" }),
}));
vi.mock("../useNovaTransacaoFinancialImpact.js", () => ({
  useNovaTransacaoFinancialImpact: () => ({ impactLive: false, preview: null, previewLoading: false, previewError: "", spendingLoading: false, spendingError: "", chartData: [], refLineDay: null, showProjLine: false, categoryProjectedEom: null, categoryProjectionMeta: null }),
}));
vi.mock("../useNovaTransacaoPeriodSaldo.js", () => ({
  useNovaTransacaoPeriodSaldo: () => ({ periodBalance: null, loading: false, error: "", live: false }),
  projectedBalanceAfterTx: () => null, fmtSaldoLine: () => "", clearNovaTransacaoSummaryCache: vi.fn(),
}));
vi.mock("../../../../api/creditCards", () => ({
  listCreditCards: vi.fn().mockResolvedValue([
    { id: 5, public_id: "99999999-9999-4999-8999-999999999999", description: "Sem limite", last4: "0001", brand: "visa", currency: "BRL", credit_limit: null, used_limit: 450, available_limit: null },
    { id: 7, public_id: "11111111-1111-4111-8111-111111111111", description: "Principal", last4: "4821", brand: "mastercard", currency: "BRL", credit_limit: 8000, used_limit: 0, available_limit: 8000 },
  ]),
}));
vi.mock("../../../../api/balances", () => ({ getOrgBalances: vi.fn().mockResolvedValue({ accounts: [] }) }));

import { NovaTransacaoModal } from "../NovaTransacaoModal.jsx";

afterEach(cleanup);

describe("seletor de cartão: limite não informado", () => {
  it("o cartão sem limite diz 'Limite não informado'; o com limite mostra o disponível", async () => {
    render(<NovaTransacaoModal open onClose={vi.fn()} onTransactionSaved={vi.fn()} isMobile={false} organizationId="org-1" dataMode="live" novaRecorrencia preConfig={{ tipo: "despesa", method: "credito", cartaoId: "11111111-1111-4111-8111-111111111111" }} />);
    await screen.findByText(/Sem limite/);
    const tileOf = (name) => { let el = screen.getByText(new RegExp(name)); while (el && el.style.cursor !== "pointer") el = el.parentElement; return el; };
    expect(within(tileOf("Sem limite")).getByText("Limite não informado")).toBeInTheDocument();
    expect(tileOf("Sem limite").textContent).not.toMatch(/R\$\s?0,00/);
    expect(within(tileOf("Principal")).queryByText("Limite não informado")).not.toBeInTheDocument();
    expect(tileOf("Principal").textContent).toMatch(/8\.000,00/);
  });
});
