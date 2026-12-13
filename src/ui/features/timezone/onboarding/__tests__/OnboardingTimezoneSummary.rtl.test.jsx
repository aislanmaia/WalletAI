// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingTimezoneSummary } from "../OnboardingTimezoneSummary.jsx";

const T22 = new Date("2026-12-13T01:00:00Z"); // 22:00 em São Paulo, 20:00 em Nova York, 10:00 em Tóquio

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] }); vi.setSystemTime(T22); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function setup(props = {}) {
  const onChange = vi.fn();
  render(<OnboardingTimezoneSummary zone="America/Sao_Paulo" isMobile={false} deviceZone="America/New_York" onChange={onChange} {...props} />);
  return { onChange };
}
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);

describe("card on desktop (SPEC-telas §2.1, bands D)", () => {
  it("shows the label, the short name, the live hour and the fixed explanation, character by character", () => {
    setup({ zone: "America/New_York" });
    expect(spec("2.1.2").textContent).toBe("FUSO HORÁRIO");
    expect(spec("2.1.3").textContent).toBe('Nova York · agora 20:00 · define o "hoje" e o saldo do seu Fincla');
  });

  it("has the elements of the table, each with its data-spec, and the button `Trocar`", () => {
    setup();
    for (const row of ["2.1.1", "2.1.2", "2.1.3", "2.1.4"]) expect(spec(row), row).toBeTruthy();
    expect(spec("2.1.4").textContent).toBe("Trocar");
    expect(spec("2.1.5")).toBeNull();
  });

  it("the hour follows the minute of the chosen zone (F-F7), not the device's", () => {
    setup({ zone: "Asia/Tokyo" });
    expect(spec("2.1.3").textContent).toContain("agora 10:00");
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(spec("2.1.3").textContent).toContain("agora 10:01");
  });

  it("midnight is 00:00, never 24:00", () => {
    vi.setSystemTime(new Date("2026-12-13T03:00:00Z")); // 00:00 em São Paulo
    setup();
    expect(spec("2.1.3").textContent).toContain("agora 00:00");
  });

  it("`Trocar` opens the selector with the chosen zone marked; picking returns the id and closes it; focus goes back", () => {
    const { onChange } = setup();
    const trigger = screen.getByRole("button", { name: "Trocar" });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Escolher o fuso" });
    expect(within(dialog).getByRole("option", { selected: true }).getAttribute("data-zone-id")).toBe("America/Sao_Paulo");
    expect(dialog.textContent).toContain('Ele define o "hoje" e o saldo do seu Fincla. Dá para mudar depois em Perfil.');
    const manaus = within(dialog).getAllByRole("option").find((node) => node.getAttribute("data-zone-id") === "America/Manaus");
    fireEvent.click(manaus);
    expect(onChange).toHaveBeenCalledWith("America/Manaus");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("Esc closes the selector without changing anything", () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the explanation line is single-line with an ellipsis (nothing wraps the card)", () => {
    setup();
    const style = spec("2.1.3").style;
    expect(style.whiteSpace).toBe("nowrap");
    expect(style.textOverflow).toBe("ellipsis");
  });
});

describe("row on the phone (SPEC-telas §2.1, band 390)", () => {
  it("is one button named `Fuso horário: {curto}, trocar`, with label, `{curto} · {HH:mm}` and a chevron", () => {
    setup({ isMobile: true });
    const row = screen.getByRole("button", { name: "Fuso horário: Brasília, trocar" });
    expect(row.textContent).toBe("Fuso horário" + "Brasília · 22:00");
    expect(spec("2.1.5")).toBeTruthy();
    expect(spec("2.1.5").contains(row)).toBe(true);
    expect(spec("2.1.1")).toBeNull();
  });

  it("is at least 44 px tall (C3)", () => {
    setup({ isMobile: true });
    const row = screen.getByRole("button", { name: /Fuso horário/ });
    expect(parseInt(row.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
  });

  it("a tap opens the selector as a sheet and the choice comes back", () => {
    const { onChange } = setup({ isMobile: true });
    fireEvent.click(screen.getByRole("button", { name: /Fuso horário/ }));
    const sheet = screen.getByRole("dialog");
    const lisbon = within(sheet).getAllByRole("option").find((node) => node.getAttribute("data-zone-id") === "Europe/Lisbon");
    fireEvent.click(lisbon);
    expect(onChange).toHaveBeenCalledWith("Europe/Lisbon");
  });

  it("`first` drops the top border (a list of one row, Q3-a); otherwise it carries it", () => {
    const { unmount } = render(<OnboardingTimezoneSummary zone="America/Sao_Paulo" isMobile onChange={() => {}} />);
    expect(spec("2.1.5").style.borderTop).toContain("1px solid");
    unmount();
    render(<OnboardingTimezoneSummary zone="America/Sao_Paulo" isMobile first onChange={() => {}} />);
    expect(spec("2.1.5").style.borderTop).toBe("");
  });
});
