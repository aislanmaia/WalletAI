// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger, text } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); });

const rows = () => screen.getAllByTestId("ledger-row");
const waitRows = (n) => waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(n));
const lastList = () => ctx.http.calls.filter((c) => c.path === "/transactions").at(-1).params;

describe("Busca em todas as faturas (N34, D63)", () => {
  it("'Drogasil' com novembro marcado acha em outras faturas e cada linha diz de qual é", async () => {
    ctx = mountLedger();
    await waitRows(10);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por descrição" }), { target: { value: "Drogasil" } });
    await waitRows(4);
    const params = lastList();
    expect(params.description).toBe("Drogasil");
    expect(params.invoice_id).toBeUndefined();
    expect(rows().map((r) => text(r.querySelector("button")))).toEqual([
      "DrogasilCrédito à vista · Fatura de novembro", "DrogasilCrédito à vista · Fatura de novembro", "DrogasilCrédito à vista · Fatura de outubro", "DrogasilCrédito à vista · Fatura de setembro",
    ]);
  });

  it("o chip da fatura fica (apagado), o grupo de parcelas e as semanas somem (T123); apagar a busca volta ao recorte", async () => {
    ctx = mountLedger({ props: {} });
    await waitRows(10);
    expect(screen.getByTestId("weeks-card")).toBeTruthy();
    const box = screen.getByRole("searchbox", { name: "Buscar por descrição" });
    fireEvent.change(box, { target: { value: "Drogasil" } });
    await waitRows(4);
    expect(screen.getByRole("button", { name: /Recorte de tempo: Fatura de novembro/ })).toBeTruthy();
    expect(screen.queryByTestId("parcels-group")).toBeNull();
    expect(screen.queryByTestId("weeks-card")).toBeNull();
    fireEvent.change(box, { target: { value: "" } });
    await waitRows(10);
    expect(screen.getByTestId("parcels-group")).toBeTruthy();
    expect(screen.getByTestId("weeks-card")).toBeTruthy();
  });

  it("exceção do 'Mudou': a busca que vem da URL com a fatura fica restrita a ela; digitar de novo volta a olhar todas", async () => {
    ctx = mountLedger({ url: "?fc_inv=2026-11&fc_q=Drogasil" });
    await waitRows(2);
    expect(lastList()).toMatchObject({ description: "Drogasil", invoice_id: 111 });
    expect(rows().map((r) => text(r))).not.toContain("Fatura de outubro");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar por descrição" }), { target: { value: "Drogasi" } });
    await waitRows(4);
    expect(lastList().invoice_id).toBeUndefined();
  });
});
