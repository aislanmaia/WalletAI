// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { updateMyProfile } from "../../../../../api/auth";
import { getOrganization } from "../../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../../time/ActiveOrganizationProvider.jsx";
import { UserTimezoneSetting } from "../UserTimezoneSetting.jsx";
import { NOW, deferred, httpError, org } from "./profileTestKit.jsx";

const device = vi.hoisted(() => ({ zone: "Asia/Tokyo" }));
vi.mock("../../../../time/timezoneCatalog.js", async (importOriginal) => ({ ...(await importOriginal()), deviceTimezone: () => device.zone }));
vi.mock("../../../../../api/organizations", () => ({ getOrganization: vi.fn(), updateOrganizationTimezone: vi.fn(), confirmOrganizationTimezone: vi.fn() }));
vi.mock("../../../../../api/auth", () => ({ updateMyProfile: vi.fn() }));

const ME = { id: "u1", email: "b@x.com", timezone: null };
const HELP_ORG = "Só muda a data sugerida nos lançamentos e a hora dos seus avisos. O saldo segue o fuso da organização (Brasília).";
const row = () => document.querySelector('[data-spec="2.4.1"]');
let user;

/** A sessão vive no teste (como no App): `onUserChange` guarda a resposta e o provedor a devolve ao hook. */
function Session({ initialUser = ME, organizationId = "org-1", children }) {
  const [me, setMe] = useState(initialUser);
  return <ActiveOrganizationProvider organizationId={organizationId} user={me} onUserChange={setMe}>{children(me)}</ActiveOrganizationProvider>;
}
const renderRow = ({ initialUser = ME, ...props } = {}) => render(
  <Session initialUser={initialUser}>{(me) => <UserTimezoneSetting currentUser={me} {...props} />}</Session>,
);

beforeEach(() => {
  device.zone = "Asia/Tokyo";
  getOrganization.mockReset();
  updateMyProfile.mockReset();
  getOrganization.mockResolvedValue(org());
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  user = userEvent.setup();
});
const restores = [];
afterEach(() => { cleanup(); vi.useRealTimers(); while (restores.length) restores.pop()(); });

/** jsdom has no layout: the focus traps skip elements with a null offsetParent, so give every element one (restored after the test). */
function stubOffsetParent() {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentNode; } });
  restores.push(() => { if (original) Object.defineProperty(HTMLElement.prototype, "offsetParent", original); else delete HTMLElement.prototype.offsetParent; });
}

const openSheet = async (props) => {
  renderRow(props);
  await user.click(await screen.findByRole("button", { name: "Trocar seu fuso horário" }));
  return screen.findByRole("dialog", { name: "Seu fuso horário" });
};

describe("Perfil > Conta: linha Fuso horário do usuário (§2.4, §5 'Linha usuário')", () => {
  it("own zone: '{curto} · {dia}, {dd/mm}' of the user's zone, the help with the organization's zone, and Trocar", async () => {
    renderRow({ initialUser: { ...ME, timezone: "Asia/Tokyo" } });
    const button = await screen.findByRole("button", { name: "Trocar seu fuso horário" });
    expect(button).toHaveTextContent("Trocar");
    expect(button).toHaveAttribute("data-spec", "2.4.2");
    expect(row()).toHaveTextContent("Fuso horário");
    expect(row()).toHaveTextContent("Tóquio · dom, 13/12");
    expect(row()).toHaveTextContent(HELP_ORG);
  });

  it("no own zone: 'Igual ao da organização ({curto org})'", async () => {
    renderRow();
    await screen.findByRole("button", { name: "Trocar seu fuso horário" });
    expect(row()).toHaveTextContent("Igual ao da organização (Brasília)");
  });

  it("no session user yet: '—' and no button", () => {
    renderRow({ initialUser: null });
    expect(row()).toHaveTextContent("—");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("organization not loaded: no parentheses in the value nor in the help", async () => {
    getOrganization.mockReturnValue(new Promise(() => {}));
    renderRow();
    expect(row()).toHaveTextContent("Igual ao da organização");
    expect(row().textContent).not.toContain("(");
    expect(row()).toHaveTextContent("O saldo segue o fuso da organização.");
  });

  it("organization switch with a late answer: the help names B, never A", async () => {
    const a = deferred();
    getOrganization.mockImplementation((id) => (id === "org-a" ? a.promise : Promise.resolve(org({ id: "org-b", timezone: "America/Manaus" }))));
    const tree = (id) => <Session organizationId={id}>{(me) => <UserTimezoneSetting currentUser={me} />}</Session>;
    const view = render(tree("org-a"));
    view.rerender(tree("org-b"));
    await waitFor(() => expect(row()).toHaveTextContent("Igual ao da organização (Manaus)"));
    await act(async () => { a.resolve(org({ id: "org-a", timezone: "Asia/Tokyo" })); });
    expect(row()).toHaveTextContent("Igual ao da organização (Manaus)");
  });
});

describe("Seu fuso horário: folha / janela (§2.4, §5 'Folha Seu fuso')", () => {
  it("title, support text, the organization option selected, the device option, Escolher outro fuso, Salvar disabled", async () => {
    const dialog = await openSheet();
    expect(within(dialog).getByRole("heading", { name: "Seu fuso horário" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Usado na data sugerida quando você lança algo e na hora dos seus avisos.");
    const options = within(dialog).getAllByRole("radio");
    expect(options.map((option) => option.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(options[0]).toHaveTextContent("Usar o da organizaçãoBrasília · sáb, 12/12 · 22:00");
    expect(options[1]).toHaveTextContent("TóquioJapão · Asia/Tokyo · do seu aparelho10:00");
    expect(within(dialog).getByRole("button", { name: "Escolher outro fuso" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("F-Z5: a device zone equivalent to the organization's is not offered", async () => {
    device.zone = "America/Fortaleza";
    const dialog = await openSheet();
    expect(within(dialog).getAllByRole("radio")).toHaveLength(1);
  });

  it("choosing the device zone enables Salvar; it PATCHes the zone, shows 'Salvando…' and closes, and the row follows", async () => {
    const patch = deferred();
    updateMyProfile.mockReturnValue(patch.promise);
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("radio", { name: /Tóquio/ }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: "Asia/Tokyo" });
    expect(within(dialog).getByRole("button", { name: "Salvando…" })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /Usar o da organização/ })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Seu fuso horário" })).toBeInTheDocument();
    await act(async () => { patch.resolve({ ...ME, timezone: "Asia/Tokyo" }); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(row()).toHaveTextContent("Tóquio · dom, 13/12");
  });

  it("going back to the organization's zone saves null", async () => {
    updateMyProfile.mockResolvedValue(ME);
    const dialog = await openSheet({ initialUser: { ...ME, timezone: "Asia/Tokyo" } });
    expect(within(dialog).getByRole("radio", { name: /Tóquio/ })).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: /Usar o da organização/ }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: null });
    await waitFor(() => expect(row()).toHaveTextContent("Igual ao da organização (Brasília)"));
  });

  it("Escolher outro fuso opens the picker with the user's support text; the pick becomes the selected third option", async () => {
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    const picker = await screen.findByRole("dialog", { name: "Escolher o fuso" });
    expect(picker).toHaveTextContent("Usado na data sugerida quando você lança algo e na hora dos seus avisos.");
    await user.click(within(picker).getByRole("option", { name: /^Lisboa/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Escolher o fuso" })).toBeNull());
    const options = within(screen.getByRole("dialog", { name: "Seu fuso horário" })).getAllByRole("radio");
    expect(options).toHaveLength(3);
    expect(options[2]).toHaveAttribute("aria-checked", "true");
    expect(options[2]).toHaveTextContent("LisboaPortugal · Europe/Lisbon");
    updateMyProfile.mockResolvedValue({ ...ME, timezone: "Europe/Lisbon" });
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: "Europe/Lisbon" });
  });

  it("Esc inside the picker closes only the picker: focus back on 'Escolher outro fuso', sheet and pending choice kept", async () => {
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("radio", { name: /Tóquio/ }));
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    await screen.findByRole("dialog", { name: "Escolher o fuso" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Escolher o fuso" })).toBeNull());
    const sheet = screen.getByRole("dialog", { name: "Seu fuso horário" });
    expect(within(sheet).getByRole("button", { name: "Escolher outro fuso" })).toHaveFocus();
    expect(within(sheet).getByRole("radio", { name: /Tóquio/ })).toHaveAttribute("aria-checked", "true");
    expect(within(sheet).getByRole("button", { name: "Salvar" })).toBeEnabled();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Tab inside the picker over the sheet walks search -> chosen option -> Fechar (only the top dialog traps focus)", async () => {
    stubOffsetParent();
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    const picker = await screen.findByRole("dialog", { name: "Escolher o fuso" });
    await waitFor(() => expect(within(picker).getByRole("textbox")).toHaveFocus());
    await user.tab();
    expect(document.activeElement).toHaveAttribute("role", "option");
    expect(picker).toContainElement(document.activeElement);
    await user.tab();
    expect(document.activeElement).toBe(within(picker).getByRole("button", { name: "Fechar" }));
  });

  it("an own zone equal to the organization's is the selected own choice and 'Usar o da organização' saves null", async () => {
    updateMyProfile.mockResolvedValue(ME);
    const dialog = await openSheet({ initialUser: { ...ME, timezone: "America/Sao_Paulo" } });
    const options = within(dialog).getAllByRole("radio");
    expect(options.map((option) => option.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
    await user.click(options[0]);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: null });
  });

  it("phone: Esc with the picker stacked closes only the picker; the sheet below stays, focus back on 'Escolher outro fuso'", async () => {
    const dialog = await openSheet({ isMobile: true });
    await user.click(within(dialog).getByRole("radio", { name: /Tóquio/ }));
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    await screen.findByRole("dialog", { name: "Escolher o fuso" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Escolher o fuso" })).toBeNull(), { timeout: 2000 });
    const sheet = screen.getByRole("dialog", { name: "Seu fuso horário" });
    expect(within(sheet).getByRole("radio", { name: /Tóquio/ })).toHaveAttribute("aria-checked", "true");
    expect(within(sheet).getByRole("button", { name: "Escolher outro fuso" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 2000 });
  });

  it("phone: Tab inside the stacked picker keeps moving through the picker (the sheet below does not trap)", async () => {
    stubOffsetParent();
    const dialog = await openSheet({ isMobile: true });
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    const picker = await screen.findByRole("dialog", { name: "Escolher o fuso" });
    await waitFor(() => expect(picker).toContainElement(document.activeElement));
    const seen = new Set();
    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(picker).toContainElement(document.activeElement);
      seen.add(document.activeElement);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it("phone sheet header (board): title left-aligned 700, a 44x44 close target, a divider below", async () => {
    const dialog = await openSheet({ isMobile: true });
    const title = within(dialog).getByRole("heading", { name: "Seu fuso horário" });
    expect(title.style.textAlign).not.toBe("center");
    expect(title.style.fontWeight).toBe("700");
    const close = within(dialog).getByRole("button", { name: "Fechar" });
    expect([close.style.width, close.style.height]).toEqual(["44px", "44px"]);
    expect(title.parentElement.style.borderBottom).toMatch(/^1px solid/);
  });

  it("someone who follows the organization: picking the org zone in the picker keeps following it (Salvar stays off)", async () => {
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("button", { name: "Escolher outro fuso" }));
    await user.click(await screen.findByRole("option", { name: /^Brasília/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Escolher o fuso" })).toBeNull());
    const sheet = screen.getByRole("dialog", { name: "Seu fuso horário" });
    expect(within(sheet).getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(within(sheet).getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("error: the copy in a role=alert above Salvar; the sheet stays open and Salvar is active again", async () => {
    updateMyProfile.mockRejectedValue(httpError(500));
    const dialog = await openSheet();
    await user.click(within(dialog).getByRole("radio", { name: /Tóquio/ }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível salvar seu fuso. Tente de novo.");
    expect(alert.compareDocumentPosition(within(dialog).getByRole("button", { name: "Salvar" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
    expect(row()).toHaveTextContent("Igual ao da organização (Brasília)");
  });

  it("Esc and ✕ close with no request when idle", async () => {
    await openSheet();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Trocar seu fuso horário" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Seu fuso horário" })).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(updateMyProfile).not.toHaveBeenCalled();
  });

  it("phone: bottom sheet, every target >= 44", async () => {
    const dialog = await openSheet({ isMobile: true });
    const heights = [...within(dialog).getAllByRole("radio"), within(dialog).getByRole("button", { name: "Escolher outro fuso" }), within(dialog).getByRole("button", { name: "Salvar" })]
      .map((el) => Number.parseInt(el.style.minHeight || el.style.height, 10));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    expect(document.querySelector('[data-spec="2.4.2"]').style.minHeight).toBe("44px");
  });
});
