// stand.js — hoe de maan erbij hangt, hangt af van hoe vaak je hem geraakt hebt. Puur: geen three, geen DOM.
export const LAVA = 10, ROOD = 20, BREEK = 21;      // vanaf zoveel klappen: lava in de scheuren en vuurballen · vuurrood met een rode lucht · de klap waarbij hij breekt
export const isWeg = (n) => n >= BREEK;
/** hoe rood de lucht is (0..1) */
export const luchtRood = (n) => n >= BREEK || n < LAVA ? 0 : n >= ROOD ? 1 : 0.10 + 0.035 * (n - LAVA);
