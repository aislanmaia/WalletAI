// @vitest-environment jsdom
import React from "react";
import { cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { SegmentedBar } from "../SegmentedBar.jsx";

afterEach(cleanup);

// Gabarito da SPEC (CP.07): Parcelas 764,07 · Assinaturas 238,10 · Plano anual 199,00.
const PARTS = [
  { key: "inst", label: "Parcelas", amount: "764.07", color: "#7C3AED" },
  { key: "subs", label: "Assinaturas", amount: "238.10", color: "#14B8A6" },
  { key: "plan", label: "Plano anual", amount: "199.00", color: "#99F6E4" },
  { key: "other", label: "Outras compras", amount: "0", color: "#6B7280" },
];
const segments = (container) => [...container.querySelectorAll("[data-segment]")];

describe("SegmentedBar", () => {
  it("a parte zero some da barra e da legenda; as outras ficam na ordem recebida", () => {
    const { container } = render(<SegmentedBar parts={PARTS} currency="BRL" />);
    expect(segments(container).map((s) => s.dataset.segment)).toEqual(["inst", "subs", "plan"]);
    expect(screen.queryByText("Outras compras")).toBeNull();
  });

  it("largura de cada trecho = valor (flex: valor), na mesma moeda", () => {
    const { container } = render(<SegmentedBar parts={PARTS} currency="BRL" />);
    expect(segments(container).map((s) => s.style.flexGrow)).toEqual(["764.07", "238.1", "199"]);
  });

  it("legenda: cor · nome · valor, na ordem, com o valor na moeda do cartão", () => {
    render(<SegmentedBar parts={PARTS} currency="BRL" />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent.replace(/\s/g, " "));
    expect(items).toEqual(["Parcelas R$ 764,07", "Assinaturas R$ 238,10", "Plano anual R$ 199,00"].map((t) => t.replace(/\s/g, " ")));
    const swatch = screen.getAllByRole("listitem")[0].querySelector("[data-swatch]");
    expect([swatch.style.backgroundColor, swatch.style.width, swatch.style.borderRadius]).toEqual(["rgb(124, 58, 237)", "10px", "2px"]);
  });

  it("altura padrão BAR_H.split 12; `height` troca (ex.: 8 em Compromissos)", () => {
    const { container, rerender } = render(<SegmentedBar parts={PARTS} currency="BRL" />);
    const bar = () => container.querySelector("[data-bar]");
    expect([bar().style.height, bar().style.borderRadius]).toEqual(["12px", "999px"]);
    rerender(<SegmentedBar parts={PARTS} currency="BRL" height={8} />);
    expect(bar().style.height).toBe("8px");
  });

  it("duas moedas = duas barras, cada uma com a legenda e a proporção só da sua moeda (nunca somadas)", () => {
    const parts = [
      { key: "a", label: "Loja", amount: "300", color: "#F59E0B", currency: "BRL" },
      { key: "b", label: "Travel", amount: "100", color: "#3B82F6", currency: "USD" },
      { key: "c", label: "Principal", amount: "100", color: "#8B5CF6", currency: "BRL" },
    ];
    const { container } = render(<SegmentedBar parts={parts} />);
    const bars = [...container.querySelectorAll("[data-bar-currency]")];
    expect(bars.map((b) => b.dataset.barCurrency)).toEqual(["BRL", "USD"]);
    expect([...bars[0].querySelectorAll("[data-segment]")].map((s) => [s.dataset.segment, s.style.flexGrow])).toEqual([["a", "300"], ["c", "100"]]);
    expect([...bars[1].querySelectorAll("[data-segment]")].map((s) => s.dataset.segment)).toEqual(["b"]);
    const groups = screen.getAllByRole("list");
    expect(within(groups[1]).getByText(/US\$/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*500/)).toBeNull();
  });

  it("sem moeda conhecida o valor é — (nunca BRL suposto)", () => {
    render(<SegmentedBar parts={[{ key: "a", label: "Loja", amount: "10", color: "#F59E0B" }]} />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Loja —");
  });

  it("valor ausente (null) aparece como — na legenda e não desenha trecho", () => {
    const { container } = render(<SegmentedBar parts={[{ key: "a", label: "A", amount: null, color: "#F59E0B" }, { key: "b", label: "B", amount: "5", color: "#3B82F6" }]} currency="BRL" />);
    expect(segments(container).map((s) => s.dataset.segment)).toEqual(["b"]);
    expect(screen.getByText("A").parentElement).toHaveTextContent("A —");
  });

  it("tudo zero: nenhuma barra (não desenha trilho vazio enganoso)", () => {
    const { container } = render(<SegmentedBar parts={[{ key: "a", label: "A", amount: "0", color: "#F59E0B" }]} currency="BRL" />);
    expect(container.querySelector("[data-bar]")).toBeNull();
  });

  it("cor nula usa T.categoryNeutral", () => {
    const { container } = render(<SegmentedBar parts={[{ key: "a", label: "A", amount: "5", color: null }]} currency="BRL" />);
    expect(segments(container)[0].style.backgroundColor).toBe("rgb(107, 114, 128)");
  });

  it("nota da legenda (situação/data) aparece, e `danger` pinta T.redDeep", () => {
    render(<SegmentedBar parts={[{ key: "a", label: "Loja", amount: "315.76", color: "#F59E0B", note: "vencida", noteTone: "danger" }, { key: "b", label: "Travel", amount: "1165.18", color: "#3B82F6", note: "02/12" }]} currency="BRL" />);
    expect(screen.getByText("vencida").style.color).toBe("rgb(185, 28, 28)");
    expect(screen.getByText("02/12").style.color).toBe("rgb(75, 85, 99)");
  });

  it("onPartPress: trecho e item da legenda são botões que devolvem a chave", async () => {
    const onPartPress = vi.fn();
    const { container } = render(<SegmentedBar parts={PARTS} currency="BRL" onPartPress={onPartPress} />);
    await userEvent.click(container.querySelector("[data-segment='subs']"));
    await userEvent.click(within(screen.getAllByRole("listitem")[2]).getByRole("button"));
    expect(onPartPress.mock.calls.map((c) => c[0])).toEqual(["subs", "plan"]);
  });

  it("sem onPartPress não há botões", () => {
    render(<SegmentedBar parts={PARTS} currency="BRL" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

const CARDS = [
  { key: "loja", label: "Loja", amount: "315.76", color: "#D97706", note: "vencida", noteTone: "danger" },
  { key: "travel", label: "Travel", amount: "1165.18", color: "#2563EB", note: "02/12" },
];
describe("SegmentedBar: variantes, nome acessível, hover, celular", () => {
  it("home: barra 12 com vão 2; distância barra→legenda 10", () => {
    const { container } = render(<SegmentedBar parts={CARDS} currency="BRL" />);
    const bar = container.querySelector("[data-bar]");
    expect([bar.style.height, bar.style.gap]).toEqual(["12px", "2px"]);
    expect(bar.parentElement.style.gap).toBe("10px");
  });
  it("compact: barra 8 sem vão, grade repeat(3,1fr), nome 12 T.inkLight, valor 14/600 embaixo, quadradinho 8", () => {
    const { container } = render(<SegmentedBar parts={PARTS.slice(0, 3)} currency="BRL" variant="compact" />);
    const bar = container.querySelector("[data-bar]");
    expect([bar.style.height, bar.style.gap]).toEqual(["8px", ""]);
    expect(screen.getByRole("list").style.gridTemplateColumns).toBe("repeat(3, 1fr)");
    const name = screen.getByText("Parcelas");
    expect([name.style.fontSize, name.style.color]).toEqual(["12px", "rgb(75, 85, 99)"]);
    const value = screen.getByText("R$ 764,07");
    expect([value.style.fontSize, value.style.fontWeight]).toEqual(["14px", "600"]);
    expect(value.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(screen.getAllByRole("listitem")[0].querySelector("[data-swatch]").style.width).toBe("8px");
  });
  it("home: legenda com nome 13/400, valor 13/600; nota vencida 13/600 T.redDeep; data 12 T.inkLight", () => {
    render(<SegmentedBar parts={CARDS} currency="BRL" />);
    const venc = screen.getByText("vencida");
    expect([venc.style.fontSize, venc.style.fontWeight, venc.style.color]).toEqual(["13px", "600", "rgb(185, 28, 28)"]);
    const date = screen.getByText("02/12");
    expect([date.style.fontSize, date.style.fontWeight, date.style.color]).toEqual(["12px", "400", "rgb(75, 85, 99)"]);
  });
  it("nome acessível do item e do trecho inclui a nota: \"Loja, R$ 315,76, vencida\"", () => {
    const { container } = render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const sp = (t) => t.replace(/\u00a0/g, " ");
    expect(screen.getAllByRole("button").map((b) => sp(b.getAttribute("aria-label")))).toEqual(["Loja, R$ 315,76, vencida", "Travel, R$ 1.165,18, 02/12", "Loja, R$ 315,76, vencida", "Travel, R$ 1.165,18, 02/12"]);
    expect(container.querySelector("[data-segment='travel']")).toBe(screen.getAllByRole("button")[1]);
  });
  it("a barra é um grupo com nome (ariaLabel)", () => {
    render(<SegmentedBar parts={CARDS} currency="BRL" ariaLabel="Divisão por cartão" onPartPress={() => {}} />);
    expect(screen.getByRole("group", { name: "Divisão por cartão" })).toBeInTheDocument();
  });
  it("hover no item pinta T.surfaceHov e nunca sublinha; sem onPartPress não pinta", () => {
    const { rerender } = render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const item = screen.getAllByRole("button", { name: /Loja/ })[1];
    const value = within(item).getByText("R$ 315,76");
    expect(item.style.background).toBe("transparent");
    fireEvent.mouseEnter(item);
    expect(item.style.backgroundColor).toBe("rgb(249, 250, 251)");
    expect(value.style.textDecoration).toBe("");
    expect(item.style.textDecoration).toBe("");
    fireEvent.mouseLeave(item);
    expect(item.style.background).toBe("transparent");
    rerender(<SegmentedBar parts={CARDS} currency="BRL" />);
    const plain = screen.getByText("R$ 315,76");
    fireEvent.mouseEnter(plain.parentElement);
    expect(plain.parentElement.style.background).toBe("transparent");
    expect(plain.style.textDecoration).toBe("");
  });
  it("item clicável termina em › (decorativo); item sem onPartPress não tem seta", () => {
    const { rerender } = render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const items = screen.getAllByRole("listitem");
    for (const li of items) {
      const chevron = li.querySelector("[data-chevron]");
      expect(chevron).toHaveTextContent("›");
      expect(chevron).toHaveAttribute("aria-hidden", "true");
      expect(li.querySelector("button").lastElementChild).toBe(chevron);
    }
    rerender(<SegmentedBar parts={CARDS} currency="BRL" />);
    expect(document.querySelector("[data-chevron]")).toBeNull();
  });
  it("legendColumns fixa as colunas da legenda (2 no celular), em qualquer variante", () => {
    const parts = [...PARTS.slice(0, 3), { key: "x", label: "X", amount: "5", color: "#14B8A6" }];
    const { rerender } = render(<SegmentedBar parts={parts} currency="BRL" legendColumns={2} />);
    expect(screen.getByRole("list").style.gridTemplateColumns).toBe("repeat(2, 1fr)");
    rerender(<SegmentedBar parts={parts.slice(0, 3)} currency="BRL" variant="compact" legendColumns={2} />);
    expect(screen.getByRole("list").style.gridTemplateColumns).toBe("repeat(2, 1fr)");
  });
  it("legendSize=large (TI.12): nome 14/400 e valor 14/600", () => {
    render(<SegmentedBar parts={CARDS} currency="BRL" legendSize="large" />);
    expect([screen.getByText("Loja").style.fontSize, screen.getByText("Loja").style.fontWeight]).toEqual(["14px", "400"]);
    expect([screen.getByText("R$ 315,76").style.fontSize, screen.getByText("R$ 315,76").style.fontWeight]).toEqual(["14px", "600"]);
  });
  it("celular: itens da legenda têm alvo de 44 e os trechos não são botões nem focáveis", () => {
    const onPartPress = vi.fn();
    const { container } = render(<SegmentedBar parts={CARDS} currency="BRL" isMobile onPartPress={onPartPress} />);
    expect(screen.getAllByRole("button").map((b) => b.style.minHeight)).toEqual(["44px", "44px"]);
    expect(container.querySelector("[data-bar]").querySelector("button, [tabindex]")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
  it("computador: trecho é botão e o item da legenda não ganha altura de 44", () => {
    render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(screen.getAllByRole("listitem")[0].querySelector("button").style.minHeight).toBe("");
  });
});

let focusVisibleAnswer = true;
const realMatches = Element.prototype.matches;
beforeAll(() => {
  Element.prototype.matches = function matches(selector) {
    return selector === ":focus-visible" ? focusVisibleAnswer : realMatches.call(this, selector);
  };
});
afterAll(() => { Element.prototype.matches = realMatches; });
const pointer = (type, el) => {
  const ev = createEvent[type](el);
  Object.defineProperty(ev, "pointerType", { value: "mouse" });
  fireEvent(el, ev);
};

describe("SegmentedBar: colunas da legenda compacta e foco/pressionado", () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, label: `P${i}`, amount: String(10 + i), color: "#7C3AED" }));
  it.each([[1, "repeat(1, 1fr)"], [2, "repeat(2, 1fr)"], [3, "repeat(3, 1fr)"], [4, "repeat(2, 1fr)"]])("compacta com %i parte(s): colunas %s (4 → 2×2)", (n, cols) => {
    render(<SegmentedBar parts={mk(n)} currency="BRL" variant="compact" />);
    expect(screen.getByRole("list").style.gridTemplateColumns).toBe(cols);
  });
  it("a parte zero não conta para as colunas", () => {
    render(<SegmentedBar parts={[...mk(3), { key: "z", label: "Z", amount: "0", color: "#000000" }]} currency="BRL" variant="compact" />);
    expect(screen.getByRole("list").style.gridTemplateColumns).toBe("repeat(3, 1fr)");
  });
  it.each(["item", "segmento"])("%s que é botão: anel 2px T.blue offset 2 só por teclado e pressionado .82", (kind) => {
    const { container } = render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const el = kind === "item" ? screen.getAllByRole("listitem")[0].querySelector("button") : container.querySelector("[data-segment='loja']");
    focusVisibleAnswer = false;
    el.focus();
    expect(el.style.outline).toBe("");
    el.blur();
    focusVisibleAnswer = true;
    el.focus();
    expect([el.style.outline, el.style.outlineOffset]).toEqual(["2px solid #2563EB", "2px"]);
    el.blur();
    expect(el.style.outline).toBe("");
    pointer("pointerDown", el);
    expect(el.style.opacity).toBe("0.82");
    pointer("pointerUp", el);
    expect(el.style.opacity).toBe("1");
  });
});

describe("SegmentedBar: legenda logo abaixo, parte ausente, uma parte só, sem listras", () => {
  const sp = (t) => t.replace(/\u00a0/g, " ");
  it("a legenda vem logo abaixo da barra (mesmo bloco, barra primeiro) com cor · nome · valor de cada parte", () => {
    const { container } = render(<SegmentedBar parts={PARTS.slice(0, 3)} currency="BRL" />);
    const bar = container.querySelector("[data-bar]");
    expect(bar.nextElementSibling).toBe(screen.getByRole("list"));
    const first = screen.getAllByRole("listitem")[0];
    const kids = [...first.firstElementChild.childNodes].map((n) => (n.nodeType === 1 ? (n.hasAttribute("data-swatch") ? "swatch" : sp(n.textContent)) : null)).filter(Boolean);
    expect(kids).toEqual(["swatch", "Parcelas", "R$ 764,07"]);
  });
  it("parte ausente (null) fica na legenda com — e fora da barra; parte zero some dos dois", () => {
    const parts = [
      { key: "a", label: "Renda fixa", amount: "100", color: "#2563EB" },
      { key: "b", label: "Cripto", amount: null, color: "#D97706" },
      { key: "c", label: "Outros", amount: "0", color: "#DB2777" },
    ];
    const { container } = render(<SegmentedBar parts={parts} currency="BRL" />);
    expect([...container.querySelectorAll("[data-segment]")].map((s) => s.dataset.segment)).toEqual(["a"]);
    expect(screen.getAllByRole("listitem").map((li) => sp(li.textContent))).toEqual(["Renda fixa R$ 100,00", "Cripto —"]);
  });
  it("uma parte só: um trecho que ocupa a barra inteira e uma linha de legenda", () => {
    const { container } = render(<SegmentedBar parts={[{ key: "a", label: "Renda fixa", amount: "250.5", color: "#2563EB" }]} currency="BRL" />);
    const segs = [...container.querySelectorAll("[data-segment]")];
    expect(segs).toHaveLength(1);
    expect(segs[0].style.flexGrow).toBe("250.5");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
  it("sem listras: o trecho é cor sólida (nada de gradiente nem imagem de fundo)", () => {
    const { container } = render(<SegmentedBar parts={PARTS.slice(0, 3)} currency="BRL" />);
    for (const seg of container.querySelectorAll("[data-segment]")) {
      expect(seg.style.backgroundImage).not.toMatch(/gradient|url/);
      expect(seg.style.background).not.toMatch(/gradient/);
    }
  });
});

describe("SegmentedBar: toque e alinhamento do item clicável", () => {
  const realMatchMedia = window.matchMedia;
  const setHover = (matches) => { window.matchMedia = (q) => ({ matches: q === "(hover: hover)" ? matches : false, media: q, addEventListener() {}, removeEventListener() {} }); };
  afterEach(() => { window.matchMedia = realMatchMedia; });

  it("aparelho sem hover (toque): o fundo de hover não pinta", () => {
    setHover(false);
    render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const item = screen.getAllByRole("button", { name: /Loja/ })[1];
    fireEvent.mouseEnter(item);
    expect(item.style.background).toBe("transparent");
  });

  it("aparelho com hover: pinta T.surfaceHov", () => {
    setHover(true);
    render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const item = screen.getAllByRole("button", { name: /Loja/ })[1];
    fireEvent.mouseEnter(item);
    expect(item.style.backgroundColor).toBe("rgb(249, 250, 251)");
  });

  it("celular (isMobile) nunca pinta o hover", () => {
    setHover(true);
    render(<SegmentedBar parts={CARDS} currency="BRL" isMobile onPartPress={() => {}} />);
    const item = screen.getAllByRole("button")[0];
    fireEvent.mouseEnter(item);
    expect(item.style.background).toBe("transparent");
  });

  it("o padding do item clicável é compensado: o quadradinho continua alinhado à borda esquerda da barra", () => {
    render(<SegmentedBar parts={CARDS} currency="BRL" onPartPress={() => {}} />);
    const item = screen.getAllByRole("listitem")[0].querySelector("button");
    expect(parseFloat(item.style.marginLeft)).toBe(-parseFloat(item.style.paddingLeft));
  });
});
