// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { LEDGER_COLUMNS } from "../CardTransactionsTable.jsx";
import { TODAY_DATE } from "./ledgerFixture.js";
import { mountLedger } from "./ledgerHarness.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); delete window.matchMedia; });

const stubWidth = (matches) => { window.matchMedia = (media) => ({ matches, media, addEventListener() {}, removeEventListener() {} }); };
const tableBody = () => screen.getByRole("region", { name: "Lançamentos do cartão" }, { hidden: true }).firstElementChild;

describe("Tabela do Extrato: não rola de lado a 1280 (largura não muda conteúdo)", () => {
  it("a ≥ 1280 a tabela se ajusta ao quadro; abaixo guarda a largura mínima e rola dentro do quadro (T4)", async () => {
    stubWidth(true);
    ctx = mountLedger();
    await waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(10));
    expect(tableBody().style.minWidth).toBe("0px");
    cleanup(); ctx.http.uninstall();
    stubWidth(false);
    ctx = mountLedger();
    await waitFor(() => expect(screen.getAllByTestId("ledger-row")).toHaveLength(10));
    expect(tableBody().style.minWidth).toBe("1040px");
  });

  it("as colunas são as de EX.29 e os três mínimos flexíveis cedem a um quadro estreito (min(px, %))", () => {
    expect(LEDGER_COLUMNS.split(" ")[0]).toBe("22px");
    expect(LEDGER_COLUMNS).toContain("minmax(min(140px,12%),2.2fr)");
    expect(LEDGER_COLUMNS).toContain("minmax(min(124px,10.5%),1fr)");
    expect(LEDGER_COLUMNS).toContain("minmax(min(156px,14%),1fr)");
  });

  it("EX.30: o grupo 'Parcelas desta fatura' é captionStrong 11/600 em inkMid, com o valor em 700", async () => {
    stubWidth(true);
    ctx = mountLedger();
    const group = await screen.findByTestId("parcels-group");
    expect(group.style.fontWeight).toBe("600");
    expect(group.style.color).toBe("rgb(55, 65, 81)");
    expect(group.querySelector("b").style.fontWeight).toBe("700");
  });
});
