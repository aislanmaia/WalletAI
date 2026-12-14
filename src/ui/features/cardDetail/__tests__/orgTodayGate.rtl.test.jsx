// @vitest-environment jsdom
// SPEC-telas §3.6 (linhas O de Cartões) e F-H2: a moldura do cartão lê o hoje da ORGANIZAÇÃO. Às 22:00 em São Paulo
// (T22: o aparelho em UTC já está em 13/12) o dia entregue aos hooks é 12/12; sem o dia, Carregando, sem nenhum pedido.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../cards/model/hooks/useInvoiceHistory.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, useInvoiceHistory: vi.fn(real.useInvoiceHistory) };
});

import { getOrganization } from "../../../../api/organizations";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { useInvoiceHistory } from "../../cards/model/hooks/useInvoiceHistory.js";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, routesFor } from "./cardDetailFixture.js";

const org = (over = {}) => ({ id: ORG, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", ...over });
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T22); vi.mocked(useInvoiceHistory).mockClear(); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); vi.clearAllMocks(); });

const mount = (provider) => {
  http = installHttp(routesFor());
  return render(
    <ActiveOrganizationProvider organizationId={ORG} initialOrganization={provider}>
      <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={vi.fn()} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />
    </ActiveOrganizationProvider>,
  );
};

describe("CardDetailFrame today", () => {
  it("while the organization has not answered: Carregando, no request, no hook call", () => {
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    mount(org());
    expect(screen.getByRole("status").textContent).toMatch(/Carregando/);
    expect(http.calls).toHaveLength(0);
    expect(useInvoiceHistory).not.toHaveBeenCalled();
  });
  it("organization read fails: error with 'Tentar de novo' that re-reads the organization", async () => {
    vi.mocked(getOrganization).mockRejectedValue(new Error("down"));
    mount(null);
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    vi.mocked(getOrganization).mockClear();
    vi.mocked(getOrganization).mockResolvedValue(org());
    fireEvent.click(retry);
    await waitFor(() => expect(getOrganization).toHaveBeenCalledTimes(1));
  });
  it("T22: the hooks receive 12/12 (the organization's day), not the device's 13/12", async () => {
    vi.mocked(getOrganization).mockResolvedValue(org());
    mount(org());
    await waitFor(() => expect(useInvoiceHistory).toHaveBeenCalled());
    expect(vi.mocked(useInvoiceHistory).mock.calls.every(([args]) => args.today === "2026-12-12")).toBe(true);
  });
});
