// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardPeriodSelector } from "../DashboardPeriodSelector.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(cleanup);

// Hoje, como nas pranchas.
const TODAY = "2026-11-28";

const base = {
  isMobile: false,
  showArrows: true,
  todayYmd: TODAY,
  presetId: "este_mes",
  onPresetChange: () => {},
  customStart: "2026-11-01",
  customEnd: "2026-11-30",
  onCustomDatesChange: () => {},
};

function setup(over = {}) {
  const onPresetChange = vi.fn();
  const onCustomDatesChange = vi.fn();
  render(<DashboardPeriodSelector {...base} onPresetChange={onPresetChange} onCustomDatesChange={onCustomDatesChange} {...over} />);
  return { onPresetChange, onCustomDatesChange };
}

const trigger = () => screen.getByRole("button", { name: /Trocar período/ });

describe("DashboardPeriodSelector accessible name", () => {
  it("the trigger name carries the shortcut, the exact days and the state, not only 'Trocar período'", () => {
    setup();
    expect(screen.getByRole("button", { name: "Trocar período: Este mês, 01/11 – 28/11 · em andamento" })).toBeTruthy();
  });
});

describe("DashboardPeriodSelector trigger (the badge)", () => {
  it("shows the shortcut name and the exact days with the state", () => {
    setup();
    expect(trigger()).toHaveTextContent("Este mês");
    expect(trigger()).toHaveTextContent("01/11 – 28/11 · em andamento");
  });

  it("says 'encerrado' for a past month", () => {
    setup({ presetId: "mes_passado" });
    expect(trigger()).toHaveTextContent("Mês passado");
    expect(trigger()).toHaveTextContent("01/10 – 31/10 · encerrado");
  });

  it("uses 'Período…' for a free range and the month name for a whole custom month", () => {
    const { unmount } = render(
      <DashboardPeriodSelector {...base} presetId="personalizado" customStart="2026-09-12" customEnd="2026-10-03" />,
    );
    const btns = screen.getAllByRole("button", { name: /Trocar período/ });
    expect(btns[0]).toHaveTextContent("Período…");
    expect(btns[0]).toHaveTextContent("12/09 – 03/10 · encerrado");
    unmount();
    render(<DashboardPeriodSelector {...base} presetId="personalizado" customStart="2026-09-01" customEnd="2026-09-30" />);
    expect(trigger()).toHaveTextContent("Setembro");
    expect(trigger()).toHaveTextContent("01/09 – 30/09 · encerrado");
  });

  it("names the current month cut at today after the arrows ('Novembro', not 'Este mês')", () => {
    setup({ presetId: "personalizado", customStart: "2026-11-01", customEnd: "2026-11-30" });
    expect(trigger()).toHaveTextContent("Novembro");
    expect(trigger()).toHaveTextContent("01/11 – 28/11 · em andamento");
  });

  it("compact mode keeps only the title, because the caller shows the range next to it", () => {
    setup({ presetId: "personalizado", customStart: "2025-11-04", customEnd: "2026-11-04", compact: true });
    const compactTrigger = screen.getByRole("button", { expanded: false });
    expect(compactTrigger.textContent).toBe("Período…");
    expect(compactTrigger.style.minHeight).toBe("32px");
    expect(screen.queryByRole("button", { name: "Período anterior" })).toBeNull();
  });
});

describe("DashboardPeriodSelector arrows", () => {
  it("› is off when the period ends today and ‹ is on", () => {
    setup();
    expect(screen.getByRole("button", { name: /Próximo período/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Período anterior" })).toBeEnabled();
  });

  it("‹ on 'Este mês' goes to the whole of October and does not open the panel", () => {
    const { onPresetChange, onCustomDatesChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    expect(onPresetChange).toHaveBeenCalledWith("personalizado");
    expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-10-01", end: "2026-10-31" });
    expect(screen.queryByRole("tab", { name: "Predefinido" })).toBeNull();
  });

  it("› from October lands on the current month as a custom range (the label then names the month)", () => {
    const { onPresetChange, onCustomDatesChange } = setup({ presetId: "mes_passado" });
    fireEvent.click(screen.getByRole("button", { name: /Próximo período/ }));
    expect(onPresetChange).toHaveBeenCalledWith("personalizado");
    expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-11-01", end: "2026-11-30" });
  });

  it("walks a 19-day custom range 19 days back", () => {
    const { onPresetChange, onCustomDatesChange } = setup({
      presetId: "personalizado", customStart: "2026-09-12", customEnd: "2026-09-30",
    });
    fireEvent.click(screen.getByRole("button", { name: "Período anterior" }));
    expect(onPresetChange).toHaveBeenCalledWith("personalizado");
    expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-08-24", end: "2026-09-11" });
  });
});

describe("DashboardPeriodSelector panel", () => {
  it("lists each shortcut with the dates it will use, in order", () => {
    setup({ presetId: "mes_passado" });
    fireEvent.click(trigger());
    const rows = screen.getAllByRole("menuitemradio").map((r) => r.textContent);
    expect(rows).toEqual([
      "Este mês01/11 – 28/11 · em andamento",
      "Mês passado01/10 – 31/10",
      "30 dias30/10 – 28/11",
      "3 meses01/09 – 28/11",
      "6 meses01/06 – 28/11",
      "12 meses01/12/25 – 28/11",
      "Ano (YTD)01/01 – 28/11",
    ]);
  });

  it("picking a shortcut keeps its data window and stores the visible dates as the custom range", () => {
    const { onPresetChange, onCustomDatesChange } = setup({ presetId: "mes_passado" });
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /30 dias/ }));
    expect(onPresetChange).toHaveBeenCalledWith("ultimos_30");
    expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-10-30", end: "2026-11-28" });
  });

  it("the Personalizado tab ends with how many days, the state and the day of the balance", () => {
    setup({ presetId: "personalizado", customStart: "2026-09-12", customEnd: "2026-09-30" });
    fireEvent.click(trigger());
    const panel = screen.getByRole("tabpanel", { name: "Personalizado" });
    expect(within(panel).getByTestId("period-footer")).toHaveTextContent("19 dias · encerrado · saldo em 30/09");
  });

  it("the Personalizado fields show the dates the badge shows, not the end of the month behind 'Este mês'", () => {
    setup();
    fireEvent.click(trigger());
    expect(screen.getByDisplayValue("01/11/2026")).toBeTruthy();
    expect(screen.getByDisplayValue("28/11/2026")).toBeTruthy();
    expect(screen.queryByDisplayValue("30/11/2026")).toBeNull();
  });

  describe("Personalizado (draft until Aplicar)", () => {
    const openCustom = (over = {}) => {
      const r = setup({ presetId: "personalizado", customStart: "2026-09-12", customEnd: "2026-09-30", ...over });
      fireEvent.click(trigger());
      return r;
    };
    const day = (ymd) => document.querySelector(`[data-ymd="${ymd}"]`);
    const start = () => screen.getByLabelText("Data inicial");
    const end = () => screen.getByLabelText("Data final");
    const footer = () => screen.getByTestId("period-footer");
    const apply = () => screen.getByRole("button", { name: "Aplicar" });

    it("shows the month of the range with typed fields for both ends", () => {
      openCustom();
      expect(start()).toHaveValue("12/09/2026");
      expect(end()).toHaveValue("30/09/2026");
      expect(day("2026-09-12")).toBeTruthy();
    });

    it("draws the calendar as the board does: month title, Monday-first weekdays, plain day numbers, blue ends", () => {
      openCustom();
      expect(screen.getByTestId("period-calendar-title")).toHaveTextContent("setembro de 2026");
      expect(screen.getByTestId("period-calendar-weekdays").textContent).toBe("STQQSSD");
      const cells = [...screen.getByTestId("period-calendar-days").children];
      expect(cells[0].textContent).toBe("");
      expect(cells[1]).toBe(day("2026-09-01"));
      expect(day("2026-09-12").textContent).toBe("12");
      expect(day("2026-09-30").textContent).toBe("30");
      expect(day("2026-09-12").style.background).toBe("rgb(37, 99, 235)");
      expect(day("2026-09-12").style.borderRadius).toBe("8px 0px 0px 8px");
      expect(day("2026-09-30").style.background).toBe("rgb(37, 99, 235)");
      expect(day("2026-09-30").style.borderRadius).toBe("0px 8px 8px 0px");
      expect(day("2026-09-20").style.background).toBe("rgb(239, 246, 255)");
      expect(day("2026-09-05").style.background).toBe("transparent");
    });

    it("announces each day in full and hides the one-letter weekday row from screen readers", () => {
      openCustom();
      expect(day("2026-09-12")).toHaveAttribute("aria-label", expect.stringMatching(/^12 de setembro de 2026/));
      expect(screen.getByRole("button", { name: /^1 de setembro de 2026/ })).toBe(day("2026-09-01"));
      expect(screen.getByTestId("period-calendar-weekdays")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByTestId("period-calendar-weekday-names")).toHaveTextContent("segunda-feira");
    });

    it("taps change only the draft: the footer follows it, nothing is applied until Aplicar", () => {
      const { onPresetChange, onCustomDatesChange } = openCustom();
      fireEvent.click(day("2026-09-03"));
      expect(start()).toHaveValue("03/09/2026");
      expect(end()).toHaveValue("");
      fireEvent.click(day("2026-09-10"));
      expect(footer()).toHaveTextContent("8 dias · encerrado · saldo em 10/09");
      expect(onPresetChange).not.toHaveBeenCalled();
      expect(onCustomDatesChange).not.toHaveBeenCalled();
      fireEvent.click(apply());
      expect(onPresetChange).toHaveBeenCalledWith("personalizado");
      expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-09-03", end: "2026-09-10" });
      expect(screen.queryByRole("tab", { name: "Predefinido" })).toBeNull();
    });

    it("Aplicar stays off until there is a start and an end", () => {
      openCustom();
      expect(apply()).toBeEnabled();
      fireEvent.click(day("2026-09-03"));
      expect(apply()).toBeDisabled();
      fireEvent.click(day("2026-09-10"));
      expect(apply()).toBeEnabled();
    });

    it("Aplicar with nothing changed only closes: 'Este mês' does not turn into a fixed range", () => {
      const { onPresetChange, onCustomDatesChange } = setup();
      fireEvent.click(trigger());
      fireEvent.click(screen.getByRole("tab", { name: "Personalizado" }));
      fireEvent.click(apply());
      expect(onPresetChange).not.toHaveBeenCalled();
      expect(onCustomDatesChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("tab", { name: "Predefinido" })).toBeNull();
    });

    it("a second tap before the first swaps them", () => {
      const { onCustomDatesChange } = openCustom();
      fireEvent.click(day("2026-09-20"));
      fireEvent.click(day("2026-09-05"));
      fireEvent.click(apply());
      expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-09-05", end: "2026-09-20" });
    });

    it("closing without Aplicar drops the draft", () => {
      const { onPresetChange, onCustomDatesChange } = openCustom();
      fireEvent.click(day("2026-09-03"));
      fireEvent.click(day("2026-09-10"));
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("tab", { name: "Predefinido" })).toBeNull();
      expect(onPresetChange).not.toHaveBeenCalled();
      expect(onCustomDatesChange).not.toHaveBeenCalled();
      fireEvent.click(trigger());
      expect(start()).toHaveValue("12/09/2026");
      expect(end()).toHaveValue("30/09/2026");
    });

    it("turns future days off", () => {
      openCustom({ customStart: "2026-11-10", customEnd: "2026-11-20" });
      expect(day("2026-11-28")).toHaveAttribute("aria-disabled", "false");
      expect(day("2026-11-29")).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(day("2026-11-29"));
      expect(end()).toHaveValue("20/11/2026");
    });

    it("a typed date also goes to the draft only; a future or impossible one is refused", () => {
      const { onCustomDatesChange } = openCustom();
      fireEvent.change(end(), { target: { value: "20/09/2026" } });
      fireEvent.keyDown(end(), { key: "Enter" });
      expect(onCustomDatesChange).not.toHaveBeenCalled();
      expect(footer()).toHaveTextContent("9 dias · encerrado · saldo em 20/09");
      fireEvent.change(end(), { target: { value: "05/12/2026" } });
      fireEvent.keyDown(end(), { key: "Enter" });
      expect(end()).toHaveAttribute("aria-invalid", "true");
      fireEvent.change(end(), { target: { value: "31/02/2026" } });
      fireEvent.keyDown(end(), { key: "Enter" });
      expect(end()).toHaveAttribute("aria-invalid", "true");
      expect(footer()).toHaveTextContent("9 dias · encerrado · saldo em 20/09");
      fireEvent.click(apply());
      expect(onCustomDatesChange).toHaveBeenCalledWith({ start: "2026-09-12", end: "2026-09-20" });
    });

    it("an empty end field that nobody typed in is not shown as an error", () => {
      openCustom();
      fireEvent.click(day("2026-09-03"));
      expect(end()).toHaveValue("");
      expect(end()).not.toHaveAttribute("aria-invalid");
    });

    it("typing the start date and pressing Tab leaves the focus on 'Data final'", async () => {
      const user = userEvent.setup();
      openCustom();
      await user.clear(start());
      await user.type(start(), "05/09/2026");
      await user.tab();
      expect(document.activeElement).toBe(end());
      expect(start()).toHaveValue("05/09/2026");
      expect(footer()).toHaveTextContent("26 dias · encerrado · saldo em 30/09");
    });

    it("arrow keys move the focus over the days, across months, and stop at today", async () => {
      const user = userEvent.setup();
      openCustom();
      day("2026-09-12").focus();
      await user.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(day("2026-09-13"));
      await user.keyboard("{ArrowDown}");
      expect(document.activeElement).toBe(day("2026-09-20"));
      await user.keyboard("{ArrowLeft}{ArrowUp}");
      expect(document.activeElement).toBe(day("2026-09-12"));
      day("2026-09-30").focus();
      await user.keyboard("{ArrowRight}");
      expect(screen.getByTestId("period-calendar-title")).toHaveTextContent("outubro de 2026");
      expect(document.activeElement).toBe(day("2026-10-01"));
    });

    it("the keyboard cannot go past today", async () => {
      const user = userEvent.setup();
      openCustom({ customStart: "2026-11-10", customEnd: "2026-11-28" });
      day("2026-11-28").focus();
      await user.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(day("2026-11-28"));
      await user.keyboard("{ArrowDown}");
      expect(document.activeElement).toBe(day("2026-11-28"));
    });
  });
});

describe("DashboardPeriodSelector keyboard focus (desktop)", () => {
  it("focus enters the panel on open and returns to the trigger on close (Esc)", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(trigger());
    const dialog = screen.getByRole("dialog", { name: "Período" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("choosing a shortcut also returns the focus to the trigger", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(trigger());
    await user.click(screen.getByRole("menuitemradio", { name: /Mês passado/ }));
    expect(document.activeElement).toBe(trigger());
  });
});

describe("DashboardPeriodSelector on the phone (sheet)", () => {
  it("opens the shared BottomSheet: handle, centered title, Fechar, no Concluir, no fixed panel of its own", async () => {
    const user = userEvent.setup();
    setup({ isMobile: true });
    await user.click(trigger());
    const sheet = screen.getByRole("dialog", { name: "Período" });
    expect(screen.getByTestId("period-sheet-handle")).toBeTruthy();
    expect(within(sheet).getByRole("heading", { name: "Período" }).style.textAlign).toBe("center");
    expect(within(sheet).getByRole("button", { name: "Fechar" })).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "Concluir" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "×" })).toBeNull();
  });

  it("focus enters the sheet and returns to the trigger when Fechar is tapped", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ isMobile: true });
    await user.click(trigger());
    const sheet = screen.getByRole("dialog", { name: "Período" });
    expect(sheet.contains(document.activeElement)).toBe(true);
    await user.click(within(sheet).getByRole("button", { name: "Fechar" }));
    await vi.advanceTimersByTimeAsync(500);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    vi.useRealTimers();
  });

  it("a touch on the sheet's own handle does not count as an outside tap that closes it mid-gesture", async () => {
    const user = userEvent.setup();
    setup({ isMobile: true });
    await user.click(trigger());
    fireEvent.touchStart(screen.getByTestId("period-sheet-handle"), { touches: [{ clientY: 10 }] });
    expect(screen.getByRole("dialog", { name: "Período" })).toBeTruthy();
  });

  it("Esc is the sheet's: it closes with the exit animation, not instantly", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ isMobile: true });
    await user.click(trigger());
    await user.keyboard("{Escape}");
    const sheet = screen.getByRole("dialog", { name: "Período" });
    expect(sheet).toHaveAttribute("data-closing", "animated");
    await vi.advanceTimersByTimeAsync(500);
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.useRealTimers();
  });

  it("a shortcut row is at least 44 px tall", async () => {
    const user = userEvent.setup();
    setup({ isMobile: true });
    await user.click(trigger());
    expect(screen.getByRole("menuitemradio", { name: /Mês passado/ }).style.minHeight).toBe("44px");
  });
});
