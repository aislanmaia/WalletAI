import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A condição da casca da sessão mora no `App.jsx` (o App depende de roteador e sessão; o jsdom não o monta inteiro).
 * Este teste de contrato prende a ligação: a casca só sai de `shouldShowBootShell` — que exige token e a rota da
 * Visão Geral (`/dashboard`, ou `/` com a Visão Geral como última casa) — e vem ANTES da tela "Carregando sua sessão".
 * Tirar o token ou a rota da condição, ou deixar a casca valer para toda rota, quebra aqui.
 */
const APP = fs.readFileSync(path.resolve(__dirname, "..", "App.jsx"), "utf8");

describe("App — casca da Visão Geral enquanto a sessão carrega", () => {
  it("só entra com a sessão em bootstrap, com token e pela regra de rota (não por 'toda rota')", () => {
    const line = APP.split("\n").find((l) => l.includes("<DashboardBootShell"));
    expect(line).toBeTruthy();
    expect(line).toMatch(/session\.isBootstrapping\s*&&\s*shouldShowBootShell\(/);
    expect(line).toMatch(/hasToken:\s*hasStoredToken\(\)/);
    expect(line).toMatch(/pathname/);
    expect(line).toMatch(/lastHome:/);
  });

  it("a casca vem antes da tela 'Carregando sua sessão' (que continua para as outras rotas)", () => {
    const shell = APP.indexOf("<DashboardBootShell");
    const loading = APP.indexOf("Carregando sua sessão");
    expect(shell).toBeGreaterThan(0);
    expect(loading).toBeGreaterThan(shell);
  });

  it("o fade de entrada do app não roda de novo logo depois da casca (BootAwarePageEnter)", () => {
    expect(APP).toMatch(/<BootAwarePageEnter /);
    expect(APP).not.toMatch(/<PageEnter /);
  });

  it("'Primeiros passos' só pela regra de visibilidade (nunca por padrão)", () => {
    expect(APP).toMatch(/<FirstStepsSlot [^>]*probe=\{firstStepsLive\}/);
  });
});
