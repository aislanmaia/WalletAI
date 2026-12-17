// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import fs from "node:fs";
import path from "node:path";

import { RitmoPage } from "../../../pages/RitmoPage.jsx";
import { DESKTOP_CHROME_HEIGHT } from "../../../layouts/mainScroll.js";
import { BAND_HEIGHT_DESKTOP, BAND_HEIGHT_VAR, bandHeightVar, lockedScreenHeight } from "../ClientViewBand.jsx";
import { ConsultantClientCard } from "../../consultant/ConsultantClientCard.jsx";
import { ConsultantClientReportHeader } from "../../consultant/ConsultantClientReportHeader.jsx";
import { ConsultantClientsTable } from "../../consultant/ConsultantClientsTable.jsx";
import { ClientViewContext } from "../clientViewContext.js";
import { viewedClientStore } from "../viewedClientStore.js";
import { ACCESS_LOST_MESSAGE } from "../viewedAccount.js";
import { CAMILA, PERSONAL, createFakeServer, openApp, setWidth, viewing } from "./appClientViewHarness.jsx";

const client = {
  organization_id: CAMILA,
  organization_name: "Família Camila",
  client_name: "Camila Duarte",
  health: 80,
  savings_pct: 20,
  debt_pct: 10,
  trend: "up",
  last_active: "2026-06-28",
  patrimonio: "8000.00",
};

afterEach(cleanup);

describe("Entrar no painel — wiring on the three surfaces", () => {
  const withView = (enterClient, ui) => render(<ClientViewContext.Provider value={{ enterClient }}>{ui}</ClientViewContext.Provider>);

  it.each([
    ["card", (props) => <ConsultantClientCard client={client} onOpenClient={props.open} />, "portfolio"],
    ["list", (props) => <table><tbody><tr><td><ConsultantClientsTable clients={[client]} onOpenClient={props.open} /></td></tr></tbody></table>, "portfolio"],
    ["report header", () => <ConsultantClientReportHeader client={client} />, "report"],
  ])("%s: enters THAT client with the right origin and does not open the report", async (_name, build, origin) => {
    const enterClient = vi.fn();
    const open = vi.fn();
    withView(enterClient, build({ open }));
    await userEvent.click(screen.getByRole("button", { name: "Entrar no painel de Camila Duarte" }));
    expect(enterClient).toHaveBeenCalledTimes(1);
    expect(enterClient).toHaveBeenCalledWith({ organizationId: CAMILA, clientName: "Camila Duarte", origin });
    expect(open).not.toHaveBeenCalled();
  });

  it("in the list it is the first action, before 'Avaliar com IA'", () => {
    withView(vi.fn(), <ConsultantClientsTable clients={[client]} onEvaluate={() => {}} />);
    const row = screen.getByRole("button", { name: /Entrar no painel de/ }).closest("div");
    const buttons = within(row).getAllByRole("button");
    expect(buttons[0]).toHaveAccessibleName("Entrar no painel de Camila Duarte");
    expect(buttons[1]).toHaveAttribute("title", "Avaliar com IA");
  });

  it("clicking the card elsewhere still opens the report", async () => {
    const open = vi.fn();
    withView(vi.fn(), <ConsultantClientCard client={client} onOpenClient={open} />);
    await userEvent.click(screen.getByText("Camila Duarte"));
    expect(open).toHaveBeenCalledWith(CAMILA);
  });
});

const idle = (ms = 150) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
let server;

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  viewedClientStore.clear();
  window.localStorage.setItem("fincla_active_org_id", PERSONAL);
  window.localStorage.setItem("fincla_last_home", "consultant");
  setWidth(1280);
  server = createFakeServer();
});

describe("the shell in the client's panel (desktop)", () => {
  it("shows the band, hides Profile and the switcher, and the footer is the consultant's and inert", async () => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    const band = await screen.findByTestId("client-view-band");
    expect(band).toHaveAttribute("role", "status");
    expect(band).toHaveTextContent("Você está no painel de Camila Duarte");
    expect(band).toHaveTextContent("O que você salvar altera a conta de Camila.");
    expect(within(band).getByRole("button", { name: "Voltar aos meus clientes" })).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Perfil" })).toBeNull();
    expect(screen.queryByText("Você está em")).toBeNull();
    expect(screen.queryByText("Área do consultor")).toBeNull();
    expect(screen.getByText("CONSULTOR")).toBeInTheDocument();
    expect(screen.getByText("Otávio Consultor")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Otávio Consultor"));
    expect(app.path()).toBe("/dashboard");
    expect(screen.getByRole("button", { name: "Conta de Otávio Consultor" })).toBeDisabled();
  }, 60_000);

  it("⌘K does not offer Configurações", async () => {
    viewing(CAMILA);
    await openApp("/dashboard");
    await screen.findByTestId("client-view-band");
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    // The palette is open when its own items (not the menu's) are there.
    await screen.findByText("Metas");
    expect(screen.queryByText("Configurações")).toBeNull();
  }, 60_000);

  it("the band's button goes back to the portfolio", async () => {
    viewing(CAMILA);
    const app = await openApp("/dashboard");
    await userEvent.click(within(await screen.findByTestId("client-view-band")).getByRole("button", { name: "Voltar aos meus clientes" }));
    await waitFor(() => expect(app.path()).toBe("/consultant/clients"));
    await waitFor(() => expect(screen.queryByTestId("client-view-band")).toBeNull());
  }, 60_000);

  it("outside the client's panel there is no band and Profile is there", async () => {
    await openApp("/dashboard");
    await screen.findByRole("button", { name: "Perfil" });
    expect(screen.queryByTestId("client-view-band")).toBeNull();
    expect(screen.queryByText("CONSULTOR")).toBeNull();
  }, 60_000);

  it("when the client cannot be opened: the message, retry and the way back", async () => {
    viewing(CAMILA);
    let failing = true;
    server.override = (r) => (failing && r.url === `/organizations/${CAMILA}` ? { status: 500, data: {} } : undefined);
    const app = await openApp("/accounts");
    expect(await screen.findByText("Não foi possível abrir o painel de Camila Duarte.")).toBeInTheDocument();
    expect(screen.getByTestId("client-view-band")).toBeInTheDocument();
    const asked = () => server.requests.filter((r) => r.url === `/organizations/${CAMILA}`).length;
    const before = asked();
    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(asked()).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText(/Não foi possível abrir/)).toBeNull());

    void app;
  }, 60_000);
});

describe("the way back from the failure state", () => {
  it("'Voltar aos meus clientes' in the failure state opens the portfolio", async () => {
    viewing(CAMILA);
    server.override = (r) => (r.url === `/organizations/${CAMILA}` ? { status: 500, data: {} } : undefined);
    const app = await openApp("/accounts");
    const pending = await screen.findByTestId("client-view-pending");
    await waitFor(() => expect(pending).toHaveAttribute("data-status", "error"));
    await userEvent.click(within(pending).getByRole("button", { name: "Voltar aos meus clientes" }));
    await waitFor(() => expect(app.path()).toBe("/consultant/clients"));
  }, 60_000);
});

describe("access lost", () => {
  it("lands on the portfolio with the notice, which can be dismissed", async () => {
    viewing(CAMILA);
    server.memberships = [[PERSONAL, "owner"]];
    const app = await openApp("/dashboard");
    expect(await screen.findByText(ACCESS_LOST_MESSAGE)).toBeInTheDocument();
    expect(app.path()).toBe("/consultant/clients");
    await userEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(screen.queryByText(ACCESS_LOST_MESSAGE)).toBeNull();
  }, 60_000);
});

describe("the shell on a phone", () => {
  it("the band is the phone's, and 'Mais' has no Perfil", async () => {
    setWidth(390);
    viewing(CAMILA);
    await openApp("/dashboard");
    const band = await screen.findByTestId("client-view-band");
    expect(band).toHaveTextContent("No painel de");
    expect(band).toHaveTextContent("Camila Duarte");
    expect(within(band).getByRole("button", { name: "Voltar aos meus clientes" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByTestId("bottom-tab-bar")).getByRole("button", { name: "Mais" }));
    const items = await screen.findAllByTestId("more-item");
    expect(items.map((i) => i.textContent)).not.toContain("Perfil");
    expect(items.length).toBeGreaterThan(0);
    expect(screen.queryByText("Você está em")).toBeNull();
  }, 60_000);

  it("a long name is cut with an ellipsis and the way back never shrinks", async () => {
    setWidth(390);
    viewing(CAMILA, { clientName: "Maria Fernanda de Albuquerque Cavalcanti Montenegro Villa-Lobos" });
    await openApp("/dashboard");
    const band = await screen.findByTestId("client-view-band");
    const leave = within(band).getByRole("button", { name: "Voltar aos meus clientes" });
    expect(leave.style.flexShrink).toBe("0");
    const name = screen.getByTitle(/Villa-Lobos/);
    expect(name.style.textOverflow).toBe("ellipsis");
    expect(name.style.whiteSpace).toBe("nowrap");
  }, 60_000);
});

describe("screens locked to the viewport height (Transações on the desktop)", () => {
  it("the locked height subtracts the chrome and the band's variable, which is 0 without the band", () => {
    expect(lockedScreenHeight(DESKTOP_CHROME_HEIGHT)).toBe(`calc(100dvh - ${DESKTOP_CHROME_HEIGHT}px - var(${BAND_HEIGHT_VAR}, 0px))`);
    expect(bandHeightVar(true)).toEqual({ [BAND_HEIGHT_VAR]: `${BAND_HEIGHT_DESKTOP}px` });
    expect(bandHeightVar(false)).toEqual({ [BAND_HEIGHT_VAR]: "0px" });
    expect(BAND_HEIGHT_DESKTOP).toBe(48);
  });

  it("Transações derives its desktop height from it, and no other screen derives one from the chrome", () => {
    const src = path.resolve(__dirname, "..", "..", "..");
    const page = fs.readFileSync(path.join(src, "pages", "TransacoesPage.jsx"), "utf8");
    expect(page).toContain("height: lockedScreenHeight(DESKTOP_CHROME_HEIGHT)");
    expect(page).not.toMatch(/calc\(100dvh - \$\{DESKTOP_CHROME_HEIGHT\}px\)/);
    const users = [];
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "__tests__") walk(full); } else if (/\.jsx?$/.test(e.name) && /DESKTOP_CHROME_HEIGHT/.test(fs.readFileSync(full, "utf8"))) users.push(e.name);
    });
    walk(src);
    expect(users.sort()).toEqual(["ClientViewBand.jsx", "TransacoesPage.jsx", "mainScroll.js"]);
  });

  it("the shell root publishes the band's height on the desktop client view only", async () => {
    viewing(CAMILA);
    await openApp("/transactions");
    const band = await screen.findByTestId("client-view-band");
    expect(band.parentElement.style.getPropertyValue(BAND_HEIGHT_VAR)).toBe("48px");
    cleanup();
    window.sessionStorage.clear();
    viewedClientStore.clear();
    await openApp("/dashboard");
    await screen.findByRole("button", { name: "Perfil" });
    const root = screen.getByRole("button", { name: "Perfil" }).closest("[style*='100dvh']");
    expect(root.style.getPropertyValue(BAND_HEIGHT_VAR)).toBe("0px");
  }, 60_000);
});

describe("band and states, second review", () => {
  it("desktop: the name and the notice are separate; the name is cut first and the way back never shrinks", async () => {
    viewing(CAMILA, { clientName: "Maria Fernanda de Albuquerque Cavalcanti Montenegro Villa-Lobos" });
    await openApp("/dashboard");
    const band = await screen.findByTestId("client-view-band");
    const name = within(band).getByTitle(/Villa-Lobos/);
    expect(name).toHaveTextContent(/^Você está no painel de Maria Fernanda/);
    expect(name).not.toHaveTextContent("altera a conta");
    expect(name.style.textOverflow).toBe("ellipsis");
    expect(name.style.flexShrink).toBe("1");
    const notice = within(band).getByText(/O que você salvar altera a conta de Maria\./);
    expect(notice.style.flexShrink).toBe("0");
    expect(within(band).getByRole("button", { name: "Voltar aos meus clientes" }).style.flexShrink).toBe("0");
  }, 60_000);

  it("the failure without a known name says 'do cliente' and the focus lands on the message", async () => {
    viewing(CAMILA, { clientName: "" });
    server.override = (r) => (r.url === `/organizations/${CAMILA}` ? { status: 500, data: {} } : undefined);
    await openApp("/accounts");
    const message = await screen.findByText("Não foi possível abrir o painel do cliente.");
    await waitFor(() => expect(document.activeElement).toBe(message));
  }, 60_000);

  it("when the client opens, the focus goes to the screen's title", async () => {
    viewing(CAMILA);
    await openApp("/dashboard");
    await screen.findByTestId("client-view-band");
    await waitFor(() => {
      expect(document.activeElement?.tagName).toBe("H1");
      expect(document.activeElement.closest("[data-fincla-main-scroll]")).not.toBeNull();
    }, { timeout: 5000 });
  }, 60_000);

  it("the consultant's own subscription notice is not shown inside the client's panel", async () => {
    server.user = { ...server.user, subscription: { ...server.user.subscription, status: "active", is_entitled: true, cancel_at_period_end: true, current_period_end: new Date(Date.now() + 2 * 86_400_000).toISOString() } };
    await openApp("/dashboard");
    expect(await screen.findByText(/Você mantém o acesso até lá/)).toBeInTheDocument();
    cleanup();
    viewing(CAMILA);
    await openApp("/dashboard");
    await screen.findByTestId("client-view-band");
    await idle(300);
    expect(screen.queryByText(/Você mantém o acesso até lá/)).toBeNull();
  }, 60_000);

  it("the report header's button has the box of the other actions and no arrow", () => {
    render(<ClientViewContext.Provider value={{ enterClient: vi.fn() }}><ConsultantClientReportHeader client={client} onEvaluate={() => {}} /></ClientViewContext.Provider>);
    const enter = screen.getByRole("button", { name: "Entrar no painel de Camila Duarte" });
    const other = screen.getByRole("button", { name: /Avaliar com IA/ });
    expect(enter.textContent).toBe("Entrar no painel");
    expect(enter.querySelector("svg")).toBeNull();
    for (const prop of ["padding", "borderRadius", "fontSize", "fontWeight"]) expect(enter.style[prop]).toBe(other.style[prop]);
    expect(enter.style.border).toMatch(/^1px solid/);
  });
});

describe("Ritmo without an organization", () => {
  const inView = (isClientView) => render(
    <ClientViewContext.Provider value={{ isClientView }}><RitmoPage onNav={() => {}} organizationId={null} dataMode="live" /></ClientViewContext.Provider>,
  );
  it("offers the way to the settings on the personal account", () => {
    inView(false);
    expect(screen.getByRole("button", { name: "Ir às configurações" })).toBeInTheDocument();
  });
  it("does not in the client's panel (the Profile is not the consultant's to open)", () => {
    inView(true);
    expect(screen.getByText("Nenhuma organização ativa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ir às configurações" })).toBeNull();
  });
});
