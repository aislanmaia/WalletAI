// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useFinclaDocumentTitle } from "../useFinclaDocumentTitle.js";

const titleAt = (pathname) => {
  renderHook(() => useFinclaDocumentTitle(pathname));
  return document.title;
};

describe("useFinclaDocumentTitle: Carteira e Dívidas", () => {
  it.each([
    ["/investments", "Investimentos"],
    ["/investments/check", "Investimentos"],
    ["/investments/new/quick", "Investimentos"],
    ["/debts", "Dívidas"],
    ["/debts/d1", "Dívidas"],
  ])("%s tem a aba “%s”", (pathname, name) => {
    expect(titleAt(pathname)).toContain(name);
    expect(titleAt(pathname)).not.toBe("Fincla");
  });
});
