// PACK-60: how a text message is carried and counted. A message in the GSM 7-bit alphabet goes 160 characters a part (153 when it is split, the
// rest carries the joining header); anything else (Telugu, Hindi, ₹, most emoji) goes as Unicode (UCS-2), 70 a part (67 when split). Operators
// and DLT providers bill by the part, so a Telugu reminder of 150 characters costs three parts where an English one costs one.
const GSM_BASIC = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXTENDED = '^{}\\[~]|€\f';
const basic = new Set(GSM_BASIC); const extended = new Set(GSM_EXTENDED);

/** Can the text go in the 7-bit alphabet? */
export const isGsm7 = (text) => [...String(text ?? '')].every((c) => basic.has(c) || extended.has(c));

/** { encoding: 'GSM7' | 'UCS2', units, parts } for a text (an extended character takes two units in GSM-7; UCS-2 counts UTF-16 code units). */
export function smsParts(text) {
  const t = String(text ?? '');
  if (isGsm7(t)) {
    const units = [...t].reduce((n, c) => n + (extended.has(c) ? 2 : 1), 0);
    return { encoding: 'GSM7', units, parts: units <= 160 ? 1 : Math.ceil(units / 153) };
  }
  const units = t.length; // UTF-16 code units, as UCS-2 carries them
  return { encoding: 'UCS2', units, parts: units <= 70 ? 1 : Math.ceil(units / 67) };
}
