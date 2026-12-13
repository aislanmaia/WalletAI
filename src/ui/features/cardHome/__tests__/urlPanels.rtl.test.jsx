// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { finclaRootSearchSchema } from "../../../routing/finclaRootSearchSchema.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
import { ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

// Ids públicos em UUID: o schema do endereço descarta `?card=` e `?panel_card=` que não forem UUID.
const UUID = { p1: "11111111-1111-4111-8111-111111111111", p2: "22222222-2222-4222-8222-222222222222", p3: "33333333-3333-4333-8333-333333333333" };
const uuidRoutes = () => massRoutes({ cards: ok([{ ...principal, public_id: UUID.p1 }, { ...loja, public_id: UUID.p2 }, { ...travel, public_id: UUID.p3 }]) });
let http; let router; let history;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 390; window.innerHeight = 844; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

async function mount(initial = "/cards") {
  const root = createRootRoute({ validateSearch: (raw) => finclaRootSearchSchema.parse(raw ?? {}) });
  const cards = createRoute({ getParentRoute: () => root, path: "/cards", component: () => <CardHomePage organizationId="org-1" isMobile /> });
  const other = createRoute({ getParentRoute: () => root, path: "/other", component: () => <div data-testid="other">outra tela</div> });
  history = createMemoryHistory({ initialEntries: [initial] });
  router = createRouter({ routeTree: root.addChildren([cards, other]), history });
  await router.load();
  render(<RouterProvider router={router} />);
  await act(async () => { await router.load(); });
}
const back = () => act(async () => { history.back(); await new Promise((r) => setTimeout(r, 0)); });
const panel = () => router.state.location.search.panel ?? null;
const line = async () => (await screen.findByTestId("payable-line-total")).closest("button");
const showcaseOpen = () => screen.queryByRole("dialog", { name: "Seus 3 cartões" });
const openShowcase = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Mais ações de Cartões" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Ver todos os cartões (3)" }));
  await screen.findByRole("dialog", { name: "Seus 3 cartões" });
};

describe("janelas da tela inicial no endereço (OWNER-0412D)", () => {
  it("vitrine: abre com ?panel=showcase; ir a outra tela e voltar a reabre; voltar de novo a fecha", async () => {
    http = installHttp(uuidRoutes());
    await mount();
    await line();
    await openShowcase();
    expect(panel()).toBe("showcase");
    await act(async () => { await router.navigate({ to: "/other" }); });
    expect(screen.queryByTestId("other")).not.toBeNull();
    await back();
    await screen.findByRole("dialog", { name: "Seus 3 cartões" });
    expect(panel()).toBe("showcase");
    await back();
    await waitFor(() => expect(showcaseOpen()).toBeNull());
    expect(screen.queryByTestId("other")).toBeNull();
    expect(screen.queryByTestId("card-home-page")).not.toBeNull();
  });

  it("escolher na vitrine traz o cartão para a frente e fecha; voltar depois NÃO reabre a vitrine", async () => {
    http = installHttp(uuidRoutes());
    await mount();
    await line();
    const frontBefore = screen.getByTestId("card-home-page").dataset.front;
    expect(history.canGoBack()).toBe(false);
    await openShowcase();
    expect(history.canGoBack()).toBe(true);
    const other = [...document.querySelectorAll("[data-showcase-card]")].find((b) => b.dataset.front !== "true" && b.dataset.showcaseCard !== frontBefore);
    fireEvent.click(other);
    await waitFor(() => expect(showcaseOpen()).toBeNull(), { timeout: 3000 });
    await waitFor(() => expect(screen.getByTestId("card-home-page").dataset.front).toBe(other.dataset.showcaseCard));
    expect(panel()).toBeNull();
    expect(history.canGoBack()).toBe(false); // a vitrine saiu do histórico (voltar), não ficou um passo com ela fechada
    expect(history.location.search).toMatch(/card=[0-9a-f-]{36}/); // o cartão escolhido ficou no ?card= da tela, não num passo da vitrine que o voltar desfaz
    await back();
    expect(showcaseOpen()).toBeNull();
    expect(panel()).toBeNull();
  });

  it("aberta por link colado (?panel=showcase): Esc fecha sem sair da página", async () => {
    http = installHttp(uuidRoutes());
    await mount("/cards?panel=showcase");
    const dlg = await screen.findByRole("dialog", { name: "Seus 3 cartões" });
    const len = history.length;
    fireEvent.keyDown(dlg, { key: "Escape" });
    await waitFor(() => expect(showcaseOpen()).toBeNull(), { timeout: 3000 });
    expect(history.length).toBe(len);
    expect(screen.queryByTestId("card-home-page")).not.toBeNull();
  });

  it("folha 'A pagar': ?panel=payable; um item que leva a outra tela empurra, e o voltar reabre a folha", async () => {
    http = installHttp(uuidRoutes());
    await mount();
    fireEvent.click(await line());
    const sheet = await screen.findByRole("dialog");
    expect(panel()).toBe("payable");
    expect(within(sheet).getByRole("button", { name: /Comprometido em parcelas/ })).toBeTruthy();
    await act(async () => { await router.navigate({ to: "/other" }); });
    await back();
    await screen.findByRole("dialog");
    expect(panel()).toBe("payable");
    await back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("valor desconhecido na URL: a tela abre normal, sem janela", async () => {
    http = installHttp(uuidRoutes());
    await mount("/cards?panel=banana");
    await line();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("janela de OUTRO cartão (Editar limite vindo de um aviso) guarda o cartão no endereço: ?panel_card= abre o diálogo daquele cartão", async () => {
    http = installHttp(uuidRoutes());
    await mount(`/cards?panel=edit-limit&panel_card=${UUID.p3}`);
    const dlg = await screen.findByRole("dialog");
    expect(within(dlg).getByDisplayValue("Travel")).toBeTruthy();
    expect(panel()).toBe("edit-limit");
  });

  it("?panel_card= de um cartão que não existe mais: abre a tela normal e limpa o endereço (replace)", async () => {
    http = installHttp(uuidRoutes());
    await mount("/cards?panel=edit-limit&panel_card=99999999-9999-4999-8999-999999999999");
    await line();
    await waitFor(() => expect(panel()).toBeNull());
    expect(router.state.location.search.panel_card).toBeUndefined();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
