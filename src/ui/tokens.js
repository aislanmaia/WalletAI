/** Tokens hex da UI da Fincla. Fonte da verdade — nada espelha isto aqui. */
export const T = {
  bg: "#F8F7F5",
  surface: "#FFFFFF",
  surfaceHov: "#F9FAFB",
  border: "#E2E5EA",
  borderHov: "#D1D5DB",
  ink: "#0F0F0D",
  inkMid: "#374151",
  inkLight: "#4B5563",
  // WCAG 1.4.3 (texto): #9CA3AF (era) dava ~2.5:1 sobre branco/bg — reprova o
  // mínimo de 4.5:1. #646E7C passa com folga nas 3 superfícies onde aparece
  // como TEXTO: 5.17:1 sobre surface (#FFFFFF), 4.83:1 sobre bg (#F8F7F5),
  // 4.70:1 sobre grayLight (#F3F4F6) — a revisão adversarial pegou #6B7280
  // (tentativa anterior) reprovando 4.39:1 nessa terceira combinação.
  inkGhost: "#646E7C",
  // Uso DECORATIVO/inativo (WCAG 1.4.3 não se aplica a não-texto; 1.4.11
  // isenta componentes inativos): fundo de CTA desabilitado, alça de sheet,
  // preenchimento de barra, ponto de status. Mantém o tom original claro —
  // escurecer aqui fazia um botão desabilitado ler como "quase habilitado".
  // Nunca use para texto: reprova 1.4.3 (é o #9CA3AF original).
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
  // Tons fortes: fundo sólido de balão com texto branco (contraste >= 5:1; o tom base não chega no âmbar).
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
  /** Visão do cliente (consultor): texto roxo escuro e borda roxa. */
  purpleDark: "#5B21B6",
  purpleBorder: "#DDD6FE",
  grayLight: "#F3F4F6",
  darkBg: "#1A1A2E",
  darkText: "#F1F5F9",
  darkMuted: "#94A3B8",
  darkPurple: "#C4B5FD",
  darkRed: "#F87171",
  sm: "0 1px 2px rgba(0,0,0,0.05)",
  md: "0 4px 12px rgba(0,0,0,0.07)",
  lg: "0 8px 28px rgba(0,0,0,0.10)",
  // Sombra de painel flutuante (drawer). Portada da referência `cons-shared.jsx`.
  xl: "0 16px 48px rgba(0,0,0,0.14)",
  dark: "0 8px 32px rgba(0,0,0,0.35)",

  // --- Visão Geral (pacote 13a; spec: ESCALA.md). Só acrescenta; nada acima mudou. ---
  /** Texto da etiqueta "Atenção" (fundo `amberLight`). Distinto de `amberDeep` (balão). */
  amberInk: "#92400E",
  /** Hover de link e texto da opção escolhida no seletor (fundo `blueLight`). */
  blueDeep: "#1D4ED8",
  /** Ponto de partida do degradê do card principal, por estado (ver `cardGradient`). */
  gradRed: "#FBE3E3",
  gradAmber: "#FCEFD2",
  gradGreen: "#E6F5EC",
  /** Sombras por papel: gaveta, folha (celular), balão/dica e painel suspenso. Card não tem sombra. */
  drawer: "0 16px 48px rgba(0,0,0,0.10)",
  sheet: "0 -8px 32px rgba(0,0,0,0.12)",
  pop: "0 6px 18px rgba(15,15,13,0.18)",
  panel: "0 12px 32px rgba(15,15,13,0.14)",
  /** Véu atrás de gaveta, folha e modal. */
  scrim: "rgba(15,15,13,0.35)",

  // --- Cartões (épico #385, FE-F01). Só acrescenta; nada acima mudou de valor. ---
  /** Véu da vitrine de cartões (mais denso que `scrim`). */
  scrimDeep: "rgba(15,15,13,0.66)",
  /** Assinaturas: barra do topo, gráfico e legenda (T134). */
  teal: "#14B8A6",
  tealBar: "#99F6E4",
  tealDeep: "#0F766E",
  /** Parcelas: da fatura atual / futuras no gráfico. */
  purpleNight: "#4C1D95",
  // T134: repete de propósito o hex de `darkPurple` (#C4B5FD). Papéis diferentes: `darkPurple` é
  // texto sobre fundo escuro; `purpleSoft` é série de gráfico (parcelas futuras). Alias de cor, não de papel.
  purpleSoft: "#C4B5FD",
  /** Borda destrutiva e borda do "Editar" rápido (T135). */
  redBorder: "#FECACA",
  blueBorder: "#BFDBFE",
  /** Sombra do cartão que salta na carteira. */
  lift: "0 24px 48px rgba(15,15,13,0.35)",

  // --- Carteira de Investimentos (SPEC-telas A2). Só acrescenta; nada acima mudou de valor. ---
  /** Fatia "Outros" da carteira: SÓ quadradinho e fatia, nunca texto (5ª matiz livre, sem verde/vermelho/cinza). */
  rose: "#DB2777",
};

/** Escala de espaçamento da Visão Geral (px). Use `SPACE[10]`. 18 e 22 não existem: viram 20 (22 só em `CARD_PAD`). */
export const SPACE = Object.freeze({ 2: 2, 4: 4, 6: 6, 8: 8, 10: 10, 12: 12, 14: 14, 16: 16, 20: 20, 24: 24, 28: 28 });

/** Padding de card da Visão Geral: comum (computador / celular) e card principal (computador / celular). */
export const CARD_PAD = Object.freeze({ desktop: "20px 22px", mobile: "14px 16px", main: "24px 28px", mainMobile: "18px" });

/** Raios por papel. `drawer` e `sheet` são strings de 4 cantos. */
export const RADIUS = Object.freeze({
  pill: 999,
  card: 16,
  control: 10,
  controlSm: 9,
  chip: 12,
  option: 8,
  panel: 14,
  modal: 18,
  swatch: 2,
  /** Cartões (FE-F01): arte do cartão, topo das barras (G, P, PP), caixas de seleção. */
  walletCard: 18,
  barTop: "8px 8px 3px 3px",
  barTopSm: "6px 6px 2px 2px",
  barTopXs: "3px 3px 1px 1px",
  sm: 4,
  drawer: "16px 0 0 16px",
  sheet: "20px 20px 0 0",
});

/** Altura (px) das barras de progresso por papel. */
export const BAR_H = Object.freeze({ invoice: 6, category: 8, income: 10, incomeMobile: 8, split: 12, thin: 4 });

/** Marca de "hoje" sobre a barra de renda (cor `T.ink`); `top` negativo a centraliza na barra. */
export const BAR_TODAY_MARK = Object.freeze({ width: 2, height: 16, top: -4 });

const HISTORY_CHART = Object.freeze({ h: 220, hMobile: 140 });

/** Medidas fixas de componentes da Visão Geral (px), da prancha inteira (E18, E20). */
export const SIZE = Object.freeze({
  cardChipHeight: 52, cardChipHeightMobile: 48, periodTriggerWidth: 250, periodTriggerHeight: 48,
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
  parcelChart: Object.freeze({ h: 210, hMobile: 120, barPct: 72, barMax: 160, barWMax: 112, top: 30 }), // barWMax: teto da largura da barra fora do celular (Owner 04/12, 2560 com 2 barras)
  miniChart: Object.freeze({ w: 54, h: 22, bar: 6 }),
  // Gráfico mês a mês (Dívidas: “Quanto falta do valor emprestado”; Carteira: instituição, conta corrente, investimento).
  historyChart: HISTORY_CHART,
  // Apelido de `historyChart` (um gráfico, uma altura): Dívidas segue lendo `SIZE.debtChart`.
  debtChart: HISTORY_CHART,
});

/**
 * Degradê radial do card principal. `tone` = `T.gradRed|gradAmber|gradGreen`.
 * Parada em 55% para todas as cores (Owner, 29/11). No celular a elipse é 120% x 120%.
 */
export const cardGradient = (tone, isMobile = false) =>
  `radial-gradient(${isMobile ? "120% 120%" : "120% 160%"} at 0% 0%, ${tone} 0%, ${T.surface} 55%)`;

/** A altura mínima de um alvo de toque no celular (WCAG 2.5.5 / diretrizes do iOS e do Android). */
export const TOUCH_TARGET = 44;

// ------------------------------------------------------------------ Cartões (épico #385, FE-F01)

/** Alturas de controle (px). `lg` = alvo de toque. */
export const CONTROL_H = Object.freeze({ xs: 32, sm: 36, md: 40, lg: TOUCH_TARGET, xl: 48, cta: 52 });

/** Padding das etiquetas `stateTag`. */
export const PILL_PAD = "3px 10px";

/** Carteira de cartões da tela inicial (px; `scaleStep`, `visible` sem unidade). */
export const WALLET = Object.freeze({ w: 380, h: 220, hMobile: 176, peek: 52, peekMobile: 40, scaleStep: 0.04, visible: 3, lift: 56 });

/** Colunas da tela inicial de cartões (px). */
export const LAYOUT = Object.freeze({ walletCol: 380, sideColXL: 480 });

/** Opacidades por papel. `forecast` = barras futuras. */
export const OPACITY = Object.freeze({ forecast: 0.42 });

/** Vitrine de cartões (px). */
export const SHOWCASE = Object.freeze({
  inset: Object.freeze({ top: 48, side: 88, bottom: 24 }),
  pad: "28px 72px 28px 28px",
  gapX: 20,
  gapY: 24,
  caption: 44,
  maxCard: 380,
  minCard: 8,
  band: 80,
});

/** Texto e controles sobre a arte do cartão e a vitrine: brancos com alfa (rgba de `T.surface`). */
export const ON_DARK = Object.freeze({
  chip: "rgba(255,255,255,0.22)",
  decoA: "rgba(255,255,255,0.1)",
  decoB: "rgba(255,255,255,0.07)",
  muted: "rgba(255,255,255,0.85)",
  btn: "rgba(255,255,255,0.14)",
  btnHover: "rgba(255,255,255,0.26)",
  dot: "rgba(255,255,255,0.35)",
});

/** Movimento (SPEC §2.M): durações em ms, curvas CSS e limiares de gesto. */
export const MOTION = Object.freeze({
  duration: Object.freeze(Object.fromEntries([120, 140, 150, 160, 170, 180, 200, 220, 260, 300, 320, 380, 420, 460, 500, 700].map((ms) => [`d${ms}`, ms]))),
  ease: Object.freeze({
    easeOut: "cubic-bezier(0.23,1,0.32,1)",
    spring: "cubic-bezier(0.34,1.56,0.64,1)",
    inOut: "cubic-bezier(0.77,0,0.175,1)",
    pop: "cubic-bezier(0.34,1.32,0.64,1)",
    exit: "cubic-bezier(0.55,0,1,0.45)",
    sheet: "cubic-bezier(0.32,0.72,0,1)",
  }),
  holdMs: 450,
  dragPx: 36,
  swipePx: 40,
  wheelMs: 550,
  stagger: Object.freeze({ base: 25, small: 15 }),
});

// --- Cores vindas do dado (cartão / categoria). Mistura em RGB, calibrada pelo roxo #7C3AED (T78, T65). ---

const parseHex = (c) => {
  if (typeof c !== "string") return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (rgbArr) => `#${rgbArr.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const channelLin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * channelLin(r) + 0.7152 * channelLin(g) + 0.0722 * channelLin(b);
const contrastWithWhite = (rgbArr) => 1.05 / (luminance(rgbArr) + 0.05);
const baseRgb = (c) => parseHex(c) ?? parseHex(T.categoryNeutral);

const WHITE = [255, 255, 255];
const INK = parseHex(T.ink);
/** Parte de branco (ou de `T.ink`, em `strong`) misturada à cor-base, por tom. */
const TONE_MIX = Object.freeze({ mid: 0.4, light: 0.61, faint: 0.78, tint: 0.89 });
const STRONG_MIX = 0.41;

/**
 * Tom de uma cor do dado: "strong" | "mid" | "light" | "faint" | "tint". Cor nula/inválida parte de `T.categoryNeutral`.
 * `strong` é o tom de TEXTO: escurece (mais `T.ink`) até 4,5:1 sobre `T.surface`. `tint` é fundo (`T.ink` passa de 4,5:1 sobre ele).
 */
export const colorTone = (base, tone) => {
  const rgbArr = baseRgb(base);
  if (tone === "strong") {
    let t = STRONG_MIX;
    let out = mixRgb(rgbArr, INK, t);
    while (contrastWithWhite(out) < 4.5 && t < 1) {
      t = Math.min(1, t + 0.01);
      out = mixRgb(rgbArr, INK, t);
    }
    return toHex(out);
  }
  if (tone in TONE_MIX) return toHex(mixRgb(rgbArr, WHITE, TONE_MIX[tone]));
  return toHex(rgbArr);
};

/**
 * Lado escuro da arte: escurece e satura a cor do cartão, puxando para um marrom-vinho.
 * AJUSTADA AOS 3 PARES DA PRANCHA (Loja #F59E0B→#B45309, Principal #8B5CF6→#4C1D95, Travel #3B82F6→#1E3A8A,
 * ΔE2000 ≤ 3): os 6 números (0.693, 1.845, 0.34, alvo) vêm de ajuste numérico, não de uma regra de design.
 * Cores muito diferentes dessas (cinza, amarelo) não têm referência na prancha.
 */
const artDark = (rgbArr) => {
  const v = rgbArr.map((c) => c / 255);
  const m = (v[0] + v[1] + v[2]) / 3;
  const target = [0.256, 0.039, -0.035];
  return v.map((x, i) => 255 * Math.max(0, (m + (x - m) * 1.845) * 0.693 * (1 - 0.34) + target[i] * 0.34));
};

/** Degradê 135° da arte do cartão: a cor do cartão (claro) até o tom escuro derivado. Cor nula parte de `T.categoryNeutral`. */
export const cardArtGradient = (color) => {
  const light = parseHex(color) ? color.trim() : T.categoryNeutral;
  return `linear-gradient(135deg, ${light} 0%, ${toHex(artDark(baseRgb(color)))} 100%)`;
};

/** Brilho do hover do cartão: 45% da cor. Cor nula usa `T.categoryNeutral`. */
export const ringGlow = (color) => `0 0 18px 4px color-mix(in srgb, ${parseHex(color) ? color.trim() : T.categoryNeutral} 45%, transparent)`;

/**
 * Carteira de Investimentos: cor de cada classe (`asset_class` do servidor) na barra, na legenda, no gráfico e no
 * quadradinho da linha. Verde/vermelho ficam fora (não sugerem "bom/ruim") e `unspecified` é o ÚNICO cinza.
 * Escala aprovada: `qa/carteira-spec/00-escala.md` §2 (conferida por `escala-cores-check.py`).
 */
export const INVESTMENT_CLASS_COLOR = Object.freeze({
  fixed_income: T.blue,
  equity: T.purpleBar,
  fund: T.teal,
  crypto: T.amber,
  other: T.rose,
  unspecified: T.categoryNeutral,
});
