import React from "react";

import { T } from "../../../tokens";
import { TYPE } from "../../../typography";

const NO_NAME = "quem acompanha suas finanças";

/**
 * R-G15: o texto da autoria a partir do `author_label` do servidor. `null` (a própria pessoa, ou alguém da organização)
 * → nada. Consultor: “por {nome}” (sem nome: “por quem acompanha suas finanças”). Conector sem consultor: “por um
 * assistente de IA conectado”; conector com consultor: “por {nome}, com um assistente de IA”. O nome vem pronto: o FE
 * não corta nem inventa.
 */
export function authorText(label) {
  if (!label) return null;
  const name = typeof label.name === "string" && label.name.trim() ? label.name.trim() : NO_NAME;
  if (label.kind === "consultant") return `por ${name}`;
  if (label.kind === "connector") return label.consultant ? `por ${name}, com um assistente de IA` : "por um assistente de IA conectado";
  return null;
}

/**
 * Autoria discreta (`TYPE.rowMeta` `T.inkGhost`). `recordedBy` = `author_label`. `variant="inline"` escreve “{verb} · por
 * Ricardo” (ou só “por Ricardo”); `"after"` continua uma frase da tela (“ · por Ricardo”). Sem autoria não desenha nada
 * (nem o verbo): a própria pessoa não leva nome (decisão 18).
 */
export function AuthorMeta({ recordedBy = null, verb = null, variant = "inline" }) {
  const text = authorText(recordedBy);
  if (!text) return null;
  const content = variant === "after" ? ` · ${text}` : verb ? `${verb} · ${text}` : text;
  return <span data-author-meta style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{content}</span>;
}
