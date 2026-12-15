// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOrganization } from "../../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../../time/ActiveOrganizationProvider.jsx";
import { OrganizationTimezoneSetting } from "../OrganizationTimezoneSetting.jsx";
import { NOW, deferred, httpError, org, withProvider } from "./profileTestKit.jsx";

vi.mock("../../../../../api/organizations", () => ({
  getOrganization: vi.fn(),
  updateOrganizationTimezone: vi.fn(),
  confirmOrganizationTimezone: vi.fn(),
}));

beforeEach(() => {
  getOrganization.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const HELP = 'Define o "hoje" e o saldo de todos da organização. Só a dona troca.';
const row = () => document.querySelector('[data-spec="2.3.1"]');
const renderRow = (props = {}) => render(withProvider(<OrganizationTimezoneSetting membershipRole="owner" {...props} />));

describe("Perfil > Organização: linha Fuso horário (§2.3, §5 'Linha org')", () => {
  it("owner: label, value with 'hoje é', help text and the Trocar fuso button", async () => {
    getOrganization.mockResolvedValue(org());
    renderRow();
    const button = await screen.findByRole("button", { name: "Trocar fuso horário da organização" });
    expect(button).toHaveTextContent("Trocar fuso");
    expect(button).toHaveAttribute("data-spec", "2.3.2");
    expect(row()).toHaveTextContent("Fuso horário");
    expect(row()).toHaveTextContent("Brasília · hoje é sáb, 12/12");
    expect(row()).toHaveTextContent(HELP);
  });

  it.each(["member", "consultant", null])("F-C1: role %s sees the row without the button", async (role) => {
    getOrganization.mockResolvedValue(org());
    render(withProvider(<OrganizationTimezoneSetting membershipRole={role} />));
    await waitFor(() => expect(row()).toHaveTextContent("Brasília · hoje é sáb, 12/12"));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("loading: value '—' and no button, never a device-clock day", () => {
    getOrganization.mockReturnValue(new Promise(() => {}));
    renderRow();
    expect(row()).toHaveTextContent("—");
    expect(row()).not.toHaveTextContent("hoje é");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("partial: no today -> only the short name, no 'hoje é'", async () => {
    getOrganization.mockResolvedValue(org({ today: undefined }));
    renderRow();
    await screen.findByRole("button", { name: "Trocar fuso horário da organização" });
    expect(row()).toHaveTextContent(/Brasília/);
    expect(row()).not.toHaveTextContent("hoje é");
  });

  it("contract error (no timezone): '—' and no button", async () => {
    getOrganization.mockResolvedValue(org({ timezone: undefined }));
    renderRow();
    await waitFor(() => expect(getOrganization).toHaveBeenCalled());
    await act(async () => {});
    expect(row()).toHaveTextContent("—");
    expect(screen.queryByRole("button", { name: /Trocar fuso/ })).toBeNull();
  });

  it("error: the copy and 'Tentar de novo', which re-reads only the organization", async () => {
    getOrganization.mockRejectedValueOnce(httpError(500));
    renderRow();
    expect(await screen.findByText("Não foi possível carregar o fuso.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Trocar fuso/ })).toBeNull();
    getOrganization.mockResolvedValue(org());
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(row()).toHaveTextContent("Brasília · hoje é sáb, 12/12"));
    expect(screen.queryByText("Não foi possível carregar o fuso.")).toBeNull();
  });

  it("organization switch with a late answer: A never shows once B is active", async () => {
    const a = deferred();
    getOrganization.mockImplementation((id) => (id === "org-a" ? a.promise : Promise.resolve(org({ id: "org-b", timezone: "Asia/Tokyo", today: "2026-12-13" }))));
    const view = render(<ActiveOrganizationProvider organizationId="org-a"><OrganizationTimezoneSetting membershipRole="owner" /></ActiveOrganizationProvider>);
    view.rerender(<ActiveOrganizationProvider organizationId="org-b"><OrganizationTimezoneSetting membershipRole="owner" /></ActiveOrganizationProvider>);
    await waitFor(() => expect(row()).toHaveTextContent("Tóquio · hoje é dom, 13/12"));
    await act(async () => { a.resolve(org({ id: "org-a", timezone: "America/Manaus" })); });
    expect(row()).toHaveTextContent("Tóquio · hoje é dom, 13/12");
    expect(row()).not.toHaveTextContent("Manaus");
  });
});
