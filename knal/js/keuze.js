// keuze.js — proefkeuzes van de speler (tekenstijl en vluchtmuziek), los van de voortgang bewaard
const lees = (k, ok, d) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : d; } catch (e) { return d; } };
const zet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
export const STIJLNAAM = { 1: 'Ink Comic', 2: 'Screen Print', 3: 'Cartoon', 4: 'Drawn', 5: 'Real 2D' };
export const LIEDNAAM = { A: 'Heavy', B: 'Phonk', C: 'D&B', D: 'Hunter', E: 'Fireworks', F: 'Storm', G: 'Train', H: 'Dance' };
const LIED = Object.keys(LIEDNAAM);
export const keuze = { stijl: +lees('knal_stijl', ['1', '2', '3', '4', '5'], '1'), lied: lees('knal_lied', LIED, 'C'),
  volgendeStijl() { keuze.stijl = keuze.stijl % 5 + 1; zet('knal_stijl', keuze.stijl); return keuze.stijl; },
  volgendLied() { keuze.lied = LIED[(LIED.indexOf(keuze.lied) + 1) % LIED.length]; zet('knal_lied', keuze.lied); return keuze.lied; } };
