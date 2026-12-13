// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveOnboardingOrganization: vi.fn(),
  deviceZone: { current: null },
}));
vi.mock("../../../../../api/whatsappConnections", () => ({
  linkWhatsAppPhone: vi.fn(),
  listWhatsAppConnections: vi.fn().mockResolvedValue({ connections: [] }),
  getAssistantInfo: vi.fn().mockResolvedValue({ phone_number: "+5585", display_name: "Ana", wa_me_url: "https://wa.me/5585" }),
}));
vi.mock("../../onboardingApi.js", () => ({ resolveOnboardingOrganization: mocks.resolveOnboardingOrganization }));
vi.mock("../../../../time/timezoneCatalog.js", async (importOriginal) => ({ ...(await importOriginal()), deviceTimezone: () => mocks.deviceZone.current }));

import { ConversationalOnboarding } from "../ConversationalOnboarding.jsx";

const T22 = new Date("2026-12-13T01:00:00Z"); // 22:00 em São Paulo, 20:00 em Nova York
const btn = (name) => screen.getByRole("button", { name });
const click = (name) => fireEvent.click(btn(name));
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22);
  mocks.deviceZone.current = null;
  mocks.resolveOnboardingOrganization.mockReset().mockResolvedValue({ organization: { id: "org-1" }, reused: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

function mountSkipAll({ isMobile }) {
  const onComplete = vi.fn();
  render(<ConversationalOnboarding ownerName="Marina Souza" onComplete={onComplete} isMobile={isMobile} />);
  click("Prefiro configurar por conta própria");
  return { onComplete };
}

// Caminho com resumo: motivos, conta preenchida e o resto pulado.
function mountWithSummary({ isMobile }) {
  const onComplete = vi.fn();
  render(<ConversationalOnboarding ownerName="Marina Souza" onComplete={onComplete} isMobile={isMobile} />);
  click("Vamos lá");
  click("Controlar o cartão de crédito");
  click("Continuar");
  fireEvent.change(screen.getByLabelText("Nome da conta"), { target: { value: "Nubank" } });
  fireEvent.change(screen.getByLabelText("Saldo inicial (R$)"), { target: { value: "2.450,00" } });
  click("Criar conta e continuar");
  for (let i = 0; i < 6; i += 1) fireEvent.click(btn("Pular"));
  return { onComplete };
}

describe("resumo do cadastro: fuso (SPEC-telas §2.1, F-K1, Q3-a)", () => {
  it("desktop with a summary: the card sits after the grid of six, then the invite", () => {
    mocks.deviceZone.current = "America/New_York";
    mountWithSummary({ isMobile: false });
    const grid = screen.getByRole("list", { name: "Resumo" });
    const card = spec("2.1.1");
    expect(card).toBeTruthy();
    expect(grid.contains(card)).toBe(false);
    expect(grid.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(spec("2.1.3").textContent).toBe('Nova York · agora 20:00 · define o "hoje" e o saldo do seu Fincla');
    expect(spec("2.1.5")).toBeNull();
  });

  it("phone with a summary: the zone is the seventh and last row of the list", () => {
    mountWithSummary({ isMobile: true });
    const list = screen.getByRole("list", { name: "Resumo" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items[6]).toBe(spec("2.1.5"));
    expect(items[6].textContent).toBe("Fuso horárioBrasília · 22:00");
    expect(spec("2.1.1")).toBeNull();
  });

  it.each([["desktop", false], ["phone", true]])("%s, \"Pular tudo\": only the zone is shown, in place of the list (Q3-a)", (_n, isMobile) => {
    mountSkipAll({ isMobile });
    expect(screen.queryByRole("list", { name: "Resumo" })).toBeNull();
    expect(spec(isMobile ? "2.1.5" : "2.1.1")).toBeTruthy();
    if (isMobile) {
      const own = screen.getByRole("list", { name: "Fuso horário" });
      expect(own).toBe(spec("2.1.6"));
      expect(spec("2.1.5").style.borderTop).toBe("");
    } else {
      expect(screen.getAllByText("FUSO HORÁRIO")).toHaveLength(1);
    }
  });

  it("the device zone is the initial zone, and the chosen one goes to onComplete (desktop)", () => {
    mocks.deviceZone.current = "America/New_York";
    const { onComplete } = mountSkipAll({ isMobile: false });
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0]).toMatchObject({ skipAll: true, timezone: "America/New_York" });
  });

  it("choosing another zone in the selector changes what is shown and what is sent (phone)", () => {
    mocks.deviceZone.current = "America/New_York";
    const { onComplete } = mountSkipAll({ isMobile: true });
    fireEvent.click(btn("Fuso horário: Nova York, trocar"));
    const lisbon = screen.getAllByRole("option").find((node) => node.getAttribute("data-zone-id") === "Europe/Lisbon");
    fireEvent.click(lisbon);
    expect(btn("Fuso horário: Lisboa, trocar").textContent).toContain("01:00");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].timezone).toBe("Europe/Lisbon");
  });

  it("no device zone: America/Sao_Paulo is shown and sent", () => {
    const { onComplete } = mountSkipAll({ isMobile: false });
    expect(spec("2.1.3").textContent).toContain("Brasília");
    click("Ver meu Fincla");
    expect(onComplete.mock.calls[0][0].timezone).toBe("America/Sao_Paulo");
  });

  it("\"Ver meu Fincla\" keeps its busy copy while saving", () => {
    render(<ConversationalOnboarding ownerName="Marina" onComplete={() => {}} isMobile={false} isSubmitting />);
    click("Prefiro configurar por conta própria");
    expect(btn("Salvando…").disabled).toBe(true);
  });
});
