const two = (n: number) => String(n).padStart(2, '0');

// Heure locale : l'heure universelle donnerait la veille peu après minuit.
/** 27/12/2026 */
export const day = (d = new Date()) =>
  `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;

/** 09:05 */
export const time = (d = new Date()) => `${two(d.getHours())}:${two(d.getMinutes())}`;
