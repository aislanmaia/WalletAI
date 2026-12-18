// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConsultantClientReportTabs } from "../ConsultantClientReportTabs.jsx";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ConsultantClientReportTabs", () => {
  it("mantém rolagem horizontal sem criar scrollbar vertical de um pixel", () => {
    render(<ConsultantClientReportTabs active="overview" onSelect={() => {}} />);
    const tabs = screen.getByRole("tablist", { name: "Seções do relatório" });
    expect(tabs).toHaveStyle({ overflowX: "auto", overflowY: "hidden" });
  });

  it("marca a aba ativa como selecionada", () => {
    render(<ConsultantClientReportTabs active="overview" onSelect={() => {}} />);
    expect(screen.getByRole("tab", { name: "Visão geral" })).toHaveAttribute("aria-selected", "true");
  });

  it("todas as abas do relatório (Visão geral, Transações, Cartões, Categorias) estão ativas", () => {
    render(<ConsultantClientReportTabs active="overview" onSelect={() => {}} />);
    expect(screen.getByRole("tab", { name: "Visão geral" })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: /Transações/ })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: /Cartões/ })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: /Categorias/ })).not.toBeDisabled();
    expect(screen.queryByText("em breve")).not.toBeInTheDocument();
  });

  it("Dívidas vem depois de Categorias e Investimentos é a 6ª aba, depois de Dívidas, ambas ativas, e chama onSelect com o id", () => {
    const onSelect = vi.fn();
    render(<ConsultantClientReportTabs active="overview" onSelect={onSelect} />);
    const names = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(names).toEqual(["Visão geral", "Transações", "Cartões", "Categorias", "Dívidas", "Investimentos"]);
    expect(screen.getByRole("tab", { name: "Investimentos" })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: "Dívidas" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: "Dívidas" }));
    expect(onSelect).toHaveBeenCalledWith("debts");
  });

  it("clicar numa aba ativa chama onSelect com o id", () => {
    const onSelect = vi.fn();
    render(<ConsultantClientReportTabs active="overview" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("tab", { name: /Transações/ }));
    expect(onSelect).toHaveBeenCalledWith("transactions");
  });

  it("clicar em Categorias chama onSelect com o id", () => {
    const onSelect = vi.fn();
    render(<ConsultantClientReportTabs active="overview" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("tab", { name: /Categorias/ }));
    expect(onSelect).toHaveBeenCalledWith("categories");
  });
});

describe("ConsultantClientReportTabs: aba ativa na vista", () => {
  const rect = (left, right) => ({ left, right, top: 0, bottom: 0, width: right - left, height: 0, x: left, y: 0, toJSON() {} });
  const withStubs = (active) => {
    const proto = HTMLElement.prototype;
    const orig = proto.getBoundingClientRect;
    // Os estilos de layout só existem no navegador: o stub vale para o contêiner e as abas desta renderização.
    proto.getBoundingClientRect = function stub() {
      if (this.getAttribute?.("role") === "tablist") return rect(0, 300);
      if (this.getAttribute?.("role") === "tab") {
        const list = this.parentElement;
        const i = [...list.children].indexOf(this);
        return rect(i * 100 - list.scrollLeft, i * 100 + 100 - list.scrollLeft);
      }
      return orig.call(this);
    };
    try { return render(<ConsultantClientReportTabs active={active} onSelect={() => {}} />); } finally { proto.getBoundingClientRect = orig; }
  };

  it("com Dívidas (a 5ª, fora da vista) ativa, a faixa rola até ela ao montar", () => {
    withStubs("debts");
    const list = screen.getByRole("tablist");
    expect(list.scrollLeft).toBe(200); // a aba termina em 500; a faixa mostra até 300 → rola 200
  });

  it("vale para qualquer aba ativa e não rola quando ela já está visível", () => {
    withStubs("overview");
    expect(screen.getByRole("tablist").scrollLeft).toBe(0);
  });

  it("ao trocar a aba ativa, rola de novo; e nunca chama scrollIntoView (não rola a página)", () => {
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    const { rerender } = withStubs("overview");
    const list = screen.getByRole("tablist");
    const proto = HTMLElement.prototype;
    const orig = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function stub() {
      if (this.getAttribute?.("role") === "tablist") return rect(0, 300);
      if (this.getAttribute?.("role") === "tab") { const i = [...this.parentElement.children].indexOf(this); return rect(i * 100 - this.parentElement.scrollLeft, i * 100 + 100 - this.parentElement.scrollLeft); }
      return orig.call(this);
    };
    try { rerender(<ConsultantClientReportTabs active="categories" onSelect={() => {}} />); } finally { proto.getBoundingClientRect = orig; }
    expect(list.scrollLeft).toBe(100); // 4ª aba termina em 400 → rola 100
    expect(spy).not.toHaveBeenCalled();
    delete Element.prototype.scrollIntoView;
  });
});
