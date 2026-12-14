// Mirror of the API's password strength check (fincla-api
// `PasswordService.validate_password_strength`). The API stays the authority;
// this copy exists so the set-password screen can show every rule up front
// instead of revealing them one refusal at a time. Keep both in step: a rule
// the screen approves and the API refuses sends the user back to guessing.
// `message` is the same PT-BR sentence the API answers with. Counting matches
// Python too: length in code points (an emoji is one), digits = any Unicode `\d`.
const SPECIAL_CHARS = '!@#$%^&*(),.?":{}|<>';

export const PASSWORD_RULES = [
  { id: "length", label: "Pelo menos 8 caracteres", message: "A senha deve ter pelo menos 8 caracteres.", test: (pwd) => [...pwd].length >= 8 },
  { id: "upper", label: "Uma letra maiúscula", message: "A senha deve ter pelo menos uma letra maiúscula.", test: (pwd) => /[A-Z]/.test(pwd) },
  { id: "lower", label: "Uma letra minúscula", message: "A senha deve ter pelo menos uma letra minúscula.", test: (pwd) => /[a-z]/.test(pwd) },
  { id: "number", label: "Um número", message: "A senha deve ter pelo menos um número.", test: (pwd) => /\p{Nd}/u.test(pwd) },
  {
    id: "special",
    label: `Um caractere especial: ${SPECIAL_CHARS.split("").join(" ")}`,
    message: `A senha deve ter pelo menos um caractere especial (${SPECIAL_CHARS}).`,
    test: (pwd) => [...pwd].some((ch) => SPECIAL_CHARS.includes(ch)),
  },
];

/** The first rule `password` breaks, or null when it meets them all. */
export function firstBrokenPasswordRule(password) {
  return PASSWORD_RULES.find((rule) => !rule.test(password ?? "")) ?? null;
}
