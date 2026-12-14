// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, massRoutes, principal } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

describe("tela inicial: números da massa (SPEC §7)", () => {
  it("A pagar: R$ 3.119,19 · até 07/12 · 3 faturas", async () => {
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    const block = await screen.findByLabelText(/A pagar até 07\/12 · 3 faturas/);
    expect(block.textContent).toContain("R$ 3.119,19");
  });

  it("Comprometido em parcelas: R$ 5.855,92 até jul/27", async () => {
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    await waitFor(() => expect(screen.getByText("R$ 5.855,92")).toBeTruthy());
    expect(screen.getByText(/até jul\/27/)).toBeTruthy();
  });

  it("Principal em foco (?card=p1): limite livre R$ 739,13 · 91% (N5)", async () => {
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" navigate={() => {}} urlCard="p1" />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    await waitFor(() => expect(focused.textContent).toContain("R$ 739,13 livres"));
    // O 91% (N5) não é desenhado na tela inicial (só em FA.13/FC.08): aqui se prova o número que alimenta o selo, sobre o mesmo cartão da massa.
    const { limitState, usagePercent } = await import("../../cards/model/limit.js");
    expect(usagePercent(limitState(principal)).percent).toBe(91);
  });
});
