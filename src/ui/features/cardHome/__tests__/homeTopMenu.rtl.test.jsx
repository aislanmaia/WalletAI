// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { homeMenuSections } from "../HomeTopMenu.jsx";
import { CardHomePage } from "../CardHomePage.jsx";
import { NativeTopShell } from "../../../../test/nativeTopShell.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 390; window.innerHeight = 844; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const mount = (props = {}) => render(<CardHomePage organizationId="org-1" isMobile navigate={() => {}} urlCard="p1" {...props} />);
const labels = (section) => section.items.map((i) => i.label);

describe("homeMenuSections (itens do '⋯' do topo de Cartões)", () => {
  const card = { description: "Principal", last4: "4821" };
  it("dois ou mais cartões e arquivados: seção do cartão (fatura, ajustes ›) e seção Cartões, nesta ordem", () => {
    const s = homeMenuSections({ card, focus: { year: 2026, month: 11 }, activeCount: 3, archivedCount: 2 });
    expect(s.map((x) => x.title)).toEqual(["Principal ••4821", "Cartões"]);
    expect(labels(s[0])).toEqual(["Ver fatura de novembro", "Ajustes do cartão"]);
    expect(s[0].items[1].next).toBe("settings");
    expect(labels(s[1])).toEqual(["Adicionar cartão", "Ver todos os cartões (3)", "Cartões arquivados (2)"]);
  });
  it("um cartão e nenhum arquivado: só 'Adicionar cartão'; sem fatura em foco: 'Ver faturas'", () => {
    const s = homeMenuSections({ card, focus: null, activeCount: 1, archivedCount: 0 });
    expect(labels(s[0])).toEqual(["Ver faturas", "Ajustes do cartão"]);
    expect(labels(s[1])).toEqual(["Adicionar cartão"]);
  });
  it("sem cartão (vazio): sem menu", () => {
    expect(homeMenuSections({ card: null, focus: null, activeCount: 0, archivedCount: 0 })).toBeNull();
  });
});

describe("celular: '⋯' no topo da tela inicial", () => {
  it("botão de 44 'Mais ações de Cartões' ao lado do título; o card da fatura não tem mais '⋯'", async () => {
    http = installHttp(massRoutes());
    mount();
    const btn = await screen.findByRole("button", { name: "Mais ações de Cartões" });
    expect(btn.style.width).toBe("44px");
    expect(btn.style.height).toBe("44px");
    await screen.findByLabelText("Carteira com 3 cartões");
    expect(screen.queryByLabelText(/^Ajustes do cartão/)).toBeNull();
  });

  it("abre com as seções na ordem; 'Ver fatura de novembro' navega à fatura em foco", async () => {
    const navigate = vi.fn();
    http = installHttp(massRoutes({ cards: ok([principal, loja, { ...travel, archived_at: "2026-10-01T00:00:00" }]) }));
    mount({ navigate });
    await screen.findByLabelText("Carteira com 2 cartões");
    await waitFor(() => expect(screen.getByLabelText("Fatura do cartão em foco").textContent).toContain("Fatura de novembro"));
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de Cartões" }));
    const menu = await screen.findByRole("menu");
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent.replace("›", ""))).toEqual([
      "Ver fatura de novembro", "Ajustes do cartão", "Adicionar cartão", "Ver todos os cartões (2)", "Cartões arquivados (1)",
    ]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Ver fatura de novembro" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/cards/p1/invoices/2026/11", search: undefined });
  });

  it("'Ajustes do cartão ›' abre a folha AJ.01 do cartão em foco", async () => {
    http = installHttp(massRoutes());
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações de Cartões" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Ajustes do cartão/ }));
    const sheet = await screen.findByRole("dialog", { name: "Ajustes do cartão Principal ••4821" });
    expect(within(sheet).getByText("Editar cartão")).toBeTruthy();
  });

  it("'Adicionar cartão' abre a janela de criação", async () => {
    http = installHttp(massRoutes());
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações de Cartões" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Adicionar cartão" }));
    expect(await screen.findByRole("dialog", { name: "Adicionar cartão" })).toBeTruthy();
  });

  it("sem cartão nenhum: sem '⋯'", async () => {
    http = installHttp(massRoutes({ cards: ok([]) }));
    mount();
    await screen.findByRole("heading", { level: 1, name: "Cartões" });
    await waitFor(() => expect(document.body.textContent).toMatch(/Adicionar cartão/));
    expect(screen.queryByRole("button", { name: "Mais ações de Cartões" })).toBeNull();
  });
});

describe("entrar na fatura pelo cabeçalho do card (celular e computador)", () => {
  it("celular: o cabeçalho é uma linha tocável de 44 com '›' que abre a fatura em foco, sem sublinhado", async () => {
    const navigate = vi.fn();
    http = installHttp(massRoutes());
    mount({ navigate });
    await screen.findByLabelText("Carteira com 3 cartões");
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    const row = await within(focused).findByRole("button", { name: "Abrir a fatura de novembro" });
    expect(Number.parseInt(row.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(row.textContent).toContain("Fatura de novembro");
    expect(row.textContent).toContain("›");
    expect(row.style.textDecoration).toBe("none");
    fireEvent.click(row);
    expect(navigate).toHaveBeenCalledWith({ to: "/cards/p1/invoices/2026/11", search: undefined });
  });

  it("computador: o nome do cartão abre a fatura; o '⋯' continua e abre 'Ajustes do cartão'", async () => {
    const navigate = vi.fn();
    window.innerWidth = 1440;
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" navigate={navigate} urlCard="p1" />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    const row = await within(focused).findByRole("button", { name: "Abrir a fatura de Principal ••4821" });
    fireEvent.click(row);
    expect(navigate).toHaveBeenCalledWith({ to: "/cards/p1/invoices/2026/11", search: undefined });
    expect(within(focused).getByLabelText("Ajustes do cartão Principal")).toBeTruthy();
  });
});

describe("barra compacta do topo (ao rolar): o MESMO menu do título grande", () => {
  // Estrutura do menu aberto: véu (fundo da camada de toque), cabeçalhos de seção, itens (altura mínima e borda de cima) e separador.
  const structure = (menu) => {
    return {
      veil: (screen.getByTestId("anchored-menu-backdrop").getAttribute("style") ?? "").includes("rgba(15, 15, 13, 0.35)"),
      width: menu.parentElement.style.width || menu.style.width,
      sections: [...menu.querySelectorAll('[role="group"] > div:first-child')].map((e) => e.textContent),
      items: [...menu.querySelectorAll('[role="menuitem"]')].map((e) => [e.textContent.replace("›", ""), e.style.minHeight, e.style.borderTop]),
      separators: menu.querySelectorAll('[role="separator"]').length,
    };
  };
  const cards = [principal, loja, { ...travel, archived_at: "2026-10-01T00:00:00" }];

  it("os dois '⋯' abrem a mesma estrutura (seções, itens, altura, bordas, separador) e ambos têm véu", async () => {
    http = installHttp(massRoutes({ cards: ok(cards) }));
    render(<NativeTopShell config={{ kind: "main", title: "Cartões" }} goTo={() => {}}><CardHomePage organizationId="org-1" isMobile navigate={() => {}} urlCard="p1" /></NativeTopShell>);
    await screen.findByLabelText("Carteira com 2 cartões");
    const bar = screen.getByTestId("mobile-top-bar");
    await waitFor(() => expect(within(bar).getByLabelText("Mais ações de Cartões")).toBeTruthy());
    const titleBtn = screen.getAllByLabelText("Mais ações de Cartões").find((b) => !bar.contains(b));

    fireEvent.click(titleBtn);
    const fromTitle = structure(await screen.findByRole("menu"));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    fireEvent.click(within(bar).getByLabelText("Mais ações de Cartões"));
    const fromBar = structure(await screen.findByRole("menu"));

    expect(fromBar).toEqual(fromTitle);
    expect(fromBar.veil).toBe(true);
    expect(fromBar.sections).toEqual(["Principal ••4821", "Cartões"]);
    expect(fromBar.items.map((i) => i[0])).toEqual(["Ver fatura de novembro", "Ajustes do cartão", "Adicionar cartão", "Ver todos os cartões (2)", "Cartões arquivados (1)"]);
    expect(fromBar.items.every(([, h, b]) => h === "45px" && b.includes("1px"))).toBe(true);
    expect(fromBar.separators).toBe(1);
  });

  it("'Ajustes do cartão ›' da barra compacta abre a folha AJ.01", async () => {
    http = installHttp(massRoutes({ cards: ok(cards) }));
    render(<NativeTopShell config={{ kind: "main", title: "Cartões" }} goTo={() => {}}><CardHomePage organizationId="org-1" isMobile navigate={() => {}} urlCard="p1" /></NativeTopShell>);
    await screen.findByLabelText("Carteira com 2 cartões");
    const bar = screen.getByTestId("mobile-top-bar");
    await waitFor(() => expect(within(bar).getByLabelText("Mais ações de Cartões")).toBeTruthy());
    fireEvent.click(within(bar).getByLabelText("Mais ações de Cartões"));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Ajustes do cartão/ }));
    expect(await screen.findByRole("dialog", { name: "Ajustes do cartão Principal ••4821" })).toBeTruthy();
  });
});

describe("cabeçalho da fatura no celular: título inteiro, etiqueta ao lado ou na linha de baixo", () => {
  let rowWidth;
  beforeEach(() => { globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() { this.cb([{ contentRect: { width: rowWidth } }]); } disconnect() {} }; });
  afterEach(() => { delete globalThis.ResizeObserver; });
  const head = async (width) => {
    rowWidth = width;
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" isMobile navigate={() => {}} urlCard="p1" />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    return (await within(focused).findByRole("button", { name: "Abrir a fatura de novembro" })).querySelector("[data-pill-place]");
  };
  it("linha larga: etiqueta ao lado do título", async () => {
    const h = await head(900);
    expect(h.dataset.pillPlace).toBe("beside");
  });
  it("linha estreita: etiqueta na linha de baixo, título inteiro e sem reticências", async () => {
    const h = await head(90);
    expect(h.dataset.pillPlace).toBe("below");
    const title = h.querySelector("h2");
    expect(title.textContent).toBe("Fatura de novembro");
    expect(title.style.textOverflow).toBe("");
    expect(title.style.overflow).toBe("");
    expect(h.lastElementChild.dataset.status).toBeTruthy(); // a etiqueta é o último filho, abaixo do título
    expect(h.style.alignItems).toBe("flex-start");
  });
});
