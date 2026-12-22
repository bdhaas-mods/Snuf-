// keuze.js — proefkeuzes van de speler (tekenstijl en vluchtmuziek), los van de voortgang bewaard
const lees = (k, ok, d) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : d; } catch (e) { return d; } };
const zet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
export const STIJLNAAM = { 1: 'Inktstrip', 2: 'Zeefdruk', 3: 'Tekenfilm' };
export const LIEDNAAM = { A: 'Zwaar', B: 'Phonk', C: 'D&B', D: 'Jager', E: 'Vuurwerk', F: 'Storm', G: 'Trein', H: 'Dans' };
const LIED = Object.keys(LIEDNAAM);
export const keuze = { stijl: +lees('knal_stijl', ['1', '2', '3'], '1'), lied: lees('knal_lied', LIED, 'C'),
  volgendeStijl() { keuze.stijl = keuze.stijl % 3 + 1; zet('knal_stijl', keuze.stijl); return keuze.stijl; },
  volgendLied() { keuze.lied = LIED[(LIED.indexOf(keuze.lied) + 1) % LIED.length]; zet('knal_lied', keuze.lied); return keuze.lied; } };
