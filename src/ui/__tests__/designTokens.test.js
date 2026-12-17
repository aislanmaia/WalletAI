import { describe, expect, it } from "vitest";
import * as tokens from "../tokens";
import * as typography from "../typography";

/**
 * Trava os tokens de design da Visão Geral (pacote 13a, spec: ESCALA.md).
 *
 * Duas garantias:
 *  1. Nada que existia no commit base (51ca598, feat/visao-geral) mudou de valor
 *     nem sumiu: `BASE_*` abaixo é uma cópia congelada daquele commit.
 *  2. Todo token ACRESCENTADO tem o valor exato da spec. Se alguém criar uma chave
 *     nova em `T` sem registrá-la aqui, o teste falha (toEqual sobre o conjunto).
 */

const BASE_T = {
  bg: "#F8F7F5",
  surface: "#FFFFFF",
  surfaceHov: "#F9FAFB",
  border: "#E2E5EA",
  borderHov: "#D1D5DB",
  ink: "#0F0F0D",
  inkMid: "#374151",
  inkLight: "#4B5563",
  inkGhost: "#646E7C",
  inkFaint: "#9CA3AF",
  categoryNeutral: "#6B7280",
  blue: "#2563EB",
  blueLight: "#EFF6FF",
  blueBar: "#60A5FA",
  red: "#DC2626",
  redLight: "#FEF2F2",
  redBar: "#F87171",
  green: "#059669",
  greenLight: "#ECFDF5",
  greenBar: "#34D399",
  greenBorder: "#A7F3D0",
  greenDeep: "#047857",
  amberDeep: "#B45309",
  redDeep: "#B91C1C",
  amber: "#D97706",
  amberLight: "#FFFBEB",
  amberBar: "#FBBF24",
  amberBorder: "#FDE68A",
  purple: "#7C3AED",
  purpleLight: "#F5F3FF",
  purpleBar: "#A78BFA",
  grayLight: "#F3F4F6",
  darkBg: "#1A1A2E",
  darkText: "#F1F5F9",
  darkMuted: "#94A3B8",
  darkPurple: "#C4B5FD",
  darkRed: "#F87171",
  sm: "0 1px 2px rgba(0,0,0,0.05)",
  md: "0 4px 12px rgba(0,0,0,0.07)",
  lg: "0 8px 28px rgba(0,0,0,0.10)",
  xl: "0 16px 48px rgba(0,0,0,0.14)",
  dark: "0 8px 32px rgba(0,0,0,0.35)",
};
const BASE_G = { fontFamily: "'Geist', 'DM Sans', system-ui, sans-serif" };
const BASE_S = { fontFamily: "'Instrument Serif', Georgia, serif", fontStyle: "italic" };
const BASE_NUM = { fontVariantNumeric: "tabular-nums" };
const BASE_MONEY = { ...BASE_G, ...BASE_NUM };

const FONT = { fontFamily: "'Geist', 'DM Sans', system-ui, sans-serif", fontVariantNumeric: "tabular-nums" };

describe("tokens existentes: nenhum mudou", () => {
  it.each(Object.entries(BASE_T))("T.%s = %s", (key, value) => {
    expect(tokens.T[key]).toBe(value);
  });

  it("familias de fonte, dinheiro e alvo de toque intactos", () => {
    expect(typography.G).toEqual(BASE_G);
    expect(typography.S).toEqual(BASE_S);
    expect(typography.NUM).toEqual(BASE_NUM);
    expect(typography.MONEY).toEqual(BASE_MONEY);
    expect(tokens.TOUCH_TARGET).toBe(44);
  });
});

describe("T: cores e sombras novas da Visão Geral", () => {
  it("so existem as chaves acrescentadas esperadas, com os valores da spec", () => {
    const added = Object.fromEntries(Object.entries(tokens.T).filter(([k]) => !(k in BASE_T)));
    expect(added).toEqual({
      // texto de "Atenção" (E7)
      amberInk: "#92400E",
      // hover de link e opção escolhida (E12)
      blueDeep: "#1D4ED8",
      // degradê do card principal (Owner 29/11: verde #E6F5EC, âmbar #FCEFD2)
      gradRed: "#FBE3E3",
      gradAmber: "#FCEFD2",
      gradGreen: "#E6F5EC",
      // sombras (E11)
      drawer: "0 16px 48px rgba(0,0,0,0.10)",
      sheet: "0 -8px 32px rgba(0,0,0,0.12)",
      pop: "0 6px 18px rgba(15,15,13,0.18)",
      panel: "0 12px 32px rgba(15,15,13,0.14)",
      // véu atrás de gaveta, folha e modal (E13)
      scrim: "rgba(15,15,13,0.35)",
      // visão do cliente (spec "Consultor no painel do cliente", seção 2)
      purpleDark: "#5B21B6",
      purpleBorder: "#DDD6FE",
      // Cartões (FE-F01); valores e testes próprios em cardsTokens.test.js
      scrimDeep: "rgba(15,15,13,0.66)",
      teal: "#14B8A6",
      tealBar: "#99F6E4",
      tealDeep: "#0F766E",
      purpleNight: "#4C1D95",
      purpleSoft: "#C4B5FD",
      redBorder: "#FECACA",
      blueBorder: "#BFDBFE",
      lift: "0 24px 48px rgba(15,15,13,0.35)",
      // Carteira de Investimentos (SPEC-telas A2; 00-escala.md §3): fatia "Outros", nunca texto
      rose: "#DB2777",
    });
  });
});

describe("escalas numéricas", () => {
  it("SPACE: 2 4 6 8 10 12 14 16 20 24 28 (18 e 22 absorvidos)", () => {
    expect(Object.keys(tokens.SPACE)).toEqual(["2", "4", "6", "8", "10", "12", "14", "16", "20", "24", "28"]);
    expect(Object.values(tokens.SPACE)).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28]);
  });

  it("CARD_PAD: 20x22 no computador, 14x16 no celular, 24x28 no card principal (18 no celular)", () => {
    expect(tokens.CARD_PAD).toEqual({ desktop: "20px 22px", mobile: "14px 16px", main: "24px 28px", mainMobile: "18px" });
  });

  it("RADIUS por papel", () => {
    expect(tokens.RADIUS).toEqual({
      pill: 999,
      card: 16,
      control: 10,
      controlSm: 9,
      chip: 12,
      option: 8,
      panel: 14,
      modal: 18,
      swatch: 2,
      drawer: "16px 0 0 16px",
      sheet: "20px 20px 0 0",
      // Cartões (FE-F01)
      walletCard: 18,
      barTop: "8px 8px 3px 3px",
      barTopSm: "6px 6px 2px 2px",
      barTopXs: "3px 3px 1px 1px",
      sm: 4,
    });
  });

  it("BAR_H: fatura 6, categoria 8, renda 10 (8 no celular) e marca de hoje 2x16", () => {
    expect(tokens.BAR_H).toEqual({ invoice: 6, category: 8, income: 10, incomeMobile: 8, split: 12, thin: 4 });
    expect(tokens.BAR_TODAY_MARK).toEqual({ width: 2, height: 16, top: -4 });
  });

  it("SIZE: chip de cartão 52 (48 no celular), gatilho do período 250x48, dica 260", () => {
    expect(tokens.SIZE).toEqual({
      cardChipHeight: 52,
      cardChipHeightMobile: 48,
      periodTriggerWidth: 250,
      periodTriggerHeight: 48,
      tipWidth: 260,
      // Cartões (FE-F01)
      categoryPillMax: 160,
      swatch: 8,
      swatchMd: 10,
      swatchLg: 12,
      alertTagCol: 72,
      donut: 132,
      donutRing: 22,
      drawerW: 460,
      purchaseDrawer: 480,
      dialog: 500,
      dialogWide: 560,
      parcelChart: { h: 210, hMobile: 120, barPct: 72, barMax: 160, barWMax: 112, top: 30 },
      miniChart: { w: 54, h: 22, bar: 6 },
      historyChart: { h: 220, hMobile: 140 },
      debtChart: { h: 220, hMobile: 140 },
    });
    // um gráfico, uma altura: debtChart é apelido do mesmo objeto
    expect(tokens.SIZE.debtChart).toBe(tokens.SIZE.historyChart);
    expect(Object.isFrozen(tokens.SIZE.historyChart)).toBe(true);
  });

  it("os objetos novos são congelados", () => {
    for (const o of [tokens.SPACE, tokens.CARD_PAD, tokens.RADIUS, tokens.BAR_H, tokens.BAR_TODAY_MARK, tokens.SIZE, typography.TYPE, typography.MONEY_SIZES]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });
});

describe("cardGradient: parada em 55% para todas as cores", () => {
  it.each([
    ["verde", "#E6F5EC"],
    ["âmbar", "#FCEFD2"],
    ["vermelho", "#FBE3E3"],
  ])("%s", (_n, tone) => {
    expect(tokens.cardGradient(tone)).toBe(`radial-gradient(120% 160% at 0% 0%, ${tone} 0%, #FFFFFF 55%)`);
  });

  it("no celular a elipse é 120% x 120%", () => {
    expect(tokens.cardGradient("#E6F5EC", true)).toBe("radial-gradient(120% 120% at 0% 0%, #E6F5EC 0%, #FFFFFF 55%)");
  });
});

describe("MONEY_SIZES: escala de dinheiro (E9)", () => {
  it("herói 52 (40 no celular), KPI 22 (16), figura 20, linha 14", () => {
    expect(typography.MONEY_SIZES).toEqual({
      hero: { ...FONT, fontSize: 52, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.03em" },
      heroMobile: { ...FONT, fontSize: 40, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.03em" },
      kpi: { ...FONT, fontSize: 22, fontWeight: 600, lineHeight: 1.1 },
      kpiMobile: { ...FONT, fontSize: 16, fontWeight: 600, lineHeight: 1.1 },
      figure: { ...FONT, fontSize: 20, fontWeight: 600, lineHeight: 1.1 },
      row: { ...FONT, fontSize: 14, fontWeight: 600, lineHeight: 1.5 },
      // Cartões (FE-F01)
      metric: { ...FONT, fontSize: 28, fontWeight: 600, lineHeight: 1.1, letterSpacing: "-0.02em" },
      display: { ...FONT, fontSize: 36, fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.02em" },
      invoice: { ...FONT, fontSize: 44, fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.02em" },
    });
  });
});

describe("TYPE: estilos tipográficos por papel (E3)", () => {
  it("cada papel: família, tamanho, peso e line-height da spec", () => {
    expect(typography.TYPE).toEqual({
      lead: { ...FONT, fontSize: 16, fontWeight: 400, lineHeight: 1.6 },
      kpiLabel: { ...FONT, fontSize: 12, fontWeight: 600, lineHeight: 1.5, letterSpacing: "0.06em", textTransform: "uppercase" },
      kpiLabelMobile: { ...FONT, fontSize: 11, fontWeight: 600, lineHeight: 1.5, letterSpacing: "0.06em", textTransform: "uppercase" },
      cardTitle: { ...FONT, fontSize: 16, fontWeight: 600, lineHeight: 1.2 },
      cardTitleMobile: { ...FONT, fontSize: 15, fontWeight: 600, lineHeight: 1.2 },
      drawerSubtitle: { ...FONT, fontSize: 14, fontWeight: 700, lineHeight: 1.5 },
      drawerTitle: { ...FONT, fontSize: 20, fontWeight: 700, lineHeight: 1.2 },
      sheetTitle: { ...FONT, fontSize: 17, fontWeight: 600, lineHeight: 1.2 },
      rowName: { ...FONT, fontSize: 14, fontWeight: 600, lineHeight: 1.5 },
      rowText: { ...FONT, fontSize: 14, fontWeight: 400, lineHeight: 1.5 },
      rowTextSheet: { ...FONT, fontSize: 15, fontWeight: 400, lineHeight: 1.5 },
      rowMeta: { ...FONT, fontSize: 12, fontWeight: 400, lineHeight: 1.5 },
      support: { ...FONT, fontSize: 13, fontWeight: 400, lineHeight: 1.5 },
      supportStrong: { ...FONT, fontSize: 13, fontWeight: 700, lineHeight: 1.5 },
      note: { ...FONT, fontSize: 12, fontWeight: 400, lineHeight: 1.5 },
      link: { ...FONT, fontSize: 13, fontWeight: 600, lineHeight: 1.5 },
      verdict: { ...FONT, fontSize: 11, fontWeight: 700, lineHeight: 1.5, letterSpacing: "0.02em" },
      stateTag: { ...FONT, fontSize: 12, fontWeight: 700, lineHeight: 1.5 },
      groupLabel: { ...FONT, fontSize: 12, fontWeight: 700, lineHeight: 1.5, textTransform: "uppercase" },
      tip: { ...FONT, fontSize: 12, fontWeight: 400, lineHeight: 1.5 },
      bubble: { ...FONT, fontSize: 12, fontWeight: 600, lineHeight: 1.5 },
      bubbleForecast: { ...FONT, fontSize: 11, fontWeight: 500, lineHeight: 1.5 },
      chipLabel: { ...FONT, fontSize: 12, fontWeight: 600, lineHeight: 1.5 },
      chipValue: { ...FONT, fontSize: 13, fontWeight: 600, lineHeight: 1.5 },
      // Cartões (FE-F01)
      largeTitle: { ...FONT, fontSize: 34, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.02em" },
      screenTitle: { ...FONT, fontSize: 28, fontWeight: 700, lineHeight: 1.3 },
      button: { ...FONT, fontSize: 14, fontWeight: 600, lineHeight: 1.5 },
      buttonSm: { ...FONT, fontSize: 13, fontWeight: 600, lineHeight: 1.5 },
      buttonMobile: { ...FONT, fontSize: 15, fontWeight: 600, lineHeight: 1.5 },
      buttonLg: { ...FONT, fontSize: 16, fontWeight: 600, lineHeight: 1.5 },
      emptyTitle: { ...FONT, fontSize: 30, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.02em" },
      emptyTitleMobile: { ...FONT, fontSize: 24, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.02em" },
      tab: { ...FONT, fontSize: 14, fontWeight: 500, lineHeight: 1.5 },
      input: { ...FONT, fontSize: 15, fontWeight: 500, lineHeight: 1.5 },
      inputMobile: { ...FONT, fontSize: 16, fontWeight: 400, lineHeight: 1.5 },
      navAction: { ...FONT, fontSize: 17, fontWeight: 500, lineHeight: 1.5 },
      tableHead: { ...FONT, fontSize: 11, fontWeight: 700, lineHeight: 1.5, textTransform: "uppercase" },
      caption: { ...FONT, fontSize: 11, fontWeight: 400, lineHeight: 1.5 },
      captionStrong: { ...FONT, fontSize: 11, fontWeight: 600, lineHeight: 1.5 },
      axisLabel: { ...FONT, fontSize: 11, fontWeight: 500, lineHeight: 1.5 },
      axisLabelActive: { ...FONT, fontSize: 11, fontWeight: 700, lineHeight: 1.5 },
      chartAxis: { ...FONT, fontSize: 10, fontWeight: 400, lineHeight: 1.5 },
      chartAxisActive: { ...FONT, fontSize: 10, fontWeight: 700, lineHeight: 1.5 },
    });
  });
});

describe("INVESTMENT_CLASS_COLOR: cores das classes da carteira (00-escala.md §2)", () => {
  it("chaves = asset_class do servidor, com os hex da escala aprovada", () => {
    expect(tokens.INVESTMENT_CLASS_COLOR).toEqual({
      fixed_income: "#2563EB",
      equity: "#A78BFA",
      fund: "#14B8A6",
      crypto: "#D97706",
      other: "#DB2777",
      unspecified: "#6B7280",
    });
    expect(Object.isFrozen(tokens.INVESTMENT_CLASS_COLOR)).toBe(true);
  });

  it("vêm dos tokens T (nenhum hex solto) e nenhuma cor se repete", () => {
    const c = tokens.INVESTMENT_CLASS_COLOR;
    expect(c).toEqual({
      fixed_income: tokens.T.blue,
      equity: tokens.T.purpleBar,
      fund: tokens.T.teal,
      crypto: tokens.T.amber,
      other: tokens.T.rose,
      unspecified: tokens.T.categoryNeutral,
    });
    expect(new Set(Object.values(c)).size).toBe(6);
  });

  it("verde e vermelho ficam fora (não sugerem bom/ruim) e o único cinza é o de 'tipo a informar'", () => {
    const used = Object.values(tokens.INVESTMENT_CLASS_COLOR);
    const forbidden = [tokens.T.green, tokens.T.greenBar, tokens.T.greenDeep, tokens.T.red, tokens.T.redBar, tokens.T.redDeep, tokens.T.inkGhost, tokens.T.inkFaint, tokens.T.inkLight, tokens.T.inkMid];
    for (const hex of forbidden) expect(used).not.toContain(hex);
    expect(tokens.INVESTMENT_CLASS_COLOR.unspecified).toBe(tokens.T.categoryNeutral);
  });
});
