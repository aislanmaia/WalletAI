// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../passkeys/passkeyPlatform.js", async (orig) => ({ ...(await orig()), hasPlatformAuthenticator: vi.fn().mockResolvedValue(true) }));

import { markSessionEnded, markSessionReady } from "../../../../../pwa/sessionSignal.js";
import * as offerModule from "../../../passkeys/passkeyOfferOpenState.js";
import { PasskeyOffer } from "../../../passkeys/PasskeyOffer.jsx";
import { PASSKEY_OFFER_EVENT } from "../../../passkeys/passkeyEvents.js";

const open = () => offerModule.isPasskeyOfferOpen?.();
const openOffer = () => act(async () => {
  markSessionReady("u1");
  window.dispatchEvent(new CustomEvent(PASSKEY_OFFER_EVENT, { detail: { userId: "u1", onboardingRequired: false } }));
});

beforeEach(() => {
  window.localStorage.clear();
  window.history.pushState({}, "", "/dashboard");
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  markSessionEnded();
});
afterEach(() => { cleanup(); delete window.matchMedia; });

// F-Q1 (leitura do orquestrador): a pergunta espera enquanto o convite de passkey está aberto.
describe("PasskeyOffer open-state API", () => {
  it("is closed before the offer shows, open while it shows, closed again after it closes", async () => {
    render(<PasskeyOffer />);
    expect(open()).toBe(false);
    await openOffer();
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(open()).toBe(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(open()).toBe(false);
  });

  it("notifies subscribers on every change and stops after unsubscribe", async () => {
    const seen = [];
    const unsubscribe = offerModule.subscribePasskeyOffer?.(() => seen.push(open()));
    render(<PasskeyOffer />);
    await openOffer();
    await screen.findByRole("dialog");
    expect(seen).toContain(true);
    unsubscribe?.();
    const count = seen.length;
    act(() => markSessionEnded());
    expect(seen).toHaveLength(count);
    expect(open()).toBe(false);
  });

  it("unmounting while open leaves it closed", async () => {
    const view = render(<PasskeyOffer />);
    await openOffer();
    await screen.findByRole("dialog");
    view.unmount();
    expect(open()).toBe(false);
  });
});
