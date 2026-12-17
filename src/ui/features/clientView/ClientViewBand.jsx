import React, { useEffect, useRef } from "react";
import { ArrowLeft, Eye } from "lucide-react";

import { T } from "../../tokens";
import { G } from "../../typography";
import { SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from "../../layouts/safeArea.js";
import { useClientView } from "./clientViewContext.js";
import { firstNameOf } from "./viewedAccount.js";

/** Heights of the band (spec section 2). The phone's one also covers the device's top safe area (`env()`, no fixed floor). */
export const BAND_HEIGHT_DESKTOP = 48;
export const BAND_HEIGHT_MOBILE = 60;

/**
 * On the phone the band already covers the device's top safe area, and the screen below adds it again to its own top.
 * Pulling the screen up by that amount (under the band, which sits above it) makes the two coincide: no double space.
 */
export function bandOverlap(on) {
  return on ? { marginTop: `calc(-1 * ${SAFE_TOP})` } : null;
}

/**
 * Screens whose height is locked to the viewport subtract the shell's chrome (`DESKTOP_CHROME_HEIGHT`). On the desktop the band
 * adds its own height above all of it: the shell root publishes it in this variable (0 outside the client view).
 */
export const BAND_HEIGHT_VAR = "--fincla-band-height";
export function bandHeightVar(bandOnDesktop) {
  return { [BAND_HEIGHT_VAR]: `${bandOnDesktop ? BAND_HEIGHT_DESKTOP : 0}px` };
}
export function lockedScreenHeight(chromeHeight) {
  return `calc(100dvh - ${chromeHeight}px - var(${BAND_HEIGHT_VAR}, 0px))`;
}

const FOCUS_ATTEMPTS = 40;
const FOCUS_EVERY_MS = 50;

/** Moves the focus to the screen's title once it exists (screens draw it after their data arrives). */
function useFocusScreenTitle(key) {
  useEffect(() => {
    if (!key) return undefined;
    let tries = 0;
    let timer;
    const look = () => {
      const title = document.querySelector("[data-fincla-main-scroll] h1");
      if (title) {
        if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
        title.style.outline = "none";
        title.addEventListener("blur", () => { title.style.outline = ""; }, { once: true });
        title.focus({ preventScroll: true });
        return;
      }
      tries += 1;
      if (tries < FOCUS_ATTEMPTS) timer = setTimeout(look, FOCUS_EVERY_MS);
    };
    look();
    return () => clearTimeout(timer);
  }, [key]);
}

/**
 * The fixed band of the consultant inside a client's panel. Draws nothing outside it.
 *
 * `fallbackClient` (`{ clientName }`): used by the boot skeleton, which runs before the session can say who
 * the client is but already knows the name stored in this tab.
 */
export function ClientViewBand({ isMobile = false, fallbackClient = null }) {
  const view = useClientView();
  const present = view.isClientView || Boolean(fallbackClient);
  const leave = useRef(view.leaveClient);
  leave.current = view.leaveClient;
  useFocusScreenTitle(view.isClientView && view.status === "ready" ? view.clientOrganizationId : null);

  if (!present) return null;
  const name = (view.isClientView ? view.clientName : fallbackClient?.clientName) || "";
  const first = view.isClientView ? view.clientFirstName || firstNameOf(name) : firstNameOf(name);
  // Without a name the sentence still reads: the account is "do cliente".
  const shownName = name || "cliente";
  const shownFirst = first || "cliente";
  const onLeave = () => leave.current();

  if (isMobile) {
    return (
      <div
        data-testid="client-view-band"
        role="status"
        style={{
          ...G, flex: "none", boxSizing: "border-box", width: "100%", position: "relative", zIndex: 60,
          height: `calc(${BAND_HEIGHT_MOBILE}px + ${SAFE_TOP})`,
          padding: `${SAFE_TOP} calc(12px + ${SAFE_RIGHT}) 0 calc(16px + ${SAFE_LEFT})`,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
          background: T.purple, color: "#fff",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
          <span style={{ fontSize: 11 }}>No painel de</span>
          <span title={shownName} style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shownName}</span>
        </div>
        <button
          type="button"
          onClick={onLeave}
          style={{ ...G, flex: "none", flexShrink: 0, minHeight: 44, maxWidth: "48%", padding: "0 14px", border: "none", borderRadius: 10, background: "#fff", color: T.purpleDark, fontSize: 13, fontWeight: 600, lineHeight: 1.2, display: "flex", alignItems: "center", gap: 8, textAlign: "left", cursor: "pointer" }}
        >
          <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>Voltar aos meus clientes</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="client-view-band"
      role="status"
      style={{
        ...G, flex: "none", boxSizing: "border-box", width: "100%", position: "relative", zIndex: 60,
        height: BAND_HEIGHT_DESKTOP, padding: `0 calc(24px + ${SAFE_RIGHT}) 0 calc(24px + ${SAFE_LEFT})`,
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16,
        background: T.purple, color: "#fff",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, minWidth: 0, flex: 1, overflow: "hidden" }}>
        <Eye size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span title={shownName} style={{ fontWeight: 700, minWidth: 0, flexShrink: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          Você está no painel de {shownName}
        </span>
        <span style={{ flexShrink: 0, whiteSpace: "nowrap" }}>· O que você salvar altera a conta de {shownFirst}.</span>
      </div>
      <button
        type="button"
        onClick={onLeave}
        style={{ ...G, flex: "none", flexShrink: 0, height: 32, padding: "0 14px", border: "none", borderRadius: 8, background: "#fff", color: T.purpleDark, fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap", cursor: "pointer" }}
      >
        <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
        Voltar aos meus clientes
      </button>
    </div>
  );
}

/**
 * What the page area shows while the client's account is not open: nothing while it loads (the band above already
 * names the client), and the way out when it could not be opened.
 */
export function ClientViewPending() {
  const view = useClientView();
  const failed = view.status === "error";
  const message = useRef(null);
  // The failure replaces the page: the focus goes to its message (it is not announced by the band).
  useEffect(() => {
    if (failed) message.current?.focus({ preventScroll: true });
  }, [failed]);
  const subject = view.clientName ? `de ${view.clientName}` : "do cliente";
  return (
    <div data-testid="client-view-pending" data-status={view.status} aria-busy={view.status === "loading"}>
      {failed ? (
        <div role="alert" style={{ ...G, maxWidth: 420, margin: "48px auto", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <p ref={message} tabIndex={-1} style={{ margin: 0, fontSize: 15, fontWeight: 600, color: T.ink, outline: "none" }}>Não foi possível abrir o painel {subject}.</p>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
            <button type="button" onClick={view.retry}
              style={{ ...G, minHeight: 44, padding: "0 16px", border: "none", borderRadius: 10, background: T.ink, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Tentar de novo
            </button>
            <button type="button" onClick={view.leaveClient}
              style={{ ...G, minHeight: 44, padding: "0 16px", border: `1px solid ${T.border}`, borderRadius: 10, background: T.surface, color: T.ink, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Voltar aos meus clientes
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
