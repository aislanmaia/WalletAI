// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOrganization, updateOrganizationTimezone } from "../../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../../time/ActiveOrganizationProvider.jsx";
import { OrganizationTimezoneSetting } from "../OrganizationTimezoneSetting.jsx";
import { NOW, deferred, httpError, org, withProvider } from "./profileTestKit.jsx";

vi.mock("../../../../../api/organizations", () => ({
  getOrganization: vi.fn(),
  updateOrganizationTimezone: vi.fn(),
  confirmOrganizationTimezone: vi.fn(),
}));

const TOKYO_ORG = () => org({ timezone: "Asia/Tokyo", today: "2026-12-13" });
const dialogName = "Trocar fuso da organização";
const rowText = () => document.querySelector('[data-spec="2.3.1"]').textContent;
let user;

beforeEach(() => {
  getOrganization.mockReset();
  updateOrganizationTimezone.mockReset();
  getOrganization.mockResolvedValue(org());
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  user = userEvent.setup();
});
const restores = [];
afterEach(() => { cleanup(); vi.useRealTimers(); while (restores.length) restores.pop()(); });

async function openDialogFor(optionName, props = {}) {
  render(withProvider(<OrganizationTimezoneSetting membershipRole="owner" {...props} />));
  await user.click(await screen.findByRole("button", { name: "Trocar fuso horário da organização" }));
  await user.click(await screen.findByRole("option", { name: optionName }));
}

describe("F-C2 the change dialog (desktop)", () => {
  it("picker -> dialog with the pair of cards, the three effects and the buttons; focus starts on Cancelar", async () => {
    await openDialogFor(/^Tóquio/);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    expect(screen.queryByRole("dialog", { name: "Escolher o fuso" })).toBeNull();
    expect(within(dialog).getByRole("heading", { name: dialogName })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("HOJE");
    expect(dialog).toHaveTextContent("Brasíliasáb, 12/12 · 22:00");
    expect(dialog).toHaveTextContent("NOVO");
    expect(dialog).toHaveTextContent("Tóquiodom, 13/12 · 10:00");
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      'O "hoje" da organização passa a ser 13/12, para todos os membros.',
      "O que já foi pago com data de 13/12 passa a contar no saldo agora.",
      "Nenhum lançamento muda de data.",
    ]);
    expect(within(dialog).getByRole("button", { name: "Trocar para Tóquio" })).toBeEnabled();
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus());
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("same day (Manaus): 'continua' and the last line only", async () => {
    await openDialogFor(/^Manaus/);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual(['O "hoje" da organização continua 12/12.', "Nenhum lançamento muda de data."]);
  });

  it("F-C3: an equivalent zone (Fortaleza) closes the picker with no dialog and no request", async () => {
    await openDialogFor(/^Fortaleza/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("Cancelar, Esc and the veil close with no request", async () => {
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Trocar fuso horário da organização" }));
    await user.click(await screen.findByRole("option", { name: /^Tóquio/ }));
    await screen.findByRole("dialog", { name: dialogName });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Trocar fuso horário da organização" }));
    await user.click(await screen.findByRole("option", { name: /^Tóquio/ }));
    fireEvent.click((await screen.findByRole("dialog", { name: dialogName })).parentElement);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
  });
});

describe("F-C4 success, busy and undo", () => {
  it("busy: 'Trocando…', everything disabled, Esc does not close; success hands the answer to the provider and shows the toast", async () => {
    const patch = deferred();
    updateOrganizationTimezone.mockReturnValue(patch.promise);
    await openDialogFor(/^Tóquio/);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    await user.click(within(dialog).getByRole("button", { name: "Trocar para Tóquio" }));
    expect(updateOrganizationTimezone).toHaveBeenCalledWith("org-1", "Asia/Tokyo");
    expect(within(dialog).getByRole("button", { name: "Trocando…" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: dialogName })).toBeInTheDocument();

    await act(async () => { patch.resolve(TOKYO_ORG()); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(rowText()).toContain("Tóquio · hoje é dom, 13/12");
    expect(getOrganization).toHaveBeenCalledTimes(1); // no reload by hand
    expect(screen.getByRole("status")).toHaveTextContent("Fuso da organização: Tóquio.");
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
  });

  it("Desfazer PATCHes back to the previous zone and the row follows", async () => {
    updateOrganizationTimezone.mockResolvedValueOnce(TOKYO_ORG()).mockResolvedValueOnce(org());
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    await user.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(updateOrganizationTimezone).toHaveBeenLastCalledWith("org-1", "America/Sao_Paulo");
    await waitFor(() => expect(rowText()).toContain("Brasília · hoje é sáb, 12/12"));
  });

  it("Desfazer that fails is not silent: the toast says so and offers Desfazer again", async () => {
    updateOrganizationTimezone.mockResolvedValueOnce(TOKYO_ORG()).mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(org());
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    await user.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível desfazer. Tente de novo.");
    expect(rowText()).toContain("Tóquio");
    await user.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(rowText()).toContain("Brasília · hoje é sáb, 12/12"));
  });

  it("Desfazer in flight: the toast says 'Desfazendo…' with no Desfazer button (and no timer) until the answer", async () => {
    const undo = deferred();
    updateOrganizationTimezone.mockResolvedValueOnce(TOKYO_ORG()).mockReturnValueOnce(undo.promise);
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    await user.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Desfazendo…");
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    expect(updateOrganizationTimezone).toHaveBeenCalledTimes(2);
    await act(async () => { undo.resolve(org()); });
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("Desfazer that is refused (403) uses the §5 403 text, not 'Tente de novo'", async () => {
    updateOrganizationTimezone.mockResolvedValueOnce(TOKYO_ORG()).mockRejectedValueOnce(httpError(403));
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    await user.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Só a dona da organização pode trocar o fuso.");
  });

  it("organization switch with a late PATCH answer: no toast, no dialog, nothing of A", async () => {
    const patch = deferred();
    updateOrganizationTimezone.mockReturnValue(patch.promise);
    getOrganization.mockImplementation((id) => Promise.resolve(id === "org-a" ? org({ id: "org-a" }) : org({ id: "org-b", timezone: "America/Manaus" })));
    const tree = (id) => <ActiveOrganizationProvider organizationId={id}><OrganizationTimezoneSetting membershipRole="owner" /></ActiveOrganizationProvider>;
    const view = render(tree("org-a"));
    await user.click(await screen.findByRole("button", { name: "Trocar fuso horário da organização" }));
    await user.click(await screen.findByRole("option", { name: /^Tóquio/ }));
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    view.rerender(tree("org-b"));
    await waitFor(() => expect(rowText()).toContain("Manaus"));
    // B is active while A's request is still in the air: A's dialog must not reappear over B.
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => { patch.resolve(org({ id: "org-a", timezone: "Asia/Tokyo", today: "2026-12-13" })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(rowText()).toContain("Manaus");
    expect(rowText()).not.toContain("Tóquio");
  });
});

describe("§5 'Janela troca' errors", () => {
  const COPY = {
    403: "Só a dona da organização pode trocar o fuso.",
    409: "O fuso da organização mudou em outro aparelho. Confira e tente de novo.",
    422: "Esse fuso não é aceito. Escolha outro da lista.",
    500: "Não foi possível trocar o fuso agora. Tente de novo.",
  };
  it.each(Object.entries(COPY))("%s shows its copy in a role=alert above the buttons and keeps the buttons active", async (status, copy) => {
    updateOrganizationTimezone.mockRejectedValue(httpError(Number(status)));
    await openDialogFor(/^Tóquio/);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    await user.click(within(dialog).getByRole("button", { name: "Trocar para Tóquio" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(copy);
    expect(alert.compareDocumentPosition(within(dialog).getByRole("button", { name: "Cancelar" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Trocar para Tóquio" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("409 re-reads the organization (the provider)", async () => {
    updateOrganizationTimezone.mockRejectedValue(httpError(409));
    await openDialogFor(/^Tóquio/);
    await user.click(within(await screen.findByRole("dialog", { name: dialogName })).getByRole("button", { name: "Trocar para Tóquio" }));
    await screen.findByRole("alert");
    expect(getOrganization).toHaveBeenCalledTimes(2);
  });

  it("a new attempt clears the previous error", async () => {
    updateOrganizationTimezone.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(TOKYO_ORG());
    await openDialogFor(/^Tóquio/);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    await user.click(within(dialog).getByRole("button", { name: "Trocar para Tóquio" }));
    await within(dialog).findByRole("alert");
    await user.click(within(dialog).getByRole("button", { name: "Trocar para Tóquio" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

const stubNarrow = (maxWidth) => {
  const original = Object.getOwnPropertyDescriptor(window, "matchMedia");
  restores.push(() => { if (original) Object.defineProperty(window, "matchMedia", original); else delete window.matchMedia; });
  window.matchMedia = (query) => ({ matches: query === `(max-width: ${maxWidth}px)`, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
};

describe("phone: the change sheet (no board; built from the §2.3 rows)", () => {
  it("is a bottom sheet with the same content, buttons at full width, the primary on top, all targets >= 44", async () => {
    await openDialogFor(/^Tóquio/, { isMobile: true });
    const sheet = await screen.findByRole("dialog", { name: dialogName });
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(3);
    const primary = within(sheet).getByRole("button", { name: "Trocar para Tóquio" });
    const cancel = within(sheet).getByRole("button", { name: "Cancelar" });
    // Primary on top (column-reverse), while Cancelar stays first in the tab order (it takes the initial focus).
    expect(document.querySelector('[data-spec="2.3.7"]').style.flexDirection).toBe("column-reverse");
    expect(primary.style.width).toBe("100%");
    for (const button of [primary, cancel]) expect(Number.parseInt(button.style.minHeight || button.style.height, 10)).toBeGreaterThanOrEqual(44);
    expect(document.querySelector('[data-spec="2.3.2"]').style.minHeight).toBe("44px");
    await user.click(cancel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
  });

  it("sheet shell: a close target of 44, side padding 20, the title as a heading", async () => {
    await openDialogFor(/^Tóquio/, { isMobile: true });
    const sheet = await screen.findByRole("dialog", { name: dialogName });
    expect(within(sheet).getByRole("heading", { name: dialogName })).toBeInTheDocument();
    expect(Number.parseInt(within(sheet).getByRole("button", { name: "Fechar" }).style.height, 10)).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId("timezone-sheet-body").style.paddingLeft).toBe("0px") // the BottomSheet body already gives the 20 px;
  });

  it("the ✕ closes with the sheet's exit animation (not at once), like Esc", async () => {
    await openDialogFor(/^Tóquio/, { isMobile: true });
    const sheet = await screen.findByRole("dialog", { name: dialogName });
    await user.click(within(sheet).getByRole("button", { name: "Fechar" }));
    expect(sheet.getAttribute("data-closing")).toBe("animated");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
  });

  it("below 379 px of viewport (< 340 usable px) the HOJE/NOVO cards stack; at 390 they sit side by side", async () => {
    await openDialogFor(/^Tóquio/, { isMobile: true });
    expect(document.querySelector('[data-spec="2.3.5"]').style.gridTemplateColumns).toContain("24px");
    cleanup();
    stubNarrow(379);
    await openDialogFor(/^Tóquio/, { isMobile: true });
    expect(document.querySelector('[data-spec="2.3.5"]').style.gridTemplateColumns).toBe("1fr");
  });
});
