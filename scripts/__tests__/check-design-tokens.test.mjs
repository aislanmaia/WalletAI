import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as tokens from "../../src/ui/tokens.js";
import * as typography from "../../src/ui/typography.js";
import { analyzeSource, buildTokenIndex, DEFAULT_PATHS, formatFinding, run } from "../check-design-tokens.mjs";

const index = buildTokenIndex({ tokens, typography });
const scan = (code, file = "Card.jsx") => analyzeSource(code, { file, index });
const flat = (code) => scan(code).map((f) => `${f.prop}=${f.value}`);

describe("propriedades tipográficas", () => {
  it.each([
    ["fontSize: 13", "fontSize=13"],
    ['fontSize: "13px"', "fontSize=13px"],
    ["fontWeight: 600", "fontWeight=600"],
    ['fontWeight: "700"', "fontWeight=700"],
    ["lineHeight: 1.5", "lineHeight=1.5"],
    ['letterSpacing: "0.06em"', "letterSpacing=0.06em"],
    ["letterSpacing: -0.5", "letterSpacing=-0.5"],
  ])("acusa %s", (prop, expected) => {
    expect(flat(`const a = <div style={{ ${prop} }} />;`)).toEqual([expected]);
  });
});

describe("espaçamento, raio, caixa", () => {
  it.each([
    ["padding: 12", "padding=12"],
    ['padding: "20px 22px"', "padding=20px 22px"],
    ["paddingTop: 8", "paddingTop=8"],
    ["margin: 4", "margin=4"],
    ['marginBottom: "6px"', "marginBottom=6px"],
    ["gap: 10", "gap=10"],
    ["borderRadius: 16", "borderRadius=16"],
    ['borderRadius: "999px"', "borderRadius=999px"],
    ['boxShadow: "0 1px 2px rgba(0,0,0,0.05)"', "boxShadow=0 1px 2px rgba(0,0,0,0.05)"],
    ["width: 250", "width=250"],
    ['height: "48px"', "height=48px"],
  ])("acusa %s", (prop, expected) => {
    expect(flat(`const s = { ${prop} };`)).toEqual([expected]);
  });
});

describe("cores", () => {
  it.each([
    ['color: "#FFF"', "color=#FFF"],
    ['background: "#1a1a2e"', "background=#1a1a2e"],
    ['color: "rgb(1, 2, 3)"', "color=rgb(1, 2, 3)"],
    ['background: "rgba(15,15,13,0.35)"', "background=rgba(15,15,13,0.35)"],
    ['border: "1px solid #E2E5EA"', "border=#E2E5EA"],
  ])("acusa %s em qualquer propriedade", (prop, expected) => {
    expect(flat(`const s = { ${prop} };`)).toEqual([expected]);
  });

  it("acusa cor dentro de ramo de condicional e de template", () => {
    expect(flat('const s = { color: ok ? "#059669" : T.red, background: `${x} #FFFFFF` };')).toEqual([
      "color=#059669",
      "background=#FFFFFF",
    ]);
  });

  it("acusa cor em atributo JSX", () => {
    expect(flat('const a = <path fill="#DC2626" />;')).toEqual(["fill=#DC2626"]);
  });

  it("não confunde '#' de âncora ou id com cor", () => {
    expect(flat('const s = { href: "#main", id: "#abcdeg" };')).toEqual([]);
  });
});

describe("o que NÃO se acusa", () => {
  it.each([
    "fontSize: TYPE.cardTitle.fontSize",
    "padding: SPACE[3]",
    "gap: SPACE[10]",
    "color: T.ink",
    "boxShadow: T.sm",
    "padding: size",
    "borderRadius: RADIUS.card",
    "...TYPE.cardTitle",
    "padding: 0",
    'padding: "0"',
    'margin: "0 auto"',
    'width: "100%"',
    'height: "100%"',
    'width: "auto"',
    'boxShadow: "none"',
    'height: "auto"',
    "gap: 0",
    'border: "none"',
    'lineHeight: "normal"',
    "flex: 1",
    "zIndex: 10",
    "opacity: 0.5",
  ])("aceita %s", (prop) => {
    expect(scan(`const s = { ${prop} };`)).toEqual([]);
  });

  it("não olha arquivo de teste", () => {
    const code = "const s = { fontSize: 13 };";
    expect(scan(code, "src/ui/Card.test.jsx")).toEqual([]);
    expect(scan(code, "src/ui/Card.rtl.test.jsx")).toEqual([]);
    expect(scan(code, "src/ui/__tests__/Card.jsx")).toEqual([]);
    expect(scan(code, "src/ui/Card.spec.js")).toHaveLength(0);
    expect(scan(code, "src/ui/Card.jsx")).toHaveLength(1);
  });

  it("ignora texto que só se parece com estilo", () => {
    expect(flat('const t = "fontSize: 13"; const u = <p>padding 12</p>;')).toEqual([]);
  });
});

describe("posição", () => {
  it("dá linha e coluna 1-based do valor", () => {
    const code = "const s = {\n  color: T.ink,\n    fontSize: 13,\n};";
    expect(scan(code)).toMatchObject([{ file: "Card.jsx", line: 3, column: 15, prop: "fontSize", value: "13" }]);
  });

  it("aguenta TypeScript", () => {
    const f = scan("const s: React.CSSProperties = { gap: 10 as number };", "Box.tsx");
    expect(f.map((x) => x.prop)).toEqual(["gap"]);
  });
});

describe("exceção tokens-ok", () => {
  it("aceita comentário na mesma linha com motivo", () => {
    expect(scan("const s = { fontSize: 13 }; // tokens-ok: medida do protótipo")).toEqual([]);
  });

  it("aceita comentário próprio na linha de cima", () => {
    expect(scan("const s = {\n  // tokens-ok: ícone fixo\n  width: 18,\n};")).toEqual([]);
  });

  it("aceita comentário JSX de bloco", () => {
    expect(scan('const a = (\n  <p>\n    <div style={{ gap: 10 }} /> {/* tokens-ok: legado */}\n  </p>\n);')).toEqual([]);
  });

  it("sem motivo continua acusando e avisa", () => {
    const f = scan("const s = { fontSize: 13 }; // tokens-ok:");
    expect(f).toHaveLength(1);
    expect(f[0].note).toMatch(/sem motivo/);
    expect(scan("const s = { fontSize: 13 }; // tokens-ok")).toHaveLength(1);
    expect(scan("const s = { fontSize: 13 }; // tokens-ok:   ")).toHaveLength(1);
  });

  it("vale só para a linha dele", () => {
    const code = "const s = {\n  fontSize: 13, // tokens-ok: motivo\n  fontWeight: 600,\n};";
    expect(flat(code)).toEqual(["fontWeight=600"]);
  });

  it("comentário no fim de outra linha de código não cobre a linha de baixo", () => {
    const code = "const x = 1; // tokens-ok: motivo\nconst s = { fontSize: 13 };";
    expect(flat(code)).toEqual(["fontSize=13"]);
  });
});

describe("sugestão de token", () => {
  const sug = (code) => scan(code)[0].suggestion;

  it("cor hex igual a um token de T", () => {
    expect(sug('const s = { color: "#2563eb" };')).toBe("T.blue");
    expect(sug('const s = { color: "#fff" };')).toBe("T.surface");
  });

  it("sombra igual a um token", () => {
    expect(sug('const s = { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)" };')).toBe("T.sm");
  });

  it("rgba igual a um token (véu)", () => {
    expect(sug('const s = { background: "rgba(15,15,13,0.35)" };')).toBe("T.scrim");
  });

  it("espaçamento da escala", () => {
    expect(sug("const s = { gap: 10 };")).toBe("SPACE[10]");
    expect(sug('const s = { padding: "12px" };')).toBe("SPACE[12]");
  });

  it("padding composto igual a CARD_PAD", () => {
    expect(sug('const s = { padding: "20px 22px" };')).toBe("CARD_PAD.desktop");
  });

  it("raio", () => {
    expect(sug("const s = { borderRadius: 16 };")).toBe("RADIUS.card");
    expect(sug("const s = { borderRadius: 999 };")).toBe("RADIUS.pill");
  });

  it("tamanho de fonte aponta papéis de TYPE", () => {
    expect(sug("const s = { fontSize: 17 };")).toBe("TYPE.sheetTitle, TYPE.navAction");
    expect(sug("const s = { fontSize: 52 };")).toBe("MONEY_SIZES.hero");
  });

  it("letterSpacing", () => {
    expect(sug('const s = { letterSpacing: "-0.03em" };')).toMatch(/MONEY_SIZES\.hero/);
  });

  it("medida fixa", () => {
    expect(sug("const s = { width: 250 };")).toBe("SIZE.periodTriggerWidth");
    expect(sug("const s = { height: 44 };")).toBe("TOUCH_TARGET");
  });

  it("sem token que bata, sem sugestão", () => {
    expect(sug("const s = { gap: 7 };")).toBeUndefined();
    expect(sug('const s = { color: "#123456" };')).toBeUndefined();
    expect(sug("const s = { fontSize: 11.5 };")).toBeUndefined();
  });
});

describe("CSS-in-JS", () => {
  it("acusa declarações em template com tag", () => {
    const code = "const Box = styled.div`\n  font-size: 13px;\n  padding: 0;\n  color: #2563EB;\n  gap: ${SPACE[2]}px;\n`;";
    const f = scan(code);
    expect(f.map((x) => `${x.prop}=${x.value}@${x.line}`)).toEqual(["fontSize=13px@2", "color=#2563EB@4"]);
    expect(f[1].suggestion).toBe("T.blue");
  });

  it("acusa <style> com template", () => {
    const f = scan("const a = <style>{`.x { border-radius: 8px; }`}</style>;");
    expect(f.map((x) => x.prop)).toEqual(["borderRadius"]);
  });
});

describe("formatFinding", () => {
  it("formata arquivo:linha:coluna  prop=valor  (sugestão: token X)", () => {
    expect(formatFinding({ file: "a.jsx", line: 3, column: 9, prop: "gap", value: "10", suggestion: "SPACE[10]" })).toBe(
      "a.jsx:3:9  gap=10  (sugestão: token SPACE[10])",
    );
  });
  it("sem sugestão, sem parênteses; com nota, mostra a nota", () => {
    expect(formatFinding({ file: "a.jsx", line: 1, column: 1, prop: "gap", value: "7" })).toBe("a.jsx:1:1  gap=7");
    expect(formatFinding({ file: "a.jsx", line: 1, column: 1, prop: "gap", value: "7", note: "tokens-ok sem motivo" })).toBe(
      "a.jsx:1:1  gap=7  [tokens-ok sem motivo]",
    );
  });
});

describe("CLI (run)", () => {
  const make = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tokens-"));
    mkdirSync(path.join(dir, "src/ui/features/dashboard"), { recursive: true });
    mkdirSync(path.join(dir, "src/ui/pages"), { recursive: true });
    writeFileSync(path.join(dir, "src/ui/features/dashboard/A.jsx"), "export const a = { fontSize: 13, gap: 7 };\n");
    writeFileSync(path.join(dir, "src/ui/features/dashboard/A.test.jsx"), "export const a = { fontSize: 13 };\n");
    writeFileSync(path.join(dir, "src/ui/features/dashboard/notes.md"), "fontSize: 13\n");
    writeFileSync(path.join(dir, "src/ui/pages/DashboardPage.jsx"), "export const b = { color: '#fff' };\n");
    writeFileSync(path.join(dir, "src/ui/pages/Other.jsx"), "export const c = { color: '#fff' };\n");
    return dir;
  };

  it("sem argumentos varre dashboard e DashboardPage, sai com 1", () => {
    const dir = make();
    const r = run([], { cwd: dir, index });
    expect(r.code).toBe(1);
    expect(r.out.split("\n").filter(Boolean)).toEqual([
      "src/ui/features/dashboard/A.jsx:1:30  fontSize=13  (sugestão: token TYPE.support, TYPE.supportStrong, TYPE.link)",
      "src/ui/features/dashboard/A.jsx:1:39  gap=7",
      "src/ui/pages/DashboardPage.jsx:1:28  color=#fff  (sugestão: token T.surface)",
      "3 achados em 2 arquivos",
    ]);
  });

  it("aceita caminho e glob", () => {
    const dir = make();
    expect(run(["src/ui/pages/*.jsx"], { cwd: dir, index }).out).toMatch(/Other\.jsx/);
    expect(run(["src/ui/pages/Other.jsx"], { cwd: dir, index }).out).not.toMatch(/DashboardPage/);
  });

  it("--max tolera dívida: sai 0 até N, 1 acima", () => {
    const dir = make();
    expect(run(["--max", "3"], { cwd: dir, index }).code).toBe(0);
    expect(run(["--max", "2"], { cwd: dir, index }).code).toBe(1);
  });

  it("--json devolve total e achados", () => {
    const dir = make();
    const r = run(["--json"], { cwd: dir, index });
    const j = JSON.parse(r.out);
    expect(j.total).toBe(3);
    expect(j.findings[2]).toMatchObject({ file: "src/ui/pages/DashboardPage.jsx", line: 1, prop: "color", suggestion: "T.surface" });
    expect(r.code).toBe(1);
  });

  it("sem achados sai 0", () => {
    const dir = make();
    expect(run(["src/ui/features/dashboard/notes.md"], { cwd: dir, index }).code).toBe(0);
  });

  it("arquivo que não parseia sai com 2", () => {
    const dir = make();
    writeFileSync(path.join(dir, "src/ui/pages/Bad.jsx"), "const = ;");
    const r = run(["src/ui/pages/Bad.jsx"], { cwd: dir, index });
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/Bad\.jsx/);
  });

  it("DEFAULT_PATHS inclui as pastas de Cartões", () => {
    expect(DEFAULT_PATHS).toEqual(
      expect.arrayContaining(["cards", "cardHome", "cardDetail", "cardTransactions", "cardCommitments"].map((d) => `src/ui/features/${d}/**`)),
    );
  });

  it("DEFAULT_PATHS inclui a Carteira de Investimentos (pasta, subpastas de Minhas Contas e as 6 páginas)", () => {
    expect(DEFAULT_PATHS).toEqual(
      expect.arrayContaining([
        "src/ui/features/portfolio/**",
        "src/ui/features/accounts/overview/**",
        "src/ui/features/accounts/detail/**",
        ...["InvestmentsPage", "InvestmentCreatePage", "IdleDeclarationPage", "InvestmentDetailPage", "PortfolioCheckPage", "AccountDetailPage"].map((n) => `src/ui/pages/${n}.jsx`),
      ]),
    );
  });

  it("caminho padrão da Carteira que ainda não existe é pulado em silêncio; ao existir, entra na varredura", () => {
    const dir = make();
    expect(run([], { cwd: dir, index }).out).not.toMatch(/não encontrado/);
    mkdirSync(path.join(dir, "src/ui/features/portfolio/home"), { recursive: true });
    writeFileSync(path.join(dir, "src/ui/features/portfolio/home/H.jsx"), "export const h = { fontSize: 13 };\n");
    expect(run([], { cwd: dir, index }).out).toMatch(/portfolio\/home\/H\.jsx:1:/);
  });

  it("pasta padrão de Cartões que ainda não existe é pulada em silêncio; caminho explícito inexistente continua erro", () => {
    const dir = make();
    const r = run([], { cwd: dir, index });
    expect(r.out).not.toMatch(/não encontrado/);
    expect(r.code).toBe(1);
    expect(JSON.parse(run(["--json"], { cwd: dir, index }).out).errors).toEqual([]);
    const explicit = run(["src/ui/features/cards/**"], { cwd: dir, index });
    expect(explicit.code).toBe(2);
    expect(explicit.out).toMatch(/src\/ui\/features\/cards\/\*\*: caminho não encontrado/);
  });

  it("pasta nova que passa a existir entra na varredura padrão", () => {
    const dir = make();
    mkdirSync(path.join(dir, "src/ui/features/cardHome"), { recursive: true });
    writeFileSync(path.join(dir, "src/ui/features/cardHome/H.jsx"), "export const h = { fontSize: 13 };\n");
    expect(run([], { cwd: dir, index }).out).toMatch(/cardHome\/H\.jsx:1:/);
  });
});
