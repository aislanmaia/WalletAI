// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SponsoredAccessPage } from "./SponsoredAccessPage.jsx";

afterEach(cleanup);
const session = (isEntitled) => ({ user: { email: "c@example.com", subscription: { is_entitled: isEntitled } }, bootstrap: vi.fn(), signOut: vi.fn(), isLoading: false });

describe("SponsoredAccessPage", () => {
  it("avisa que o acesso está pausado e que os dados continuam guardados", () => {
    render(<SponsoredAccessPage session={session(false)} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Seu acesso está pausado");
    expect(screen.getByText(/O acesso oferecido pela sua consultoria não está ativo no momento\. Seus dados continuam guardados\./)).toBeInTheDocument();
  });
  it("mantém o texto de acesso patrocinado quando há acesso", () => {
    render(<SponsoredAccessPage session={session(true)} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Seu acesso é patrocinado pelo consultor");
  });
});
