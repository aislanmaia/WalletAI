// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TimezonePicker } from "../TimezonePicker.jsx";

const T_NY_0932 = new Date("2026-12-12T14:32:00Z"); // 09:32 in New York
const T22 = new Date("2026-12-13T01:00:00Z");

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T_NY_0932); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function setup(props = {}) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<TimezonePicker open value="America/Sao_Paulo" context="organization" isMobile={false} deviceZone="America/New_York" onSelect={onSelect} onClose={onClose} {...props} />);
  return { onSelect, onClose };
}
const options = () => screen.getAllByRole("option");
const optionOf = (id) => options().find((node) => node.getAttribute("data-zone-id") === id);

describe("§2.2 copy and structure (desktop)", () => {
  it("renders nothing when closed", () => {
    setup({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("is a dialog named `Escolher o fuso`, with title, close, search placeholder and the group labels in the fixed order", () => {
    setup();
    const dialog = screen.getByRole("dialog", { name: "Escolher o fuso" });
    expect(within(dialog).getByRole("heading", { name: "Escolher o fuso" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Fechar" })).toBeTruthy();
    expect(within(dialog).getByPlaceholderText("Buscar cidade ou país")).toBeTruthy();
    const labels = [...dialog.querySelectorAll('[data-spec="2.2.6"]')].map((node) => node.textContent);
    expect(labels).toEqual(["Do seu aparelho", "América do Sul", "América do Norte", "América Central e Caribe", "Europa", "África", "Ásia", "Oceania"]);
  });
  it("shows the support text of each context", () => {
    const texts = {
      onboarding: 'Ele define o "hoje" e o saldo do seu Fincla. Dá para mudar depois em Perfil.',
      organization: 'Ele define o "hoje" e o saldo do seu Fincla.',
      user: "Usado na data sugerida quando você lança algo e na hora dos seus avisos.",
    };
    for (const [context, text] of Object.entries(texts)) {
      const { unmount } = render(<TimezonePicker open value="UTC" context={context} isMobile={false} deviceZone={null} onSelect={() => {}} onClose={() => {}} />);
      expect(document.querySelector('[data-spec="2.2.4"]').textContent).toBe(text);
      unmount();
    }
  });
  it("keeps the device zone only in `Do seu aparelho` (F-Z3)", () => {
    setup();
    const ny = options().filter((node) => node.getAttribute("data-zone-id") === "America/New_York");
    expect(ny).toHaveLength(1);
    const group = within(screen.getByRole("group", { name: "Do seu aparelho" }));
    expect(group.getAllByRole("option")).toHaveLength(1);
  });
  it("names every option `{label}, {country}, agora {HH:mm}` with the clock hour of each zone (F-Z7)", () => {
    setup();
    expect(optionOf("America/Sao_Paulo").getAttribute("aria-label")).toBe("Brasília, São Paulo, Belo Horizonte, Brasil, agora 11:32");
    expect(optionOf("America/Fortaleza").getAttribute("aria-label")).toContain("agora 11:32");
    expect(optionOf("America/Manaus").getAttribute("aria-label")).toContain("agora 10:32");
    expect(optionOf("America/Los_Angeles").getAttribute("aria-label")).toContain("agora 06:32");
    expect(optionOf("Europe/Lisbon").getAttribute("aria-label")).toContain("agora 14:32");
    expect(optionOf("America/New_York").getAttribute("aria-label")).toContain("agora 09:32");
  });
  it("shows the second line `{country} · {id}` and the hour", () => {
    setup();
    const row = optionOf("Asia/Tokyo");
    expect(row.textContent).toContain("Japão · Asia/Tokyo");
    expect(row.textContent).toContain("23:32");
  });
  it("marks the chosen option (aria-selected, 2.2.8) and only it", () => {
    setup({ value: "Asia/Tokyo" });
    const selected = options().filter((node) => node.getAttribute("aria-selected") === "true");
    expect(selected.map((node) => node.getAttribute("data-zone-id"))).toEqual(["Asia/Tokyo"]);
    expect(selected[0].getAttribute("data-spec")).toBe("2.2.8");
    expect(optionOf("America/Manaus").getAttribute("data-spec")).toBe("2.2.7");
  });
  it("opens an `Atual` group on top for a chosen zone outside the catalog (F-Z4)", () => {
    setup({ value: "Africa/Bissau" });
    const labels = [...document.querySelectorAll('[data-spec="2.2.6"]')].map((node) => node.textContent);
    expect(labels[0]).toBe("Atual");
    expect(within(screen.getByRole("group", { name: "Atual" })).getByRole("option").getAttribute("aria-label")).toContain("Bissau");
  });
  it("uses the clock at the time of the render, not a fixed hour (T22: São Paulo 22:00)", () => {
    vi.setSystemTime(T22);
    setup({ deviceZone: null });
    expect(optionOf("America/Sao_Paulo").getAttribute("aria-label")).toContain("agora 22:00");
  });
});

describe("§6 interactions (desktop)", () => {
  it("choosing hands over an IANA id and does not close by itself", () => {
    const { onSelect, onClose } = setup();
    fireEvent.click(optionOf("Asia/Tokyo"));
    expect(onSelect).toHaveBeenCalledWith("Asia/Tokyo");
    expect(onClose).not.toHaveBeenCalled();
  });
  it("starts with the focus in the search box", async () => {
    setup();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText("Buscar cidade ou país")));
  });
  it("Tab lands on the chosen option only; arrows move between options; Enter and Space choose; Esc closes", async () => {
    const { onSelect, onClose } = setup({ value: "America/Fortaleza" });
    const tabbable = options().filter((node) => node.tabIndex === 0);
    expect(tabbable.map((node) => node.getAttribute("data-zone-id"))).toEqual(["America/Fortaleza"]);
    act(() => { optionOf("America/Fortaleza").focus(); });
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(document.activeElement.getAttribute("data-zone-id")).toBe("America/Belem");
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(document.activeElement.getAttribute("data-zone-id")).toBe("America/Sao_Paulo");
    fireEvent.keyDown(document.activeElement, { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("America/Sao_Paulo");
    fireEvent.keyDown(document.activeElement, { key: " " });
    expect(onSelect).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });
  it("closes by the ✕ (44×44) and by the scrim, without choosing", () => {
    const { onSelect, onClose } = setup();
    const close = screen.getByRole("button", { name: "Fechar" });
    expect(close.style.width).toBe("44px");
    expect(close.style.height).toBe("44px");
    fireEvent.click(close);
    fireEvent.click(document.querySelector('[data-spec="2.2.1"]'));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onSelect).not.toHaveBeenCalled();
  });
  it("keeps the typed text and the focus while searching (no remount per key)", () => {
    setup();
    const input = screen.getByPlaceholderText("Buscar cidade ou país");
    input.focus();
    fireEvent.change(input, { target: { value: "to" } });
    fireEvent.change(input, { target: { value: "tok" } });
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("tok");
  });
});

describe("§2.2 search (F-Z6) and empty state", () => {
  it("filters without accents and keeps only groups that match", () => {
    setup({ deviceZone: null });
    fireEvent.change(screen.getByPlaceholderText("Buscar cidade ou país"), { target: { value: "japao" } });
    expect(options().map((node) => node.getAttribute("data-zone-id"))).toEqual(["Asia/Tokyo"]);
    expect([...document.querySelectorAll('[data-spec="2.2.6"]')].map((node) => node.textContent)).toEqual(["Ásia"]);
  });
  it("lists Kolkata once and offers `Outros fusos` for a platform zone", () => {
    setup({ deviceZone: null });
    const input = screen.getByPlaceholderText("Buscar cidade ou país");
    fireEvent.change(input, { target: { value: "kolkata" } });
    expect(options()).toHaveLength(1);
    fireEvent.change(input, { target: { value: "kabul" } });
    expect(within(screen.getByRole("group", { name: "Outros fusos" })).getByRole("option").getAttribute("data-zone-id")).toBe("Asia/Kabul");
  });
  it("shows the exact empty copy", () => {
    setup({ deviceZone: null });
    fireEvent.change(screen.getByPlaceholderText("Buscar cidade ou país"), { target: { value: "zzzzzz" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    const empty = document.querySelector('[data-spec="2.2.9"]');
    expect(empty.textContent).toBe('Nenhum fuso encontrado para "zzzzzz".Tente o nome de uma cidade grande perto de você.');
  });
});

describe("header (SPEC 2.2)", () => {
  it("desktop title is 17px/700 with a divider under the header", () => {
    setup();
    const title = screen.getByRole("heading", { name: "Escolher o fuso" });
    expect(title.style.fontSize).toBe("17px");
    expect(title.style.fontWeight).toBe("700");
    expect(title.parentElement.style.borderBottom).toContain("1px solid");
  });
  it("phone has the title on the left, a 44x44 icon-only close on the right, a divider, and no 'Fechar' text button", () => {
    setup({ isMobile: true });
    const title = screen.getByRole("heading", { name: "Escolher o fuso" });
    expect(title.style.fontSize).toBe("17px");
    expect(title.parentElement.style.justifyContent).toBe("space-between");
    expect(title.parentElement.style.borderBottom).toContain("1px solid");
    const close = screen.getByRole("button", { name: "Fechar" });
    expect(close.style.width).toBe("44px");
    expect(close.style.height).toBe("44px");
    expect(close.textContent).toBe("");
    expect(title.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("phone sheet is not capped at 85dvh and the list adds no second 20px side margin", () => {
    setup({ isMobile: true });
    const sheet = screen.getByRole("dialog");
    expect(sheet.style.height).toBe("calc(100dvh - 64px)");
    expect(sheet.style.maxHeight).toBe("none");
    expect(options()[0].closest(".fincla-scroll").style.padding).toMatch(/^0(px)? 0(px)? 16px$/);
  });
});

describe("phone (390)", () => {
  it("is a sheet named `Escolher o fuso` with a `Fechar` target of at least 44 px and options of at least 44 px", () => {
    setup({ isMobile: true });
    expect(screen.getByRole("dialog", { name: "Escolher o fuso" })).toBeTruthy();
    const close = screen.getByRole("button", { name: "Fechar" });
    expect(parseInt(close.style.height, 10)).toBeGreaterThanOrEqual(44);
    for (const option of options()) expect(parseInt(option.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(screen.getByRole("dialog").style.height).toBe("calc(100dvh - 64px)");
  });
  it("does not put the focus in the search box (the keyboard stays closed)", async () => {
    setup({ isMobile: true });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    expect(document.activeElement).not.toBe(screen.getByPlaceholderText("Buscar cidade ou país"));
  });
  it("choosing hands over the id; Esc closes without choosing", async () => {
    vi.useRealTimers();
    const { onSelect, onClose } = setup({ isMobile: true });
    fireEvent.click(optionOf("Asia/Tokyo"));
    expect(onSelect).toHaveBeenCalledWith("Asia/Tokyo");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
