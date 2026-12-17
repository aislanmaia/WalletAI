#!/usr/bin/env node
/**
 * Acusa valores de estilo fora dos tokens (src/ui/tokens.js e typography.js).
 *
 *   node scripts/check-design-tokens.mjs [--json] [--max N] [caminhos ou globs...]
 *
 * Sem caminhos: DEFAULT_PATHS (dashboard, DashboardPage, as pastas de Cartões e Dívidas + StepProgress/MovementTag, a Carteira de Investimentos; pasta que ainda não existe é pulada).
 * Analisa pela AST (@babel/parser, já instalado). Exceção por linha:
 *   // tokens-ok: <motivo>      (o motivo é obrigatório)
 * Saída 0 = dentro do limite, 1 = achados acima de --max (padrão 0), 2 = erro de uso ou de sintaxe.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "@babel/parser";

const CARDS_PATHS = ["cards", "cardHome", "cardDetail", "cardTransactions", "cardCommitments"].map((d) => `src/ui/features/${d}/**`);
const DEBTS_PATHS = ["src/ui/features/debts/**", "src/ui/components/StepProgress.jsx", "src/ui/components/MovementTag.jsx"];
// Datas e fusos (épico #479): a fundação de fusos, o seletor e as telas de fuso (a pasta `features/timezone` nasce nos pacotes de tela).
const TIMEZONE_PATHS = ["src/ui/time/**", "src/ui/components/TimezonePicker.jsx", "src/ui/features/timezone/**"];
// Carteira de Investimentos (SPEC-telas A6): a pasta da carteira, as duas subpastas novas de Minhas Contas e as páginas novas (nascem com os pacotes de tela).
const PORTFOLIO_PATHS = [
  "src/ui/features/portfolio/**",
  "src/ui/features/accounts/overview/**",
  "src/ui/features/accounts/detail/**",
  ...["InvestmentsPage", "InvestmentCreatePage", "IdleDeclarationPage", "InvestmentDetailPage", "PortfolioCheckPage", "AccountDetailPage"].map((n) => `src/ui/pages/${n}.jsx`),
];
export const DEFAULT_PATHS = ["src/ui/features/dashboard/**", "src/ui/pages/DashboardPage.jsx", ...CARDS_PATHS, ...DEBTS_PATHS, ...TIMEZONE_PATHS, ...PORTFOLIO_PATHS];
// Caminhos padrão que podem ainda não existir (pasta/arquivo de épico em construção): pulados em silêncio.
const OPTIONAL_DEFAULTS = new Set([...CARDS_PATHS, ...DEBTS_PATHS, ...TIMEZONE_PATHS, ...PORTFOLIO_PATHS]);

const TYPE_PROPS = new Set(["fontSize", "fontWeight", "lineHeight", "letterSpacing"]);
const SPACE_PROP = /^(padding|margin)([A-Z]\w*)?$|^(gap|rowGap|columnGap)$/;
const RADIUS_PROP = /^border([A-Z][a-z]+){0,2}Radius$/;
const SIZE_PROPS = new Set(["width", "height"]);
const EXEMPT_STRINGS = new Set(["100%", "auto", "none"]);
const COLOR_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])|rgba?\([^)]*\)/g;
const TEST_FILE_RE = /(^|[\\/])(__tests__|test)[\\/]|\.(test|spec)\.[cm]?[jt]sx?$/;
const CODE_FILE_RE = /\.[cm]?[jt]sx?$/;

const isSpecProp = (p) => TYPE_PROPS.has(p) || SPACE_PROP.test(p) || RADIUS_PROP.test(p) || SIZE_PROPS.has(p) || p === "boxShadow";

// ---------------------------------------------------------------- índice de tokens

const normStr = (s) => {
  let v = String(s).toLowerCase().replace(/\s+/g, "");
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${[...v.slice(1)].map((c) => c + c).join("")}`;
  return v;
};

/** "13px" | 13 | "13" -> 13; qualquer outra coisa -> null. */
const toNumber = (v) => {
  if (typeof v === "number") return v;
  const m = /^(-?\d*\.?\d+)(px)?$/.exec(String(v).trim());
  return m ? Number(m[1]) : null;
};

const push = (map, key, name) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(name);
};

/** Lê os objetos exportados de tokens.js e typography.js e monta os mapas valor -> nomes de token. */
export function buildTokenIndex({ tokens = {}, typography = {} }) {
  const idx = {
    strings: new Map(), // cores e sombras de T, normalizadas
    space: new Map(), // número -> SPACE[n]
    cardPad: new Map(), // "20px 22px" normalizado -> CARD_PAD.x
    radius: new Map(), // número ou string normalizada -> RADIUS.x
    sizes: new Map(), // número -> SIZE.x, BAR_H.x...
    type: { fontSize: new Map(), fontWeight: new Map(), lineHeight: new Map(), letterSpacing: new Map() },
  };
  for (const [k, v] of Object.entries(tokens.T ?? {})) {
    if (typeof v === "string" && /^(#|rgba?\(|\d+ )|^\d/.test(v)) push(idx.strings, normStr(v), `T.${k}`);
  }
  for (const [k, v] of Object.entries(tokens.SPACE ?? {})) push(idx.space, v, `SPACE[${k}]`);
  for (const [k, v] of Object.entries(tokens.CARD_PAD ?? {})) push(idx.cardPad, normStr(v.replace(/px/g, "")), `CARD_PAD.${k}`);
  for (const [k, v] of Object.entries(tokens.RADIUS ?? {})) push(idx.radius, typeof v === "number" ? v : normStr(v), `RADIUS.${k}`);
  for (const group of ["SIZE", "BAR_H", "BAR_TODAY_MARK"]) {
    for (const [k, v] of Object.entries(tokens[group] ?? {})) if (typeof v === "number") push(idx.sizes, v, `${group}.${k}`);
  }
  if (typeof tokens.TOUCH_TARGET === "number") push(idx.sizes, tokens.TOUCH_TARGET, "TOUCH_TARGET");
  for (const group of ["TYPE", "MONEY_SIZES"]) {
    for (const [k, style] of Object.entries(typography[group] ?? {})) {
      for (const prop of TYPE_PROPS) {
        if (style[prop] === undefined) continue;
        push(idx.type[prop], prop === "letterSpacing" ? normStr(style[prop]) : Number(style[prop]), `${group}.${k}`);
      }
    }
  }
  return idx;
}

const join = (names) => (names?.length ? names.slice(0, 3).join(", ") : undefined);

function suggestFor(prop, text, index) {
  if (!index) return undefined;
  const raw = String(text).trim();
  if (prop === "boxShadow") return join(index.strings.get(normStr(raw)));
  if (TYPE_PROPS.has(prop)) {
    if (prop === "letterSpacing") return join(index.type.letterSpacing.get(normStr(raw)));
    const n = toNumber(raw);
    return n === null ? undefined : join(index.type[prop].get(n));
  }
  if (SPACE_PROP.test(prop)) {
    const whole = join(index.cardPad.get(normStr(raw.replace(/px/g, ""))));
    if (whole) return whole;
    const n = toNumber(raw);
    return n === null ? undefined : join(index.space.get(n));
  }
  if (RADIUS_PROP.test(prop)) {
    const n = toNumber(raw);
    return join(index.radius.get(n ?? normStr(raw)));
  }
  if (SIZE_PROPS.has(prop)) {
    const n = toNumber(raw);
    return n === null ? undefined : join(index.sizes.get(n));
  }
  return undefined;
}

// ---------------------------------------------------------------- regras de valor

/** Valor textual que fica fora dos tokens para uma propriedade "de escala"? */
function isOffScale(prop, text) {
  const t = String(text).trim();
  if (EXEMPT_STRINGS.has(t.toLowerCase())) return false;
  if (prop === "boxShadow") return t !== "";
  return (t.match(/-?\d*\.?\d+/g) ?? []).some((n) => Number(n) !== 0);
}

// ---------------------------------------------------------------- análise

const kebabToCamel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

function parseSource(source, file) {
  const ts = /\.[cm]?tsx?$/.test(file);
  return parse(source, {
    sourceType: "module",
    errorRecovery: false,
    allowReturnOutsideFunction: true,
    plugins: ts ? ["typescript", "jsx"] : ["jsx"],
  });
}

/** Folhas literais de uma expressão de valor: ignora identificadores, membros e chamadas. */
function literalsOf(node, out = []) {
  if (!node) return out;
  switch (node.type) {
    case "NumericLiteral":
    case "StringLiteral":
      out.push(node);
      break;
    case "UnaryExpression":
      if (node.operator === "-" && node.argument.type === "NumericLiteral") out.push(node);
      break;
    case "TemplateLiteral":
      for (const q of node.quasis) out.push(q);
      for (const e of node.expressions) literalsOf(e, out);
      break;
    case "ConditionalExpression":
      literalsOf(node.consequent, out);
      literalsOf(node.alternate, out);
      break;
    case "LogicalExpression":
      literalsOf(node.left, out);
      literalsOf(node.right, out);
      break;
    case "ParenthesizedExpression":
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
      literalsOf(node.expression, out);
      break;
    default:
  }
  return out;
}

const textOf = (node, source) => {
  if (node.type === "StringLiteral") return node.value;
  if (node.type === "TemplateElement") return node.value.cooked ?? node.value.raw;
  return source.slice(node.start, node.end);
};

const lineStartsOf = (source) => {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return starts;
};

function positionOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - starts[lo] + 1 };
}

/**
 * Analisa um fonte JS/JSX/TS e devolve os achados `{ file, line, column, prop, value, suggestion?, note? }`,
 * já sem as linhas cobertas por `// tokens-ok: <motivo>`. Arquivo de teste devolve [].
 * Lança o erro do parser se o fonte não compilar.
 */
export function analyzeSource(source, { file = "input.jsx", index } = {}) {
  if (TEST_FILE_RE.test(file.replace(/\\/g, "/"))) return [];
  const ast = parseSource(source, file);
  const starts = lineStartsOf(source);
  const raw = [];
  const consumed = new Set(); // nós de texto já tratados (não repetir a varredura de cor)

  const add = (offset, prop, value) => {
    const { line, column } = positionOf(starts, offset);
    const suggestion = suggestFor(prop, value, index) ?? (prop === "color" || COLOR_RE.test(value) ? colorSuggestion(value, index) : undefined);
    COLOR_RE.lastIndex = 0;
    raw.push({ file, line, column, prop, value: String(value), ...(suggestion ? { suggestion } : {}), offset });
  };

  /** Texto fonte do literal -> deslocamento do primeiro caractere do conteúdo. */
  const contentStart = (node) => (node.type === "StringLiteral" ? node.start + 1 : node.start);
  const hasEscapes = (node) => node.type === "StringLiteral" && source.slice(node.start + 1, node.end - 1) !== node.value;

  const colorScan = (node, prop) => {
    if (consumed.has(node)) return;
    const text = textOf(node, source);
    for (const m of text.matchAll(COLOR_RE)) {
      const off = hasEscapes(node) ? node.start : contentStart(node) + m.index;
      add(off, prop, m[0]);
    }
  };

  /** Propriedade "de escala" com um literal. */
  const scaleCheck = (prop, node) => {
    consumed.add(node);
    if (node.type === "NumericLiteral" || node.type === "UnaryExpression") {
      const t = source.slice(node.start, node.end);
      if (isOffScale(prop, t)) add(node.start, prop, t);
      return;
    }
    const t = textOf(node, source);
    if (node.type === "StringLiteral" && !isOffScale(prop, t)) return;
    if (node.type === "TemplateElement" && !isOffScale(prop, t)) return;
    if (t.trim() === "") return;
    add(contentStart(node), prop, t.trim());
  };

  /** Declarações CSS dentro de template (styled/css/<style>). */
  const cssTemplate = (tpl) => {
    let text = "";
    const map = []; // índice no texto -> deslocamento no fonte
    tpl.quasis.forEach((q, i) => {
      const cooked = q.value.cooked ?? q.value.raw;
      for (let k = 0; k < cooked.length; k++) map.push(q.start + k);
      text += cooked;
      if (i < tpl.quasis.length - 1) {
        text += "\u0000";
        map.push(q.end);
      }
      consumed.add(q);
    });
    for (const m of text.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/g)) {
      const prop = kebabToCamel(m[1]);
      const valueStart = m.index + m[0].length - m[2].length;
      const value = m[2];
      const lead = value.length - value.trimStart().length;
      const trimmed = value.trim();
      if (trimmed.includes("\u0000")) continue;
      const at = (i) => map[valueStart + lead + i] ?? map[valueStart];
      if (isSpecProp(prop)) {
        if (isOffScale(prop, trimmed)) add(at(0), prop, trimmed);
      } else {
        for (const c of trimmed.matchAll(COLOR_RE)) add(at(c.index), prop, c[0]);
      }
    }
  };

  const visit = (node, ctxProp) => {
    if (!node || typeof node.type !== "string") return;
    switch (node.type) {
      case "ObjectProperty": {
        const key = node.key;
        const name = !node.computed && (key.type === "Identifier" ? key.name : key.type === "StringLiteral" ? key.value : null);
        if (name) {
          if (isSpecProp(name)) for (const lit of literalsOf(node.value)) scaleCheck(name, lit);
          visit(node.value, name);
        } else {
          visit(node.key, ctxProp);
          visit(node.value, ctxProp);
        }
        return;
      }
      case "JSXAttribute": {
        const name = node.name.type === "JSXIdentifier" ? node.name.name : node.name.name?.name;
        if (node.value) visit(node.value, name);
        return;
      }
      case "TaggedTemplateExpression":
        cssTemplate(node.quasi);
        for (const e of node.quasi.expressions) visit(e, ctxProp);
        visit(node.tag, ctxProp);
        return;
      case "JSXElement": {
        const open = node.openingElement.name;
        if (open.type === "JSXIdentifier" && open.name === "style") {
          for (const child of node.children) {
            if (child.type === "JSXExpressionContainer" && child.expression.type === "TemplateLiteral") cssTemplate(child.expression);
          }
        }
        break;
      }
      case "ImportDeclaration":
      case "ExportAllDeclaration":
        return;
      case "ExportNamedDeclaration":
        if (!node.declaration) return;
        break;
      case "StringLiteral":
      case "TemplateElement":
        colorScan(node, ctxProp ?? "color");
        return;
      default:
    }
    for (const k of Object.keys(node)) {
      if (k === "loc" || k === "start" || k === "end" || k === "extra" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
      const v = node[k];
      if (Array.isArray(v)) for (const c of v) visit(c, ctxProp);
      else if (v && typeof v === "object") visit(v, ctxProp);
    }
  };
  visit(ast.program, undefined);

  return applyExceptions(raw, ast.comments ?? [], source)
    .sort((a, b) => a.offset - b.offset)
    .map(({ offset, ...f }) => f);
}

function colorSuggestion(value, index) {
  if (!index) return undefined;
  COLOR_RE.lastIndex = 0;
  return join(index.strings.get(normStr(value)));
}

/** `// tokens-ok: motivo` na mesma linha, ou sozinho na linha de cima. */
function applyExceptions(findings, comments, source) {
  if (!findings.length) return findings;
  const lines = source.split("\n");
  const byLine = new Map();
  for (const c of comments) {
    const body = c.value.trim();
    if (!/^tokens-ok\b/.test(body)) continue;
    const reason = /^tokens-ok:\s*(\S[\s\S]*)$/.exec(body)?.[1];
    const startLine = c.loc.start.line;
    const endLine = c.loc.end.line;
    const before = (lines[startLine - 1] ?? "").slice(0, c.loc.start.column);
    const own = /^\s*\{?\s*$/.test(before);
    const entry = { ok: Boolean(reason) };
    for (let l = startLine; l <= endLine; l++) byLine.set(`same:${l}`, [...(byLine.get(`same:${l}`) ?? []), entry]);
    if (own) byLine.set(`next:${endLine + 1}`, [...(byLine.get(`next:${endLine + 1}`) ?? []), entry]);
  }
  const out = [];
  for (const f of findings) {
    const hits = [...(byLine.get(`same:${f.line}`) ?? []), ...(byLine.get(`next:${f.line}`) ?? [])];
    if (hits.some((h) => h.ok)) continue;
    out.push(hits.length ? { ...f, note: "tokens-ok sem motivo" } : f);
  }
  return out;
}

export function formatFinding(f) {
  let s = `${f.file}:${f.line}:${f.column}  ${f.prop}=${f.value}`;
  if (f.suggestion) s += `  (sugestão: token ${f.suggestion})`;
  if (f.note) s += `  [${f.note}]`;
  return s;
}

// ---------------------------------------------------------------- arquivos e CLI

const toPosix = (p) => p.split(path.sep).join("/");

function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Expande caminhos/globs em arquivos de código (sem testes). Devolve { files, missing }. */
function expandPaths(args, cwd) {
  const files = new Set();
  const missing = [];
  for (const arg of args) {
    if (/[*?]/.test(arg)) {
      const parts = toPosix(arg).split("/");
      const fixed = [];
      for (const p of parts) {
        if (/[*?]/.test(p)) break;
        fixed.push(p);
      }
      const base = path.resolve(cwd, fixed.join("/") || ".");
      const re = globToRegex(toPosix(arg).replace(/\/$/, ""));
      const reDir = /\/\*\*$/.test(toPosix(arg)) ? globToRegex(`${toPosix(arg)}/**`.replace(/\/\*\*\/\*\*$/, "/**")) : null;
      let all = [];
      try {
        all = walk(base);
      } catch {
        missing.push(arg);
        continue;
      }
      for (const f of all) {
        const rel = toPosix(path.relative(cwd, f));
        if (re.test(rel) || reDir?.test(rel)) files.add(f);
      }
      continue;
    }
    const full = path.resolve(cwd, arg);
    let st;
    try {
      st = statSync(full);
    } catch {
      missing.push(arg);
      continue;
    }
    for (const f of st.isDirectory() ? walk(full) : [full]) files.add(f);
  }
  return {
    files: [...files].filter((f) => CODE_FILE_RE.test(f) && !TEST_FILE_RE.test(toPosix(f))).sort(),
    missing,
  };
}

function parseArgs(argv) {
  const opts = { json: false, max: 0, paths: [], error: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") opts.json = true;
    else if (a === "--max" || a.startsWith("--max=")) {
      const v = a === "--max" ? argv[++i] : a.slice(6);
      const n = Number(v);
      if (v === undefined || v === "" || !Number.isInteger(n) || n < 0) opts.error = `--max precisa de um inteiro >= 0 (recebi "${v}")`;
      else opts.max = n;
    } else if (a.startsWith("--")) opts.error = `opção desconhecida: ${a}`;
    else opts.paths.push(a);
  }
  return opts;
}

/** Roda a checagem. `index` vem de `buildTokenIndex`. Devolve `{ code, out }`. */
export function run(argv, { cwd = process.cwd(), index } = {}) {
  const opts = parseArgs(argv);
  if (opts.error) return { code: 2, out: `${opts.error}\nuso: check-design-tokens [--json] [--max N] [caminhos ou globs...]\n` };
  const useDefaults = !opts.paths.length;
  const { files, missing } = expandPaths(useDefaults ? DEFAULT_PATHS : opts.paths, cwd);
  const findings = [];
  const errors = [];
  // Pasta de Cartões que ainda não existe (antes das telas) não é erro na varredura padrão; caminho pedido explicitamente é.
  for (const f of useDefaults ? missing.filter((m) => !OPTIONAL_DEFAULTS.has(m)) : missing) errors.push(`${f}: caminho não encontrado`);
  for (const f of files) {
    const rel = toPosix(path.relative(cwd, f));
    try {
      findings.push(...analyzeSource(readFileSync(f, "utf8"), { file: rel, index }));
    } catch (e) {
      errors.push(`${rel}: erro de sintaxe (${e.message})`);
    }
  }
  const nFiles = new Set(findings.map((f) => f.file)).size;
  const total = findings.length;
  let code = total > opts.max ? 1 : 0;
  if (errors.length) code = 2;
  if (opts.json) {
    return { code, out: `${JSON.stringify({ total, files: nFiles, max: opts.max, errors, findings }, null, 2)}\n` };
  }
  const lines = findings.map(formatFinding);
  lines.push(...errors);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  let summary = `${plural(total, "achado", "achados")} em ${plural(nFiles, "arquivo", "arquivos")}`;
  if (opts.max > 0) summary += ` (tolerância --max ${opts.max})`;
  lines.push(summary);
  return { code, out: `${lines.join("\n")}\n` };
}

async function main() {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const tokens = await import(pathToFileURL(path.join(here, "../src/ui/tokens.js")).href);
  const typography = await import(pathToFileURL(path.join(here, "../src/ui/typography.js")).href);
  const { code, out } = run(process.argv.slice(2), { index: buildTokenIndex({ tokens, typography }) });
  process.stdout.write(out);
  process.exitCode = code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
