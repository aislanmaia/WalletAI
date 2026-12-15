// Validação de id de fuso: só ids IANA (R-O1, F-Z8). O Intl moderno também aceita deslocamentos
// (`-03:00`), que o backend recusa com 422 INVALID_TIMEZONE; aqui eles são inválidos.
const OFFSET_FORM = /^[+-]/;

export function isValidTimeZone(id) {
  if (typeof id !== "string" || !id || OFFSET_FORM.test(id)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: id });
    return true;
  } catch {
    return false;
  }
}

/** O id canônico que o Intl resolve (aliases do mesmo fuso dão o mesmo valor; ex.: America/Buenos_Aires e America/Argentina/Buenos_Aires). */
export function canonicalZone(id) {
  if (!isValidTimeZone(id)) return null;
  return new Intl.DateTimeFormat("en", { timeZone: id }).resolvedOptions().timeZone;
}
