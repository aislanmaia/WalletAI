// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../../api/organizations", () => ({ getOrganization: vi.fn(), updateOrganizationTimezone: vi.fn(), confirmOrganizationTimezone: vi.fn() }));

import { confirmOrganizationTimezone, getOrganization, updateOrganizationTimezone } from "../../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../../time/ActiveOrganizationProvider.jsx";
import { TimezoneQuestion } from "../TimezoneQuestion.jsx";
import { timezoneQuestionDismissedKey } from "../dismissedFlag.js";

// 03:15Z = Brasília dom 13/12 00:15 e Nova York sáb 12/12 22:15 (os números da prancha).
const NOW = new Date("2026-12-13T03:15:00Z");
const SP = "America/Sao_Paulo";
const NY = "America/New_York";
const org = (over = {}) => ({ id: "org-1", name: "Casa", timezone: SP, timezone_confirmed: false, today: "2026-12-13", ...over });
const httpError = (status) => Object.assign(new Error(`http ${status}`), { response: { status, data: {} } });
const TITLE = "Parece que você está em Nova York";
const BODY = 'Sua organização usa o horário de Brasília. Quer usar o de Nova York? Ele define o "hoje" e o saldo de todos da organização.';
const NOTE = "Nenhum lançamento muda de data. Esta pergunta não aparece de novo; dá para trocar em Perfil › Organização.";
const SAVE_ERROR = "Não foi possível salvar agora. Tente de novo.";

function Harness({ orgId = "org-1", ...props }) {
  return (
    <ActiveOrganizationProvider organizationId={orgId} initialOrganization={null}>
      <TimezoneQuestion userId="u1" organizationId={orgId} role="owner" sessionReady pathname="/dashboard" isMobile deviceZone={NY} {...props} />
    </ActiveOrganizationProvider>
  );
}
const show = async (props) => {
  const view = render(<Harness {...props} />);
  await act(async () => {});
  return view;
};
const flagKey = timezoneQuestionDismissedKey("u1", "org-1");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  vi.mocked(getOrganization).mockReset().mockImplementation(async (id) => org({ id }));
  vi.mocked(updateOrganizationTimezone).mockReset();
  vi.mocked(confirmOrganizationTimezone).mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ""; });

describe("TimezoneQuestion copy, both bands (§2.5)", () => {
  it.each([[true, "phone"], [false, "desktop"]])("%s: title, body, live comparison, note and buttons, character by character", async (isMobile) => {
    await show({ isMobile });
    const dialog = screen.getByRole("dialog", { name: TITLE });
    expect(within(dialog).getByText(TITLE)).toBeTruthy();
    expect(within(dialog).getByText(BODY)).toBeTruthy();
    expect(within(dialog).getByText(NOTE)).toBeTruthy();
    const comparison = dialog.querySelector('[data-spec="2.5.5"]');
    expect(comparison.textContent.replace(/\s+/g, " ")).toBe("Brasíliadom, 13/12 · 00:15Nova Yorksáb, 12/12 · 22:15");
    expect(within(dialog).getByRole("button", { name: "Usar Nova York" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Manter Brasília" })).toBeTruthy();
  });

  it("every §2.5 row has its data-spec on both bands", async () => {
    for (const isMobile of [true, false]) {
      await show({ isMobile });
      for (let row = 1; row <= 7; row += 1) expect(document.querySelector(`[data-spec="2.5.${row}"]`), `2.5.${row} ${isMobile}`).not.toBeNull();
      cleanup();
    }
  });

  it("phone buttons are 52 / 48 px in a column; desktop buttons are 44 px in a row with the secondary on the left", async () => {
    await show({ isMobile: true });
    expect(screen.getByRole("button", { name: "Usar Nova York" }).style.height).toBe("52px");
    expect(screen.getByRole("button", { name: "Manter Brasília" }).style.height).toBe("48px");
    expect(document.querySelector('[data-spec="2.5.7"]').style.flexDirection).toBe("column");
    cleanup();
    await show({ isMobile: false });
    const buttons = within(document.querySelector('[data-spec="2.5.7"]')).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Manter Brasília", "Usar Nova York"]);
    expect(buttons.map((b) => b.style.height)).toEqual(["44px", "44px"]);
  });

  it("the hours are live: they move with the minute", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(NOW);
    await show({});
    expect(screen.getByText("dom, 13/12 · 00:15")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_100); });
    expect(screen.getByText("dom, 13/12 · 00:16")).toBeTruthy();
  });
});

describe("TimezoneQuestion visibility (F-Q1, F-Q4, §5)", () => {
  it("waits for the organization: nothing before it loads, then the question", async () => {
    let release;
    vi.mocked(getOrganization).mockImplementation(() => new Promise((resolve) => { release = () => resolve(org()); }));
    render(<Harness />);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => { release(); });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it.each([
    ["Fortaleza device with an SP organization", { deviceZone: "America/Fortaleza" }, undefined],
    ["a member", { role: "member" }, undefined],
    ["a consultant", { role: "consultant" }, undefined],
    ["a client organization", { isClientView: true }, undefined],
    ["an already confirmed zone", {}, { timezone_confirmed: true }],
    ["the flag already set on this device", {}, "flag"],
    ["a blocked route", { pathname: "/checkout" }, undefined],
    ["onboarding pending", { onboardingRequired: true }, undefined],
  ])("never for %s", async (_name, props, orgOver) => {
    if (orgOver === "flag") window.localStorage.setItem(flagKey, "1");
    else if (orgOver) vi.mocked(getOrganization).mockImplementation(async (id) => org({ id, ...orgOver }));
    await show(props);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("organization switch re-evaluates for the new one: the flag of A does not hide B, and nothing of A stays", async () => {
    window.localStorage.setItem(flagKey, "1");
    vi.mocked(getOrganization).mockImplementation(async (id) => org({ id, timezone: id === "org-2" ? "Asia/Tokyo" : SP }));
    const view = await show({});
    expect(screen.queryByRole("dialog")).toBeNull();
    view.rerender(<Harness orgId="org-2" />);
    await act(async () => {});
    expect(screen.getByText(BODY.replace("Brasília", "Tóquio"))).toBeTruthy();
    view.rerender(<Harness orgId="org-1" />);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("switching to a client organization closes it and never asks there", async () => {
    const view = await show({});
    expect(screen.getByRole("dialog")).toBeTruthy();
    view.rerender(<Harness orgId="client-org" isClientView role="consultant" />);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("TimezoneQuestion precedence (F-Q1, orchestrator reading)", () => {
  it("waits while another aria-modal element is open and opens when it closes", async () => {
    const other = document.createElement("div");
    other.setAttribute("aria-modal", "true");
    document.body.appendChild(other);
    await show({});
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    await act(async () => { other.remove(); });
    await waitFor(() => expect(screen.getByRole("dialog", { name: TITLE })).toBeTruthy());
  });

  it("an element that opens AFTER the question does not close or hide it", async () => {
    await show({});
    const other = document.createElement("div");
    other.setAttribute("aria-modal", "true");
    await act(async () => { document.body.appendChild(other); });
    expect(screen.getByRole("dialog", { name: TITLE })).toBeTruthy();
  });

  it("waits while the passkey offer is open", async () => {
    const offer = { ...(await import("../../../passkeys/PasskeyOffer.jsx")), ...(await import("../../../passkeys/passkeyOfferOpenState.js")) };
    const { markSessionReady, markSessionEnded } = await import("../../../../../pwa/sessionSignal.js");
    const { PASSKEY_OFFER_EVENT } = await import("../../../passkeys/passkeyEvents.js");
    const platform = await import("../../../passkeys/passkeyPlatform.js");
    vi.spyOn(platform, "hasPlatformAuthenticator").mockResolvedValue(true);
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    markSessionReady("u1");
    render(<offer.PasskeyOffer />);
    await act(async () => { window.dispatchEvent(new CustomEvent(PASSKEY_OFFER_EVENT, { detail: { userId: "u1", onboardingRequired: false } })); });
    await waitFor(() => expect(offer.isPasskeyOfferOpen()).toBe(true));
    await show({});
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    await act(async () => { markSessionEnded(); });
    await waitFor(() => expect(screen.getByRole("dialog", { name: TITLE })).toBeTruthy());
    delete window.matchMedia;
  });
});

describe("TimezoneQuestion actions (F-Q2, F-C4, §5)", () => {
  it("'Usar' PATCHes the device zone, closes, hands the answer to the provider and shows the undo toast", async () => {
    vi.mocked(updateOrganizationTimezone).mockResolvedValue(org({ timezone: NY, timezone_confirmed: true }));
    await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Usar Nova York" })); });
    expect(updateOrganizationTimezone).toHaveBeenCalledWith("org-1", NY);
    expect(confirmOrganizationTimezone).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("Fuso da organização: Nova York.");
    expect(within(toast).getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("'Desfazer' PATCHes back to the previous zone", async () => {
    vi.mocked(updateOrganizationTimezone).mockResolvedValueOnce(org({ timezone: NY, timezone_confirmed: true })).mockResolvedValueOnce(org({ timezone: SP, timezone_confirmed: true }));
    await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Usar Nova York" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
    expect(updateOrganizationTimezone).toHaveBeenLastCalledWith("org-1", SP);
  });

  const useThenUndo = async () => {
    await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Usar Nova York" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
  };
  it("while the undo is in flight the toast says 'Desfazendo…' and is not clickable", async () => {
    let finish;
    vi.mocked(updateOrganizationTimezone).mockResolvedValueOnce(org({ timezone: NY, timezone_confirmed: true }))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(org({ timezone: SP, timezone_confirmed: true })); }));
    await useThenUndo();
    expect(screen.getByRole("status").textContent).toContain("Desfazendo…");
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    await act(async () => { finish(); });
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("a failed undo shows the copy with 'Desfazer' still available", async () => {
    vi.mocked(updateOrganizationTimezone).mockResolvedValueOnce(org({ timezone: NY, timezone_confirmed: true })).mockRejectedValueOnce(new Error("down"));
    await useThenUndo();
    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("Não foi possível desfazer. Tente de novo.");
    expect(within(toast).getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });
  it("an undo refused with 403 shows the 403 copy, still with 'Desfazer'", async () => {
    vi.mocked(updateOrganizationTimezone).mockResolvedValueOnce(org({ timezone: NY, timezone_confirmed: true })).mockRejectedValueOnce(httpError(403));
    await useThenUndo();
    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("Só a dona da organização pode trocar o fuso.");
    expect(within(toast).getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("the title keeps the board's letter-spacing (-0.01em) so it fits one line at 390", async () => {
    await show({});
    expect(screen.getByRole("heading", { name: TITLE }).style.letterSpacing).toBe("-0.01em");
  });

  it("the phone sheet has no header row: no empty heading, and the only 'Fechar' is the visually hidden one", async () => {
    await show({ isMobile: true });
    expect(screen.getAllByRole("button", { name: "Fechar" })).toHaveLength(1);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("'Manter' confirms the organization's CURRENT zone, closes, shows no undo toast", async () => {
    vi.mocked(confirmOrganizationTimezone).mockResolvedValue(org({ timezone_confirmed: true }));
    await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Manter Brasília" })); });
    expect(confirmOrganizationTimezone).toHaveBeenCalledWith("org-1", SP);
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each([["network/5xx", () => new Error("down")], ["403", () => httpError(403)], ["422", () => httpError(422)]])("%s: the §5 copy in an alert, buttons stay active, no flag", async (_n, make) => {
    vi.mocked(updateOrganizationTimezone).mockRejectedValue(make());
    await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Usar Nova York" })); });
    expect(screen.getByRole("alert").textContent).toBe(SAVE_ERROR);
    expect(screen.getByRole("button", { name: "Usar Nova York" }).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Manter Brasília" }).disabled).toBe(false);
    expect(window.localStorage.getItem(flagKey)).toBeNull();
  });

  it("while the request is in flight both buttons are blocked and Esc does not dismiss", async () => {
    let finish;
    vi.mocked(confirmOrganizationTimezone).mockImplementation(() => new Promise((resolve) => { finish = () => resolve(org({ timezone_confirmed: true })); }));
    await show({ isMobile: false });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Manter Brasília" })); });
    expect(screen.getByRole("button", { name: "Usar Nova York" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Manter Brasília" }).disabled).toBe(true);
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    expect(screen.getByRole("dialog", { name: TITLE })).toBeTruthy();
    expect(window.localStorage.getItem(flagKey)).toBeNull();
    await act(async () => { finish(); });
  });

  it("409: re-reads, closes and shows the exact notice with the zone that is there now; no flag", async () => {
    vi.mocked(confirmOrganizationTimezone).mockRejectedValue(httpError(409));
    await show({});
    vi.mocked(getOrganization).mockImplementation(async (id) => org({ id, timezone: NY, timezone_confirmed: true }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Manter Brasília" })); });
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("O fuso da organização já foi definido: Nova York. Para trocar, use Perfil › Organização.");
    expect(window.localStorage.getItem(flagKey)).toBeNull();
  });

  it("a 409 whose re-read is still in flight when the organization switches leaves no error on the new organization's question", async () => {
    let releaseReread;
    vi.mocked(confirmOrganizationTimezone).mockRejectedValue(httpError(409));
    vi.mocked(getOrganization).mockImplementation(async (id) => org({ id, timezone: id === "org-2" ? "Asia/Tokyo" : SP }));
    const view = await show({});
    vi.mocked(getOrganization).mockImplementationOnce(() => new Promise((resolve) => { releaseReread = () => resolve(org({ timezone: NY, timezone_confirmed: true })); }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Manter Brasília" })); });
    view.rerender(<Harness orgId="org-2" />);
    await act(async () => {});
    await act(async () => { releaseReread(); });
    expect(screen.getByRole("dialog", { name: TITLE })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Usar Nova York" }).disabled).toBe(false);
  });

  it("a late answer after an organization switch is discarded: no toast, nothing of the old organization", async () => {
    let finish;
    vi.mocked(updateOrganizationTimezone).mockImplementation(() => new Promise((resolve) => { finish = () => resolve(org({ timezone: NY, timezone_confirmed: true })); }));
    vi.mocked(getOrganization).mockImplementation(async (id) => org({ id, timezone: id === "org-2" ? "Asia/Tokyo" : SP, timezone_confirmed: id === "org-1" ? false : true }));
    const view = await show({});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Usar Nova York" })); });
    view.rerender(<Harness orgId="org-2" />);
    await act(async () => {});
    await act(async () => { finish(); });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("TimezoneQuestion dismissal (F-Q3, §6)", () => {
  it("phone: a screen-reader-only 'Fechar' dismisses, writes the flag and sends nothing", async () => {
    await show({ isMobile: true });
    const close = screen.getByRole("button", { name: "Fechar" });
    expect(close.closest('[data-spec="2.5.7"]')).toBeNull(); // not one of the board's buttons
    expect(close.style.position).toBe("absolute"); // visually hidden: the board is unchanged
    await act(async () => { fireEvent.click(close); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem(flagKey)).toBe("1");
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
    expect(confirmOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("phone: initial focus is the sheet content, never 'Usar' (an Enter must not change the zone)", async () => {
    await show({ isMobile: true });
    await act(async () => {});
    expect(document.activeElement).toBe(document.querySelector('[data-spec="2.5.1"]'));
    expect(document.activeElement.textContent).toContain("Usar Nova York");
    expect(document.activeElement.tagName).not.toBe("BUTTON");
  });

  it("if the flag cannot be written the question still closes (kept in memory)", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      await show({ isMobile: false });
      await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally { spy.mockRestore(); }
  });

  it("with no user id the question still closes", async () => {
    await show({ isMobile: false, userId: null });
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("desktop Esc: closes, writes the flag, makes no request", async () => {
    await show({ isMobile: false });
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem(flagKey)).toBe("1");
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
    expect(confirmOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("desktop scrim click: closes with the flag; a click inside the dialog does not", async () => {
    await show({ isMobile: false });
    fireEvent.click(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("dialog").parentElement); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem(flagKey)).toBe("1");
  });

  it.each([["Esc", () => fireEvent.keyDown(document, { key: "Escape" })], ["scrim", () => fireEvent.click(screen.getByTestId("bottom-sheet-backdrop"))]])("phone: %s closes the sheet, writes the flag and sends nothing", async (_n, close) => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(NOW);
    await show({ isMobile: true });
    close();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem(flagKey)).toBe("1");
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
    expect(confirmOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("the flag keeps it closed on the next mount on this device", async () => {
    await show({ isMobile: false });
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    cleanup();
    await show({ isMobile: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
