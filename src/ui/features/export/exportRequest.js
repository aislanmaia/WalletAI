/** Pedaços do pedido ao exportador que toda tela monta igual (fincla-api#520). */

import { isValidTimeZone } from "../../time/zoneId.js";

/**
 * O fuso IANA da ORGANIZAÇÃO (SPEC-telas §3.6): dá o dia e a hora "gerado em" do cabeçalho do arquivo. Nunca o do aparelho.
 * Fuso ainda desconhecido (a organização não chegou) ou inválido: nada é enviado e o servidor usa o da organização.
 */
export const exportTimezone = (organizationTimezone) => (isValidTimeZone(organizationTimezone) ? organizationTimezone : undefined);

/**
 * Começo do nome do arquivo no formato que o servidor aceita (`^[a-z0-9][a-z0-9-]{0,99}$`): `base` mais o rótulo da
 * tela sem acento nem símbolo. Ex.: `filePrefixOf("cartao", "Azul •7112")` → `cartao-azul-7112`.
 */
export function filePrefixOf(base, label = "") {
  const slug = (text) =>
    String(text ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  return [slug(base), slug(label)].filter(Boolean).join("-").slice(0, 100).replace(/-+$/, "") || "lancamentos";
}
