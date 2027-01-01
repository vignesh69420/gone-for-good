// Text comparison shared by search, redaction and the final sweep. No model here.

/** Lower case, accents dropped, every run of spaces and punctuation as one space. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, (marks) => (/[\u0300-\u036f]/.test(marks) ? "" : marks))
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** The digits of a text with 0-9 only, whichever script they are written in. */
export function digits(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFKC")) {
    if (ch >= "0" && ch <= "9") out += ch;
    else {
      const code = ch.codePointAt(0) ?? 0;
      // Devanagari, Bengali and Tamil digits: each block starts at its own zero.
      for (const zero of [0x0966, 0x09e6, 0x0be6]) if (code >= zero && code < zero + 10) out += String(code - zero);
    }
  }
  return out;
}

/** Every run of digits that a person could have typed as one phone number, separators removed. */
export function numberRuns(text: string): string[] {
  const runs = text.normalize("NFKC").match(/[\d\u0966-\u096f\u09e6-\u09ef\u0be6-\u0bef](?:[\s().+-]{0,2}[\d\u0966-\u096f\u09e6-\u09ef\u0be6-\u0bef]){3,}/g) ?? [];
  return runs.map(digits);
}

/** The part of a phone number that stays the same however it is written: its last ten digits. */
export function phoneCore(phone: string): string {
  return digits(phone).slice(-10);
}

/** True when `needle` stands in `hay` as whole words, ignoring case, accents and punctuation. */
export function hasWords(hay: string, needle: string): boolean {
  const n = fold(needle);
  return n.length > 0 && ` ${fold(hay)} `.includes(` ${n} `);
}

/** True when the phone number stands in the text in any format. */
export function hasPhone(hay: string, phone: string): boolean {
  const core = phoneCore(phone);
  return core.length >= 7 && numberRuns(hay).some((run) => run.includes(core));
}
