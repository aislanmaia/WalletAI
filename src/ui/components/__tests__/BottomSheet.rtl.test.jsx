// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BottomSheet, useBottomSheetClose } from "../BottomSheet.jsx";

const touch = (y) => ({ touches: [{ clientY: y }], changedTouches: [{ clientY: y }] });

function setup(props = {}) {
  const onClose = vi.fn();
  render(
    <BottomSheet title="Período" native onClose={onClose} testIdPrefix="t" {...props}>
      <button type="button">dentro</button>
    </BottomSheet>,
  );
  return { onClose, sheet: screen.getByRole("dialog"), backdrop: screen.getByTestId("t-backdrop") };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("<BottomSheet> gestures (P5)", () => {
  it("a quick short flick on the TITLE strip dismisses (velocity), after the 380 ms exit", () => {
    const { onClose, sheet } = setup();
    fireEvent.touchStart(screen.getByText("Período"), touch(100));
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.touchMove(document, touch(140));
    fireEvent.touchEnd(document, touch(140));
    expect(sheet.style.transform).toBe("translateY(105%)");
    act(() => { vi.advanceTimersByTime(379); });
    expect(onClose).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a slow short drag snaps back and does not close", () => {
    const { onClose, sheet } = setup();
    fireEvent.touchStart(screen.getByText("Período"), touch(100));
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.touchMove(document, touch(140));
    fireEvent.touchEnd(document, touch(140));
    expect(sheet.style.transform).toBe("translateY(0)");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("a slow long drag (> 80 px) still dismisses", () => {
    const { onClose } = setup();
    fireEvent.touchStart(screen.getByTestId("t-handle"), touch(100));
    act(() => { vi.advanceTimersByTime(2000); });
    fireEvent.touchMove(document, touch(200));
    fireEvent.touchEnd(document, touch(200));
    act(() => { vi.advanceTimersByTime(400); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("the backdrop fades with the finger while dragging, and returns to 1 on snap back", () => {
    const { backdrop, sheet } = setup();
    sheet.getBoundingClientRect = () => ({ height: 500, top: 0, bottom: 500, left: 0, right: 390, width: 390 });
    fireEvent.touchStart(screen.getByText("Período"), touch(100));
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.touchMove(document, touch(150));
    expect(Number(backdrop.style.opacity)).toBeLessThan(1);
    expect(Number(backdrop.style.opacity)).toBeGreaterThan(0);
    fireEvent.touchEnd(document, touch(150));
    expect(backdrop.style.opacity).toBe("1");
  });

  it("dragging up resists (rubber band): the sheet moves less than the finger, never past it", () => {
    const { sheet } = setup();
    fireEvent.touchStart(screen.getByText("Período"), touch(300));
    fireEvent.touchMove(document, touch(200));
    const m = /translateY\((-?[\d.]+)px\)/.exec(sheet.style.transform);
    expect(m).not.toBeNull();
    const y = Number(m[1]);
    expect(y).toBeLessThan(0);
    expect(Math.abs(y)).toBeLessThan(100);
  });

  it("catching the sheet mid-entrance and letting go without moving the finger does not close it", () => {
    class FakeMatrix { constructor() { this.m42 = 120; } }
    vi.stubGlobal("DOMMatrixReadOnly", FakeMatrix);
    const { onClose, sheet } = setup();
    sheet.style.transform = "translateY(120px)";
    const original = window.getComputedStyle;
    window.getComputedStyle = (el) => (el === sheet ? { transform: "matrix(1, 0, 0, 1, 0, 120)" } : original(el));
    fireEvent.touchStart(screen.getByText("Período"), touch(300));
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.touchEnd(document, touch(300));
    window.getComputedStyle = original;
    vi.unstubAllGlobals();
    expect(sheet.style.transform).toBe("translateY(0)");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("a touch on the Fechar button starts no drag", () => {
    const { sheet } = setup();
    fireEvent.touchStart(screen.getByRole("button", { name: "Fechar" }), touch(100));
    fireEvent.touchMove(document, touch(300));
    expect(sheet.style.transform).toBe("");
  });

  it("the sheet enters solid (no fade) with the dedicated keyframes, and has the reduced-motion hook class", () => {
    const { sheet, backdrop } = setup();
    expect(sheet.style.animation).toContain("finclaSheetIn");
    expect(sheet).toHaveClass("fincla-sheet");
    expect(backdrop).toHaveClass("fincla-sheet-backdrop");
  });

  it("Esc exits with finclaSheetOut and closes after 380 ms", () => {
    const { onClose, sheet } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(sheet.style.animation).toContain("finclaSheetOut");
    act(() => { vi.advanceTimersByTime(381); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("<BottomSheet> reduced motion", () => {
  afterEach(() => { delete window.matchMedia; });
  it("a flick dismiss only fades: the sheet is not thrown off-screen (no displacement)", () => {
    window.matchMedia = () => ({ matches: true });
    const { onClose, sheet } = setup();
    fireEvent.touchStart(screen.getByText("Período"), touch(100));
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.touchMove(document, touch(140));
    fireEvent.touchEnd(document, touch(140));
    expect(sheet.style.opacity).toBe("0");
    expect(sheet.style.transform).not.toBe("translateY(105%)");
    act(() => { vi.advanceTimersByTime(400); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("<BottomSheet> sizes", () => {
  it("tall fills the screen minus the device top inset and a small gap (no 47 px floor)", () => {
    const { sheet } = setup({ tall: true });
    expect(sheet.style.height).toContain("100dvh");
    expect(sheet.style.height).toContain("safe-area-inset-top");
    expect(sheet.style.height).not.toContain("47px");
  });
  it("not tall keeps max 85dvh", () => {
    const { sheet } = setup();
    expect(sheet.style.maxHeight).toBe("85dvh");
    expect(sheet.style.height).toBe("");
  });
});

describe("<BottomSheet> native header variants", () => {
  it("subtitle sits centered under the title", () => {
    setup({ subtitle: "Toque num aviso" });
    expect(screen.getByText("Toque num aviso").style.textAlign).toBe("center");
  });

  it("with `back`: '‹ label' on the left runs onClick, the title stays centered, there is no Fechar and no handle", () => {
    const onClick = vi.fn();
    const { onClose } = setup({ title: "Aviso", back: { label: "Avisos", onClick } });
    const back = screen.getByRole("button", { name: /Avisos/ });
    expect(back.style.height).toBe("44px");
    fireEvent.click(back);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Aviso" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
    expect(screen.queryByTestId("t-handle")).toBeNull();
  });

  it("with `back`, the content starts below the bar's line (12 px of air), not glued to it", () => {
    setup({ title: "Aviso", back: { label: "Avisos", onClick: vi.fn() } });
    const body = screen.getByRole("button", { name: "dentro" }).parentElement;
    expect(body.style.paddingTop).toBe("12px");
  });

  it("with `back`, the title bar still drags the sheet down", () => {
    const { onClose } = setup({ title: "Aviso", back: { label: "Avisos", onClick: vi.fn() } });
    fireEvent.touchStart(screen.getByRole("heading", { name: "Aviso" }), touch(100));
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.touchMove(document, touch(200));
    fireEvent.touchEnd(document, touch(200));
    act(() => { vi.advanceTimersByTime(400); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// Revisão de conjunto, achado 17: re-renderizar a folha (digitação num formulário) não mede o layout.
describe("<BottomSheet> medição de altura", () => {
  it("mede ao montar e quando `tall` muda; um re-render comum não chama getBoundingClientRect do painel", () => {
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect");
    const view = render(<BottomSheet title="Período" native onClose={() => {}} testIdPrefix="t"><input aria-label="campo" /></BottomSheet>);
    const sheet = screen.getByRole("dialog");
    const calls = () => spy.mock.calls.filter((_c, i) => spy.mock.contexts[i] === sheet).length;
    const afterMount = calls();
    expect(afterMount).toBeGreaterThan(0);
    for (let i = 0; i < 5; i += 1) {
      view.rerender(<BottomSheet title="Período" native onClose={() => {}} testIdPrefix="t"><input aria-label="campo" defaultValue={String(i)} /></BottomSheet>);
    }
    expect(calls()).toBe(afterMount);
    view.rerender(<BottomSheet title="Período" native tall onClose={() => {}} testIdPrefix="t"><input aria-label="campo" /></BottomSheet>);
    expect(calls()).toBeGreaterThan(afterMount);
    spy.mockRestore();
  });
});


describe("<BottomSheet panel> title placement", () => {
  it("with `back` the bar is three columns (back | title | close) with equal 1fr sides, so the title is centered on the bar", () => {
    setup({ panel: true, title: "Aviso", back: { label: "Avisos", onClick: vi.fn() } });
    const h = screen.getByRole("heading", { name: "Aviso" });
    const bar = h.parentElement.parentElement;
    expect(bar.style.display).toBe("grid");
    expect(bar.style.gridTemplateColumns).toBe("1fr minmax(0, auto) 1fr");
    expect(h.parentElement.style.textAlign).toBe("center");
  });
  it("a long title truncates (ellipsis) in its own column, next to a wide back label that never wraps", () => {
    setup({ panel: true, title: "Um título bem comprido para a barra do celular", back: { label: "Conciliação de extrato", onClick: vi.fn() } });
    const h = screen.getByRole("heading");
    expect(h.style.textOverflow).toBe("ellipsis");
    expect(h.style.whiteSpace).toBe("nowrap");
    expect(h.style.overflow).toBe("hidden");
    expect(h.parentElement.style.minWidth).toBe("0px");
    expect(screen.getByRole("button", { name: /Conciliação de extrato/ }).style.whiteSpace).toBe("nowrap");
  });
  it("keeps the subtitle under the title, centered, when there is a back button", () => {
    setup({ panel: true, title: "Aviso", subtitle: "Detalhe", back: { label: "Avisos", onClick: vi.fn() } });
    expect(screen.getByText("Detalhe").parentElement).toBe(screen.getByRole("heading", { name: "Aviso" }).parentElement);
    expect(screen.getByText("Detalhe").parentElement.style.textAlign).toBe("center");
  });
  it("without `back` the title keeps the panel's left alignment in a flex bar", () => {
    setup({ panel: true, title: "Avisos de novembro" });
    const h = screen.getByRole("heading", { name: "Avisos de novembro" });
    expect(h.parentElement.parentElement.style.display).toBe("flex");
    expect(h.parentElement.style.textAlign).toBe("");
  });
});

describe("<BottomSheet hideHeader> (the one-time timezone question has no header row)", () => {
  it("by default the native header (title and Fechar) is drawn", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Período" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeTruthy();
  });

  it("with hideHeader there is no title row and no Fechar, but the handle stays and the sheet keeps its name", () => {
    setup({ hideHeader: true });
    expect(screen.queryByRole("heading", { name: "Período" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
    expect(screen.getByTestId("t-handle")).toBeTruthy();
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("Período");
  });

  it("with hideHeader Esc and the scrim still close (after the exit animation)", () => {
    const first = setup({ hideHeader: true });
    fireEvent.keyDown(document, { key: "Escape" });
    act(() => { vi.advanceTimersByTime(400); });
    expect(first.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const second = setup({ hideHeader: true });
    fireEvent.click(second.backdrop);
    act(() => { vi.advanceTimersByTime(400); });
    expect(second.onClose).toHaveBeenCalledTimes(1);
  });
});

describe("<BottomSheet trapSuspended> (a picker stacked over the sheet owns the Tab)", () => {
  const stubOffsetParent = () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentNode; } });
    return () => { if (original) Object.defineProperty(HTMLElement.prototype, "offsetParent", original); else delete HTMLElement.prototype.offsetParent; };
  };
  const renderWithOutside = (suspended) => (
    <>
      <button type="button">fora</button>
      <BottomSheet title="Período" native trapFocus trapSuspended={suspended} onClose={() => {}} testIdPrefix="t"><button type="button">dentro</button></BottomSheet>
    </>
  );

  it("by default the trap pulls a Tab from outside back into the sheet; suspended, it leaves the Tab alone and does not move the focus", () => {
    const restore = stubOffsetParent();
    try {
      const view = render(renderWithOutside(false));
      const outside = screen.getByRole("button", { name: "fora" });
      outside.focus();
      expect(fireEvent.keyDown(outside, { key: "Tab" })).toBe(false); // prevented: the trap acted
      view.rerender(renderWithOutside(true));
      outside.focus();
      expect(fireEvent.keyDown(outside, { key: "Tab" })).toBe(true); // left alone
      expect(outside).toHaveFocus();
      view.rerender(renderWithOutside(false));
      expect(fireEvent.keyDown(outside, { key: "Tab" })).toBe(false); // back in charge
    } finally { restore(); }
  });
});

describe("useBottomSheetClose (content closes the sheet like Esc, with the exit animation)", () => {
  function CloseButton() {
    const close = useBottomSheetClose();
    return <button type="button" onClick={close}>sair daqui</button>;
  }
  it("slides the sheet out and calls onClose after the exit, not immediately", () => {
    const onClose = vi.fn();
    render(<BottomSheet title="Período" native onClose={onClose} testIdPrefix="t"><CloseButton /></BottomSheet>);
    fireEvent.click(screen.getByRole("button", { name: "sair daqui" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog").getAttribute("data-closing")).toBe("animated");
    act(() => { vi.advanceTimersByTime(381); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("respects dismissible={false} like every other way out", () => {
    const onClose = vi.fn();
    render(<BottomSheet title="Período" native dismissible={false} onClose={onClose} testIdPrefix="t"><CloseButton /></BottomSheet>);
    fireEvent.click(screen.getByRole("button", { name: "sair daqui" }));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("outside a sheet the hook is inert", () => {
    render(<CloseButton />);
    expect(() => fireEvent.click(screen.getByRole("button", { name: "sair daqui" }))).not.toThrow();
  });
});
