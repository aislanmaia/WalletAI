import { T } from "../../../tokens";
import { categoryColorForCategory } from "../../../data/categoryLabels.js";

/** `shortDateLabel` com identidade estável — ver `cacheDeRotuloDeData`. */
/** `todayIso` = o hoje da ORGANIZAÇÃO ("YYYY-MM-DD"); sem ele nada é rotulado "hoje/ontem" (nunca o relógio do aparelho). */
export function rotuloDeData(raw, todayIso = null) {
  const hoje = todayIso ? new Date(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)) - 1, Number(todayIso.slice(8, 10))) : null;
  const chave = `${raw}|${todayIso ?? ""}`;
  let v = cacheDeRotuloDeData.get(chave);
  if (v === undefined) {
    v = shortDateLabel(raw, hoje);
    /* Teto simples: a chave inclui a data de hoje, então o cache rotaciona
       sozinho a cada dia; o limite só existe para uma sessão que role por
       milhares de datas distintas. */
    if (cacheDeRotuloDeData.size > 2000) cacheDeRotuloDeData.clear();
    cacheDeRotuloDeData.set(chave, v);
  }
  return v;
}


/* A cor da categoria segue a regra única (`categoryColorForCategory`): a cor da
   própria categoria na API (a que a pessoa edita), senão a chave estável do
   sistema, senão o mapa por rótulo. Renomear não muda a cor (BUG-02). */
export const catColor = (label, systemKey = null, color = null) =>
  categoryColorForCategory({ color, systemKey, label }) || T.inkMid;

/** "20/08/2026" -> { top: "20 ago", sub: "qua" }. Duas linhas curtas cabem numa
 *  coluna de 54 px sem quebrar; a data por extenso não cabia. */
const MONTHS_SHORT = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const WEEKDAYS_SHORT = ["dom","seg","ter","qua","qui","sex","sáb"];
/* Cache por data. `shortDateLabel` devolve um OBJETO ({top, sub}), e a linha o
   recebe como prop: sem cache, cada render inventava um objeto novo para a
   mesma data e a memoização da linha caía por completo. Medido: esta prop
   sozinha respondia por 526 das quebras de igualdade ao abrir a dock.
   A chave inclui o dia de hoje porque "hoje"/"ontem" dependem dele — virar o
   dia com a aba aberta tem de reescrever os rótulos. */
const cacheDeRotuloDeData = new Map();

/** `today`: o dia de hoje da organização como `Date` local à meia-noite, ou `null` (sem "hoje/ontem" e sem ano para datas sem ano). */
export function shortDateLabel(raw, today = null) {
  if (!raw) return { top: "—", sub: "" };
  const parts = String(raw).split("/");
  if (parts.length < 2) return { top: String(raw).slice(0, 6), sub: "" };
  const day = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const year = parts.length === 3 ? Number(parts[2]) : today?.getFullYear();
  if (!Number.isFinite(day) || !Number.isFinite(month) || month < 0 || month > 11) {
    return { top: String(raw).slice(0, 6), sub: "" };
  }
  if (!Number.isFinite(year)) return { top: `${String(day).padStart(2, "0")} ${MONTHS_SHORT[month]}`, sub: "" };
  const d = new Date(year, month, day);
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = today ? new Date(today) : null;
  yesterday?.setDate(yesterday.getDate() - 1);
  const top = `${String(day).padStart(2, "0")} ${MONTHS_SHORT[month]}`;
  if (today && sameDay(d, today)) return { top, sub: "hoje" };
  if (yesterday && sameDay(d, yesterday)) return { top, sub: "ontem" };
  return { top, sub: WEEKDAYS_SHORT[d.getDay()] || "" };
}
export const catBg = (label, systemKey = null, color = null) => `${catColor(label, systemKey, color)}18`;

export function transactionStatus(status) {
  return status === "confirmado"
    ? { label: "✓ Confirmado", background: T.greenLight, color: T.green }
    : { label: "⏳ Pendente", background: T.amberLight, color: T.amber };
}

export const fmtBRL = v => "R$\u00a0" + Math.abs(v).toLocaleString("pt-BR",{minimumFractionDigits:2});

/* O valor de uma LINHA na moeda dela, não na base da organização.
 *
 * A lista mostra lançamentos de contas em moedas diferentes lado a lado, e cada
 * um é o dinheiro dele mesmo — nada aqui é agregado, então não há o que
 * converter. Formatar tudo com "R$" fazia um gasto de 100 euros aparecer como
 * "R$ 100,00": o número certo com a unidade errada, que é pior que um número
 * faltando porque parece conferível.
 *
 * Sem moeda declarada cai no real, que é o que toda organização de moeda única
 * sempre viu. */
export const fmtValorDaLinha = (v, moeda) => {
  if (!moeda || moeda === "BRL") return fmtBRL(v);
  try {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: moeda,
    }).format(Math.abs(v));
  } catch {
    return `${moeda}\u00a0${Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
  }
};
