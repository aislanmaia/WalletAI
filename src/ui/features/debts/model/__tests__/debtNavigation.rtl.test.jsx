// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Landmark } from "lucide-react";

// O `App` real não está sob teste: um substituto entrega o mapa `pages` (como o `App`), um marcador por segmento de Dívidas.
vi.mock("../../../../App.jsx", async () => {
  const { Outlet } = await import("@tanstack/react-router");
  const { FinclaPageContext } = await import("../../../../routing/finclaPageContext.jsx");
  const { useLocation } = await import("@tanstack/react-router");
  const { debtRouteParams } = await import("../../../../routing/appSegments.js");
  const Marker = ({ name }) => {
    const { pathname } = useLocation();
    const { debtId, mode } = debtRouteParams(pathname);
    return <div data-testid="page" data-name={name} data-debt={debtId ?? ""} data-mode={mode ?? ""} />;
  };
  const pages = Object.fromEntries(["debts", "debtDetail"].map((name) => [name, <Marker key={name} name={name} />]));
  return { default: () => <FinclaPageContext.Provider value={{ pages }}><Outlet /></FinclaPageContext.Provider> };
});

import { finclaRouter } from "../../../../routing/finclaRouter.jsx";
import { AUTH_ROUTE_SEGMENTS, debtRouteParams, isAuthRouteSegment } from "../../../../routing/appSegments.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SIDEBAR_NAV } from "../../../../layouts/Sidebar.jsx";
import { mobileTopConfig, mobileTopMode } from "../../../../layouts/mobileRoutes.js";
import { MobileTopBar } from "../../../../layouts/MobileTopBar.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

async function open(path) {
  window.localStorage.setItem("auth_token", "token");
  const history = createMemoryHistory({ initialEntries: [path] });
  finclaRouter.update({ ...finclaRouter.options, history });
  await finclaRouter.load();
  render(<RouterProvider router={finclaRouter} />);
  await act(async () => { await finclaRouter.load(); });
}
const shown = () => screen.queryByTestId("page");
const routerSaysNotFound = () => finclaRouter.state.matches.some((m) => m.status === "notFound") || finclaRouter.state.statusCode === 404;

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("rotas de Dívidas", () => {
  it("“debts” é um segmento autenticado (destaque do menu, navTo, retorno pós-login)", () => {
    expect(AUTH_ROUTE_SEGMENTS).toContain("debts");
    expect(isAuthRouteSegment("debts")).toBe(true);
  });

  it("/debts abre a Lista", async () => {
    await open("/debts");
    expect(shown()?.dataset.name).toBe("debts");
  });

  it("/debts/$debtId abre o Detalhe com o id da rota", async () => {
    await open("/debts/0b9f6d2e-5a1c-4c7e-9f00-1234567890ab");
    expect(shown()?.dataset.name).toBe("debtDetail");
    expect(shown()?.dataset.debt).toBe("0b9f6d2e-5a1c-4c7e-9f00-1234567890ab");
  });

  it.each([["quick"], ["complete"]])("/debts/new/%s abre o cadastro dentro da rota persistente de Dívidas", async (mode) => {
    await open(`/debts/new/${mode}`);
    expect(shown()?.dataset.name).toBe("debts");
    expect(shown()?.dataset.mode).toBe(mode);
  });

  it("trocar URL entre /debts ↔ /debts/new/quick ↔ /debts/new/complete nunca desmonta a tela de trás", async () => {
    await open("/debts");
    const mountedNode = shown();
    expect(mountedNode?.dataset.mode).toBe("");
    await act(async () => { await finclaRouter.navigate({ to: "/debts/new/quick" }); });
    expect(shown()).toBe(mountedNode);
    expect(shown()?.dataset.mode).toBe("quick");
    await act(async () => { await finclaRouter.navigate({ to: "/debts/new/complete" }); });
    expect(shown()).toBe(mountedNode);
    expect(shown()?.dataset.mode).toBe("complete");
    await act(async () => { await finclaRouter.navigate({ to: "/debts" }); });
    expect(shown()).toBe(mountedNode);
    expect(shown()?.dataset.mode).toBe("");
  });

  it("debtRouteParams lê id e modo do caminho (o App repassa às páginas)", () => {
    expect(debtRouteParams("/debts")).toEqual({ debtId: null, mode: null });
    expect(debtRouteParams("/debts/d-1")).toEqual({ debtId: "d-1", mode: null });
    expect(debtRouteParams("/debts/new/quick")).toEqual({ debtId: null, mode: "quick" });
    expect(debtRouteParams("/debts/new/complete/")).toEqual({ debtId: null, mode: "complete" });
    expect(debtRouteParams("/debts/new")).toEqual({ debtId: null, mode: null });
    expect(debtRouteParams("/cards/x")).toEqual({ debtId: null, mode: null });
  });

  it("o App registra DebtsPage (com createMode) e DebtDetailPage no mapa `pages` com isMobile e organização", () => {
    const app = readFileSync(path.resolve(__dirname, "../../../../App.jsx"), "utf8");
    expect(app).toMatch(/\bdebts:\s*<DebtsPage\b[^>]*isMobile=\{isMobile\}[^>]*organizationId=\{account\.organizationId\}[^>]*createMode=\{debtRouteParams\(pathname\)\.mode\}/);
    expect(app).toMatch(/\bdebtDetail:\s*<DebtDetailPage\b[^>]*isMobile=\{isMobile\}[^>]*organizationId=\{account\.organizationId\}/);
  });

  it("/debts/new sozinho e /debts/new/<outro> não são tela (nunca viram uma dívida de id “new”)", async () => {
    for (const path of ["/debts/new", "/debts/new/other"]) {
      cleanup();
      await open(path);
      expect(shown(), path).toBeNull();
      expect(routerSaysNotFound(), path).toBe(true);
    }
  });

  it("o roteador não diferencia maiúsculas: /DEBTS e /Debts/new/quick abrem a Lista e o cadastro", async () => {
    await open("/DEBTS");
    expect(shown()?.dataset.name).toBe("debts");
    expect(routerSaysNotFound()).toBe(false);
    cleanup();
    await open("/Debts/new/quick");
    expect(shown()?.dataset.name).toBe("debts");
    expect(shown()?.dataset.mode).toBe("quick");
  });

  it("/debts/new/quick/extra não é tela", async () => {
    await open("/debts/new/quick/extra");
    expect(shown()).toBeNull();
    expect(routerSaysNotFound()).toBe(true);
  });

  it("sem sessão, /debts/new/quick também pede login (a guarda roda antes do modo)", async () => {
    window.localStorage.clear();
    const history = createMemoryHistory({ initialEntries: ["/debts/new/quick"] });
    finclaRouter.update({ ...finclaRouter.options, history });
    await act(async () => { await finclaRouter.load(); });
    render(<RouterProvider router={finclaRouter} />);
    await act(async () => { await finclaRouter.load(); });
    expect(shown()).toBeNull();
    expect(finclaRouter.state.location.pathname).not.toMatch(/^\/debts/);
    expect(routerSaysNotFound()).toBe(false);
  });

  it("sem sessão, a rota pede login (mesma guarda das outras telas autenticadas)", async () => {
    window.localStorage.clear();
    const history = createMemoryHistory({ initialEntries: ["/debts"] });
    finclaRouter.update({ ...finclaRouter.options, history });
    await act(async () => { await finclaRouter.load(); });
    render(<RouterProvider router={finclaRouter} />);
    await act(async () => { await finclaRouter.load(); });
    expect(shown()).toBeNull();
  });
});

describe("menu lateral e “Mais”", () => {
  it("“Dívidas” fica em GESTÃO, logo depois de Cartões, com um ícone que já existe (Landmark)", () => {
    const ids = SIDEBAR_NAV.map((i) => i.id ?? `§${i.sec}`);
    const gestao = ids.indexOf("§GESTÃO");
    const next = ids.indexOf("§CONFIGURAÇÕES");
    const debts = ids.indexOf("debts");
    expect(debts).toBe(ids.indexOf("cards") + 1);
    expect(debts).toBeGreaterThan(gestao);
    expect(debts).toBeLessThan(next);
    const item = SIDEBAR_NAV[debts];
    expect(item.label).toBe("Dívidas");
    expect(item.Icon).toBe(Landmark);
  });
});

describe("topo do celular", () => {
  it("/debts é tela principal “Dívidas”", () => {
    expect(mobileTopConfig("/debts")).toEqual({ kind: "main", title: "Dívidas" });
  });

  it("D-M1: o Detalhe é tela de dentro com “‹ Dívidas” e título grande (o nome vem da página)", () => {
    const config = mobileTopConfig("/debts/d-1");
    expect(config).toMatchObject({ kind: "inner", largeTitle: true, back: { label: "Dívidas", to: "/debts" } });
    expect(mobileTopMode(config)).toBe("compact");
  });

  it("o cadastro (rápido e completo) é tela de dentro que volta para a Lista", () => {
    for (const path of ["/debts/new/quick", "/debts/new/complete"]) {
      expect(mobileTopConfig(path), path).toMatchObject({ kind: "inner", back: { to: "/debts" } });
      expect(mobileTopConfig(path).largeTitle, path).toBeFalsy();
    }
  });
});

describe("<MobileTopBar> com título grande (D-M1)", () => {
  const scroller = (top = 0) => {
    const el = document.createElement("div");
    el.scrollTo = vi.fn();
    Object.defineProperty(el, "scrollTop", { value: top, writable: true, configurable: true });
    return el;
  };
  const scrollTo = (el, top) => act(() => { el.scrollTop = top; el.dispatchEvent(new Event("scroll")); });
  const config = { kind: "inner", title: "Financiamento do carro", largeTitle: true, back: { label: "Dívidas", run: () => {} } };

  it("a barra com “‹ Dívidas” está sempre lá, mas o nome só sobe para ela depois de rolar", () => {
    const el = scroller();
    render(<MobileTopBar config={config} scrollEl={el} />);
    expect(screen.getByTestId("mobile-top-bar")).toHaveAttribute("data-compact", "true");
    expect(screen.getByRole("button", { name: /Dívidas/ })).toBeInTheDocument();
    const title = screen.getByTestId("top-bar-title");
    expect(title).toHaveAttribute("aria-hidden", "true");
    expect(title.style.visibility).toBe("hidden");
    scrollTo(el, 80);
    expect(screen.getByTestId("top-bar-title")).not.toHaveAttribute("aria-hidden");
    expect(screen.getByTestId("top-bar-title").style.visibility).toBe("visible");
    scrollTo(el, 0);
    expect(screen.getByTestId("top-bar-title")).toHaveAttribute("aria-hidden", "true");
  });

  it("tela de dentro sem título grande continua com o título desde o início", () => {
    render(<MobileTopBar config={{ ...config, largeTitle: false, title: "Fatura" }} scrollEl={scroller()} />);
    expect(screen.getByTestId("top-bar-title")).not.toHaveAttribute("aria-hidden");
    expect(screen.getByText("Fatura")).toBeVisible();
  });
});

describe("<MobileTopBar> do cadastro: “‹” sem rótulo e “Cancelar” à direita (B4/B5 celular)", () => {
  const scroller = () => {
    const el = document.createElement("div");
    el.scrollTo = vi.fn();
    Object.defineProperty(el, "scrollTop", { value: 0, writable: true, configurable: true });
    return el;
  };

  it("“‹” sem rótulo tem nome acessível “Voltar” (ou o informado) e volta pelo run da página", () => {
    const back = vi.fn();
    render(<MobileTopBar config={{ kind: "inner", title: "", back: { label: "", run: back } }} scrollEl={scroller()} />);
    const button = screen.getByRole("button", { name: "Voltar" });
    expect(button.textContent).toBe("");
    fireEvent.click(button);
    expect(back).toHaveBeenCalledTimes(1);
    cleanup();
    render(<MobileTopBar config={{ kind: "inner", title: "", back: { label: "", ariaLabel: "Passo anterior", run: back } }} scrollEl={scroller()} />);
    expect(screen.getByRole("button", { name: "Passo anterior" })).toBeInTheDocument();
  });

  it("“Cancelar” à direita (TYPE.navAction 17/500), no lugar do ⋯, chama o run da ação", () => {
    const cancel = vi.fn();
    render(<MobileTopBar config={{ kind: "inner", title: "", back: { label: "", run: () => {} }, action: { label: "Cancelar", run: cancel } }} scrollEl={scroller()} menuActions={[{ key: "x", label: "X", onRun: () => {} }]} />);
    const button = screen.getByRole("button", { name: "Cancelar" });
    expect([button.style.fontSize, button.style.fontWeight]).toEqual(["17px", "500"]);
    expect(screen.queryByRole("button", { name: "Mais ações" })).toBeNull();
    fireEvent.click(button);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("ação sem run (ainda não ligada pela casca) não desenha um botão morto", () => {
    render(<MobileTopBar config={{ kind: "inner", title: "", back: { label: "", run: () => {} }, action: { label: "Cancelar", to: "/debts" } }} scrollEl={scroller()} />);
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  });

  it("telas de hoje não mudam: com rótulo, o voltar continua “‹ Cartões” e sem ação não há botão à direita", () => {
    render(<MobileTopBar config={{ kind: "inner", title: "Fatura", back: { label: "Cartões", run: () => {} } }} scrollEl={scroller()} />);
    expect(screen.getByRole("button", { name: "Cartões" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  });

  it("a rota do cadastro já pede “‹” sem rótulo e “Cancelar” que volta à Lista", () => {
    for (const path of ["/debts/new/quick", "/debts/new/complete"]) {
      const config = mobileTopConfig(path);
      expect(config.back, path).toMatchObject({ label: "", to: "/debts" });
      expect(config.action, path).toEqual({ label: "Cancelar", to: "/debts" });
    }
  });
});
