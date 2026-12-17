// @vitest-environment jsdom
import React from "react";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { SwipeRow } from "../SwipeRow.jsx";
import { useSwipeActions } from "../../features/transactions/useSwipeActions.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const touch = (x, y = 0) => ({ touches: [{ clientX: x, clientY: y }] });
const swipeLeft = (el) => {
  fireEvent.touchStart(el, touch(200));
  fireEvent.touchMove(el, touch(120));
  fireEvent.touchEnd(el);
};
const content = () => screen.getByTestId("swipe-row-content");

function Row({ onEdit = () => {}, onDelete = () => {} }) {
  return (
    <SwipeRow actions={[{ label: "Editar", onRun: onEdit }, { label: "Excluir", tone: "danger", onRun: onDelete }]}>
      <div>Mercado · R$ 71,82</div>
    </SwipeRow>
  );
}

describe("SwipeRow", () => {
  it("fechada: linha no lugar; deslizar à esquerda recua 72 por ação (144)", () => {
    render(<Row />);
    expect(content().style.transform).toBe("translateX(0px)");
    swipeLeft(content());
    expect(content().style.transform).toBe("translateX(-144px)");
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "true");
  });

  it("deslizar à direita fecha; gesto vertical não abre (a lista continua rolando)", () => {
    render(<Row />);
    fireEvent.touchStart(content(), touch(100, 0));
    fireEvent.touchMove(content(), touch(98, 60));
    expect(content().style.transform).toBe("translateX(0px)");
    swipeLeft(content());
    fireEvent.touchStart(content(), touch(100));
    fireEvent.touchMove(content(), touch(180));
    expect(content().style.transform).toBe("translateX(0px)");
  });

  it("as ações têm 72 de largura e os tons de EC.10 (Editar T.border/T.ink, Excluir T.red/T.surface)", () => {
    render(<Row />);
    const [edit, del] = [screen.getByRole("button", { name: "Editar" }), screen.getByRole("button", { name: "Excluir" })];
    expect([edit.style.width, edit.style.backgroundColor, edit.style.color]).toEqual(["72px", "rgb(226, 229, 234)", "rgb(15, 15, 13)"]);
    expect([del.style.width, del.style.backgroundColor, del.style.color]).toEqual(["72px", "rgb(220, 38, 38)", "rgb(255, 255, 255)"]);
  });

  it("tocar numa ação roda a ação e recolhe a linha", async () => {
    const onDelete = vi.fn();
    render(<Row onDelete={onDelete} />);
    swipeLeft(content());
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(content().style.transform).toBe("translateX(0px)");
  });

  it("TECLADO: Tab chega às mesmas ações, na ordem, a linha se revela e Enter roda", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(<Row onEdit={onEdit} onDelete={onDelete} />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Editar" })).toHaveFocus();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "true");
    await user.tab();
    expect(screen.getByRole("button", { name: "Excluir" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("TECLADO: Esc recolhe e sair do foco recolhe", async () => {
    const user = userEvent.setup();
    render(<div><Row /><button type="button">fora</button></div>);
    await user.tab();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "true");
    await user.keyboard("{Escape}");
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "false");
    await user.tab(); // Editar → Excluir (Esc não tira o foco)
    await user.tab(); // Excluir → fora
    expect(screen.getByRole("button", { name: "fora" })).toHaveFocus();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "false");
  });

  it("sem reduzir movimento desliza em 220 ms; com reduzir movimento não há transição", () => {
    render(<Row />);
    expect(content().style.transition).toMatch(/transform 220ms/);
    cleanup();
    vi.stubGlobal("matchMedia", (q) => ({ matches: q.includes("prefers-reduced-motion"), media: q, addEventListener() {}, removeEventListener() {} }));
    window.matchMedia = globalThis.matchMedia;
    render(<Row />);
    expect(content().style.transition).toBe("none");
    swipeLeft(content());
    expect(content().style.transform).toBe("translateX(-144px)");
  });

  it("numa lista com o mesmo `swipe`, só uma linha fica aberta", () => {
    function List() {
      const swipe = useSwipeActions();
      return (
        <div>
          {["a", "b"].map((id) => (
            <SwipeRow key={id} swipe={swipe} rowId={id} actions={[{ label: `Editar ${id}`, onRun: () => {} }]}>
              <div data-testid={`row-${id}`}>{id}</div>
            </SwipeRow>
          ))}
        </div>
      );
    }
    render(<List />);
    const rows = screen.getAllByTestId("swipe-row");
    swipeLeft(screen.getByTestId("row-a").parentElement);
    expect(rows.map((r) => r.dataset.open)).toEqual(["true", "false"]);
    swipeLeft(screen.getByTestId("row-b").parentElement);
    expect(rows.map((r) => r.dataset.open)).toEqual(["false", "true"]);
  });
});

// O jsdom só acerta `:focus-visible` na 1ª vez: o teste fixa a resposta do navegador (teclado = true, mouse/toque = false).
let focusVisibleAnswer = true;
const realMatches = Element.prototype.matches;
beforeAll(() => {
  Element.prototype.matches = function matches(selector) {
    return selector === ":focus-visible" ? focusVisibleAnswer : realMatches.call(this, selector);
  };
});
afterAll(() => { Element.prototype.matches = realMatches; });
const RING = ["2px solid #2563EB"];
const pointer = (type, el, pointerType = "mouse") => {
  const ev = createEvent[type](el);
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  fireEvent(el, ev);
};

describe("SwipeRow: só TECLADO revela; deslize 220 ms; foco e pressionado nas ações", () => {
  it("foco por toque/clique NÃO abre as ações (todo toque na linha não pode abrir Editar · Excluir)", async () => {
    focusVisibleAnswer = false;
    const user = userEvent.setup();
    render(<SwipeRow actions={[{ label: "Editar", onRun: () => {} }]}><button type="button">linha</button></SwipeRow>);
    await user.click(screen.getByRole("button", { name: "linha" }));
    expect(screen.getByRole("button", { name: "linha" })).toHaveFocus();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "false");
    focusVisibleAnswer = true;
  });
  it("foco de teclado abre; um toque na linha depois recolhe (o toque não é teclado)", async () => {
    focusVisibleAnswer = true;
    const user = userEvent.setup();
    render(<Row />);
    await user.tab();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "true");
    fireEvent.touchStart(content(), touch(100));
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "false");
  });
  it("deslizar à direita fecha mesmo com foco dentro", async () => {
    focusVisibleAnswer = true;
    const user = userEvent.setup();
    render(<Row />);
    swipeLeft(content());
    await user.tab();
    expect(screen.getByTestId("swipe-row")).toHaveAttribute("data-open", "true");
    fireEvent.touchStart(content(), touch(100));
    fireEvent.touchMove(content(), touch(180));
    expect(content().style.transform).toBe("translateX(0px)");
  });
  it("o deslize leva 220 ms na curva `sheet` do MOTION", () => {
    render(<Row />);
    expect(content().style.transition).toBe("transform 220ms cubic-bezier(0.32,0.72,0,1)");
  });
  it("ações: anel de foco 2px T.blue offset -2 só por teclado; pressionado .82", () => {
    render(<Row />);
    const edit = screen.getByRole("button", { name: "Editar" });
    focusVisibleAnswer = true;
    edit.focus();
    expect([edit.style.outline, edit.style.outlineOffset]).toEqual(["2px solid #2563EB", "-2px"]);
    edit.blur();
    expect(edit.style.outline).toBe("");
    pointer("pointerDown", edit);
    expect(edit.style.opacity).toBe("0.82");
    pointer("pointerUp", edit);
    expect(edit.style.opacity).toBe("1");
  });

  it("tons claros (aditivos): light = azul-claro, dangerLight = vermelho-claro; os antigos ficam", () => {
    render(
      <SwipeRow actions={[{ label: "Editar", tone: "light", onRun: () => {} }, { label: "Excluir", tone: "dangerLight", onRun: () => {} }, { label: "Apagar", tone: "danger", onRun: () => {} }]}>
        <div>linha</div>
      </SwipeRow>,
    );
    expect(screen.getByRole("button", { name: "Editar" }).style.background).toBe("rgb(239, 246, 255)");
    expect(screen.getByRole("button", { name: "Excluir" }).style.color).toBe("rgb(185, 28, 28)");
    expect(screen.getByRole("button", { name: "Apagar" }).style.background).toBe("rgb(220, 38, 38)");
  });
});
