// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O `App` e o shell não estão sob teste: a página de Clientes vira um marcador que lê o search da rota.
vi.mock("../../App.jsx", async () => {
  const { Outlet } = await import("@tanstack/react-router");
  return { default: () => <Outlet /> };
});
vi.mock("../../features/consultant/ConsultantShell.jsx", async () => {
  const { Outlet } = await import("@tanstack/react-router");
  return { ConsultantShell: () => <Outlet /> };
});
vi.mock("../../pages/consultant/ConsultantClientsPage.jsx", async () => {
  const { useSearch } = await import("@tanstack/react-router");
  return {
    ConsultantClientsPage: () => {
      const search = useSearch({ strict: false });
      return <div data-testid="clients" data-sort={JSON.stringify(search.sort ?? null)} />;
    },
  };
});
import { finclaRouter } from "../finclaRouter.jsx";

async function open(url) {
  window.localStorage.setItem("auth_token", "token");
  const history = createMemoryHistory({ initialEntries: [url] });
  finclaRouter.update({ ...finclaRouter.options, history });
  await finclaRouter.load();
  render(<RouterProvider router={finclaRouter} />);
  await act(async () => { await finclaRouter.load(); });
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("/consultant/clients?sort=", () => {
  it("keeps sort=investments for the page (the 'Ver todos ›' landing)", async () => {
    await open("/consultant/clients?sort=investments");
    expect(screen.getByTestId("clients").dataset.sort).toBe('"investments"');
  });
  it("drops an unknown sort", async () => {
    await open("/consultant/clients?sort=lixo");
    expect(screen.getByTestId("clients").dataset.sort).toBe("null");
  });
});
