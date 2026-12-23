// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAdminEmailFailures: vi.fn() }));

vi.mock("../api/admin", () => ({ getAdminEmailFailures: mocks.getAdminEmailFailures }));

import { AdminEmailFailures } from "./AdminEmailFailures.jsx";

const FAILURE = {
  job_id: "job-1",
  to: "pessoa@example.com",
  subject: "Recupere sua senha no Fincla",
  last_error: "Provider rejected the email (status 422)",
  attempts: 1,
  finished_at: "2026-12-23T02:30:00.123456",
};

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

describe("AdminEmailFailures", () => {
  it("mostra assunto, destinatário, motivo, horário de Brasília e tentativas", async () => {
    mocks.getAdminEmailFailures.mockResolvedValue({ items: [FAILURE, { ...FAILURE, job_id: "job-2", subject: null, to: null, last_error: null, attempts: 7 }] });

    render(<AdminEmailFailures />);

    expect(await screen.findByText("Recupere sua senha no Fincla")).toBeInTheDocument();
    expect(screen.getByText("para pessoa@example.com")).toBeInTheDocument();
    expect(screen.getByText("Provider rejected the email (status 422)")).toBeInTheDocument();
    // 02:30 UTC is 23:30 of the previous day in Brasília.
    expect(screen.getAllByText("22/12/2026, 23:30")).toHaveLength(2);
    expect(screen.getByText("1 tentativa")).toBeInTheDocument();
    expect(screen.getByText("7 tentativas")).toBeInTheDocument();
    expect(screen.getByText("E-mail sem assunto")).toBeInTheDocument();
    expect(screen.getByText("para destinatário desconhecido")).toBeInTheDocument();
    expect(screen.getByText("Sem detalhe do provedor")).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("avisa quando não há falhas e quando a lista chega ao limite", async () => {
    mocks.getAdminEmailFailures.mockResolvedValueOnce({ items: [] });
    const { unmount } = render(<AdminEmailFailures />);
    expect(await screen.findByText("Nenhum e-mail falhou nos últimos 90 dias.")).toBeInTheDocument();
    unmount();

    mocks.getAdminEmailFailures.mockResolvedValueOnce({ items: Array.from({ length: 100 }, (_, index) => ({ ...FAILURE, job_id: `job-${index}` })) });
    render(<AdminEmailFailures />);
    expect(await screen.findByRole("note")).toHaveTextContent("Mostrando só os 100 mais recentes");
  });

  it("mostra o erro sem fingir lista vazia e recarrega ao atualizar", async () => {
    mocks.getAdminEmailFailures.mockRejectedValueOnce({ response: { status: 500, data: { detail: "Erro interno" } } });
    render(<AdminEmailFailures />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum e-mail falhou nos últimos 90 dias.")).not.toBeInTheDocument();

    mocks.getAdminEmailFailures.mockResolvedValueOnce({ items: [FAILURE] });
    fireEvent.click(screen.getByRole("button", { name: /Atualizar/ }));

    expect(await screen.findByText("Recupere sua senha no Fincla")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(mocks.getAdminEmailFailures).toHaveBeenCalledTimes(2);
  });
});
