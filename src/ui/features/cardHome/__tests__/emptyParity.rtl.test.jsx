// @vitest-environment jsdom
// Paridade do estado vazio com a prancha FinalVazio (TI.94–TI.100, TI.38, N39): texto, ordem, presença por faixa e estilos-chave (tokens).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { MOTION, RADIUS, SPACE, T } from "../../../tokens";
import { MOBILE_PAD_BOTTOM } from "../../../layouts/mainScroll.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { CardsEmptyState, EMPTY_TEXT, EMPTY_TITLE } from "../CardsEmptyState.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(() => { cleanup(); delete window.matchMedia; });

const part = (name) => document.querySelector(`[data-part="${name}"]`);
const cta = () => screen.getByRole("button", { name: /Adicionar cartão/ });
const ill = () => screen.getByRole("img");
const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const reduceMotion = () => { window.matchMedia = (q) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }); };
const px = (n) => `${n}px`;
/** O jsdom normaliza hex para rgb(): o teste compara pelo mesmo caminho. */
const probe = (hex) => { const el = document.createElement("i"); el.style.color = hex; return el.style.color; };

describe("estado vazio · ordem e presença por faixa", () => {
  it("computador: ilustração, título, texto, CTA, link dos arquivados, rótulo, 3 prévias (nesta ordem)", () => {
    render(<CardsEmptyState archivedLabel="Cartões arquivados (2) ›" onAdd={() => {}} onOpenArchived={() => {}} />);
    const order = ["illustration", "copy", "cta", "archived", "label", "previews"].map(part);
    expect(order.every(Boolean)).toBe(true);
    order.slice(1).forEach((el, i) => expect(follows(order[i], el)).toBe(true));
    expect(part("label").textContent).toBe("O QUE APARECE AQUI DEPOIS");
    expect([...part("previews").querySelectorAll("[data-preview]")].map((p) => p.dataset.preview)).toEqual(["Faturas e vencimentos", "Parcelas futuras", "Quanto cabe no limite"]);
    expect(screen.getByRole("heading", { name: EMPTY_TITLE })).toBeTruthy();
    expect(screen.getByText(EMPTY_TEXT)).toBeTruthy();
  });

  it("celular: ilustração, texto, prévias e, por último, o CTA; sem o rótulo", () => {
    render(<CardsEmptyState isMobile onAdd={() => {}} />);
    const order = ["illustration", "copy", "previews", "cta"].map(part);
    expect(order.every(Boolean)).toBe(true);
    order.slice(1).forEach((el, i) => expect(follows(order[i], el)).toBe(true));
    expect(part("label")).toBeNull();
    expect(screen.queryByText("O QUE APARECE AQUI DEPOIS")).toBeNull();
  });

  it("celular: o CTA NÃO é sticky nem fixed (nunca cobre a 3ª prévia); desce à base só pela margem (12 acima da barra), largura inteira, por último", () => {
    render(<CardsEmptyState isMobile archivedLabel="Cartões arquivados (2) ›" onAdd={() => {}} onOpenArchived={() => {}} />);
    const wrap = part("cta");
    expect(["sticky", "fixed", "absolute"]).not.toContain(wrap.style.position);
    expect(wrap.style.bottom).toBe("");
    expect(wrap.style.marginTop).toBe("auto"); // conteúdo curto: o CTA desce até a base (o vazio ocupa a altura que sobra)
    expect(wrap.style.marginBottom).toBe(px(SPACE[12] - MOBILE_PAD_BOTTOM));
    expect(wrap.style.paddingTop).toBe(px(SPACE[14])); // com conteúdo longo (margem auto = 0) ainda sobra o vão de 14 até a prévia/link de cima
    expect(cta().style.width).toBe("100%");
    expect(document.querySelector("[data-block=empty]").style.flex).toBe("1 0 auto");
    expect(wrap.parentElement.lastElementChild).toBe(wrap);
    // depois das 3 prévias e do link dos arquivados, no DOM
    expect(follows(part("previews"), wrap)).toBe(true);
    expect(follows(part("archived"), wrap)).toBe(true);
    expect(follows(part("previews"), part("archived"))).toBe(true);
  });

  it("só arquivados (T118, TI.38): o link aparece nas duas faixas, 44 de altura, TYPE.rowText em inkLight", () => {
    [false, true].forEach((isMobile) => {
      render(<CardsEmptyState isMobile={isMobile} archivedLabel="Cartões arquivados (3) ›" onAdd={() => {}} onOpenArchived={() => {}} />);
      const link = screen.getByRole("button", { name: "Cartões arquivados (3) ›" });
      expect(link.style.minHeight).toBe("44px");
      expect(link.style.color).toBe(probe(T.inkLight));
      expect(link.style.fontSize).toBe("14px");
      cleanup();
    });
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(part("archived")).toBeNull();
  });
});

describe("estado vazio · CTA (TI.98)", () => {
  it("52 de altura, pad 0 28, raio RADIUS.chip, gap 8, ícone 18, 16/600", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    const b = cta();
    expect(b.style.height).toBe("52px");
    expect(b.style.padding).toBe(`0px ${SPACE[28]}px`);
    expect(b.style.borderRadius).toBe(px(RADIUS.chip));
    expect(b.style.gap).toBe(px(8));
    expect(b.style.fontSize).toBe("16px");
    expect(b.style.fontWeight).toBe("600");
    expect(b.querySelector("svg").getAttribute("width")).toBe("18");
    expect(b.textContent).toBe("Adicionar cartão");
  });

  it("vão do texto ao CTA = 24 e a hover/foco/transição saem do CSS da tela (150 ms, translateY −1, T.pop, foco 3 afastado 3)", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(part("cta").style.marginTop).toBe(px(SPACE[24]));
    expect(part("cta").style.position).toBe("");
    expect(document.querySelector("[data-block=empty]").style.flex).toBe("");
    const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    expect(css).toMatch(/\.fincla-empty-cta:hover\{[^}]*translateY\(-1px\)/);
    expect(css).toContain(T.pop);
    expect(css).toMatch(/\.fincla-empty-cta:focus-visible\{[^}]*outline:3px solid [^;]+;[^}]*outline-offset:3px/);
    expect(cta().className).toContain("fincla-empty-cta");
    expect(cta().style.transition).toContain(`${MOTION.duration.d150}ms`);
  });

  it("reduzir movimento: o CTA não tem transição", () => {
    reduceMotion();
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(cta().style.transition).toBe("none");
  });
});

describe("estado vazio · título, texto e vãos (TI.96, TI.97)", () => {
  it("computador: título 30/700, texto 15/400 inkLight máx. 460; título 10 acima do texto; ilustração a 20 do título", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    const h = screen.getByRole("heading", { name: EMPTY_TITLE });
    expect([h.style.fontSize, h.style.fontWeight]).toEqual(["30px", "700"]);
    const p = screen.getByText(EMPTY_TEXT);
    expect([p.style.fontSize, p.style.fontWeight, p.style.maxWidth]).toEqual(["15px", "400", "460px"]);
    expect(p.style.marginTop).toBe(px(SPACE[10]));
    expect(part("copy").style.marginTop).toBe(px(SPACE[20]));
  });

  it("celular: título 24/700, texto 14; vãos de 14 entre os blocos e 8 entre título e texto", () => {
    render(<CardsEmptyState isMobile onAdd={() => {}} />);
    expect(screen.getByRole("heading", { name: EMPTY_TITLE }).style.fontSize).toBe("24px");
    expect(screen.getByText(EMPTY_TEXT).style.fontSize).toBe("14px");
    expect(screen.getByText(EMPTY_TEXT).style.marginTop).toBe(px(SPACE[8]));
    expect(part("copy").style.marginTop).toBe(px(SPACE[14]));
    expect(part("previews").style.marginTop).toBe(px(SPACE[14]));
  });

  it("computador: rótulo a 40 do CTA (TYPE.kpiLabel, inkGhost) e prévias a 10 do rótulo", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(part("label").style.marginTop).toBe(px(40)); // tokens-ok: 40 = vão da prancha
    expect(part("label").style.fontSize).toBe("12px");
    expect(part("previews").style.marginTop).toBe(px(SPACE[10]));
  });
});

describe("estado vazio · ilustração (TI.95)", () => {
  it("computador 240×190 e celular 180×136; cartão 164×104 raio 14 com degradê, bolso, aba e costura nos tokens; sombra T.pop", () => {
    const { unmount } = render(<CardsEmptyState onAdd={() => {}} />);
    expect([ill().style.width, ill().style.height]).toEqual(["240px", "190px"]);
    const card = part("illustration").querySelector("[data-art=card]");
    expect([card.style.width, card.style.height, card.style.borderRadius]).toEqual(["164px", "104px", "14px"]);
    expect(card.style.backgroundImage).toContain("linear-gradient");
    expect(card.style.backgroundImage).toContain(probe(T.darkPurple));
    expect(card.style.backgroundImage).toContain(probe(T.blueBar));
    expect(card.style.boxShadow).toBe(T.pop);
    expect(card.style.transform).toContain("rotate(-4deg)");
    const pocket = part("illustration").querySelector("[data-art=pocket]");
    expect(pocket.style.backgroundColor).toBe(probe(T.grayLight));
    expect(part("illustration").querySelector("[data-art=flap]").style.backgroundColor).toBe(probe(T.borderHov));
    const stitch = part("illustration").querySelector("[data-art=stitch]");
    expect(stitch.style.borderTop).toContain("dashed");
    expect(stitch.style.borderTop).toContain(probe(T.inkFaint));
    unmount();
    render(<CardsEmptyState isMobile onAdd={() => {}} />);
    expect([ill().style.width, ill().style.height]).toEqual(["180px", "136px"]);
  });

  it("entrada: o cartão desce 64 px girando −9° → −4° em 700 ms easeOut com atraso de 150 ms; reduzir movimento não anima", () => {
    const { unmount } = render(<CardsEmptyState onAdd={() => {}} />);
    const a = part("illustration").querySelector("[data-art=card]").style.animation;
    expect(a).toContain(`${MOTION.duration.d700}ms`);
    expect(a).toContain(MOTION.ease.easeOut);
    expect(a).toContain("150ms");
    const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    expect(css).toMatch(/translate3d\(0,-64px,0\) rotate\(-9deg\)/);
    unmount();
    reduceMotion();
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(part("illustration").querySelector("[data-art=card]").style.animation).toBe("");
  });

  it("entrada do texto e do CTA: sobe 10 px em 500 ms easeOut (texto 300 ms, CTA 380 ms, prévias 460 ms)", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    expect(part("copy").style.animation).toContain(`${MOTION.duration.d500}ms ${MOTION.ease.easeOut} 300ms`);
    expect(part("cta").style.animation).toContain("380ms");
    expect(part("label").parentElement.style.animation || part("label").style.animation).toContain("460ms");
  });
});

describe("estado vazio · prévias (TI.100)", () => {
  const prev = (label) => document.querySelector(`[data-preview="${label}"]`);

  it("computador: 3 colunas de vão 12 (máx. 720), cada card 120 de altura, pad 16, gap 10, raio card, surface + border", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    const grid = part("previews");
    expect(grid.style.display).toBe("grid");
    expect(grid.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect([grid.style.gap, grid.style.maxWidth, grid.style.width]).toEqual([px(SPACE[12]), "720px", "100%"]);
    const c = prev("Faturas e vencimentos");
    expect([c.style.height, c.style.padding, c.style.gap, c.style.borderRadius]).toEqual(["120px", px(SPACE[16]), px(SPACE[10]), px(RADIUS.card)]);
    expect(c.style.backgroundColor).toBe(probe(T.surface));
    expect(c.style.border).toContain("1px solid");
    expect(c.style.border).toContain(probe(T.border));
  });

  it("celular: uma coluna de vão 12, pad 12 14, gap 8, sem altura fixa", () => {
    render(<CardsEmptyState isMobile onAdd={() => {}} />);
    const grid = part("previews");
    expect(grid.style.gridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(grid.style.gap).toBe(px(SPACE[12]));
    const c = prev("Parcelas futuras");
    expect([c.style.padding, c.style.gap, c.style.height]).toEqual([`${SPACE[12]}px ${SPACE[14]}px`, px(SPACE[8]), ""]);
  });

  it("cada prévia tem ícone de 18 em inkMid aria-hidden antes do nome (TYPE.rowName 14/600)", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    ["Faturas e vencimentos", "Parcelas futuras", "Quanto cabe no limite"].forEach((label) => {
      const head = prev(label).firstElementChild;
      const svg = head.querySelector("svg");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("width")).toBe("18");
      expect(svg.getAttribute("stroke")).toBe(T.inkMid);
      expect(head.textContent).toBe(label);
      expect(head.querySelector("[data-name]").style.fontSize).toBe("14px");
    });
  });

  it("miniaturas: faturas = 2 barras (70% e 45%) + 2 pílulas (54×18, 38×18); parcelas = 5 colunas, a 1ª mais escura; limite = barra 55% + trilho com 40% preenchido", () => {
    render(<CardsEmptyState onAdd={() => {}} />);
    const sk = (label, kind) => [...prev(label).querySelectorAll(`[data-sk=${kind}]`)];
    expect(sk("Faturas e vencimentos", "bar").map((e) => [e.style.width, e.style.height])).toEqual([["70%", "10px"], ["45%", "10px"]]);
    expect(sk("Faturas e vencimentos", "pill").map((e) => [e.style.width, e.style.height])).toEqual([["54px", "18px"], ["38px", "18px"]]);
    const cols = sk("Parcelas futuras", "column");
    expect(cols.map((e) => e.style.height)).toEqual(["80%", "80%", "80%", "60%", "35%"]);
    expect(cols[0].style.backgroundColor).toBe(probe(T.borderHov));
    expect(cols.slice(1).map((e) => e.style.backgroundColor)).toEqual(Array(4).fill(probe(T.border)));
    expect(sk("Quanto cabe no limite", "bar").map((e) => e.style.width)).toEqual(["55%"]);
    expect(sk("Quanto cabe no limite", "track")).toHaveLength(1);
    expect(sk("Quanto cabe no limite", "fill")[0].style.width).toBe("40%");
  });
});

describe("estado vazio na tela (TI.94): só o título 'Cartões', sem '+ Adicionar cartão' no topo", () => {
  let http;
  beforeEach(() => { clearRequestMemory(); });
  afterEach(() => { http?.uninstall(); });
  const addButtons = () => screen.getAllByRole("button", { name: /Adicionar cartão/ });

  it.each([[1440, "desktop"], [390, "mobile"]])("a %i: um h1 'Cartões' e UM botão de adicionar (o do bloco central)", async (width) => {
    window.innerWidth = width;
    http = installHttp([{ match: /\/credit-cards$/, reply: () => ok([]) }, { match: /\/credit-cards\/overdue-invoices$/, reply: () => ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] }) }]);
    render(<CardHomePage organizationId="org-1" navigate={() => {}} />);
    await screen.findByText(EMPTY_TITLE);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Cartões");
    expect(addButtons()).toHaveLength(1);
    expect(part("cta").contains(addButtons()[0])).toBe(true);
    expect(screen.getByTestId("card-home-page").style.flex).toBe(width === 390 ? "1 0 auto" : "");
  });
});
