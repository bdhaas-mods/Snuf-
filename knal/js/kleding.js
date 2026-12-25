// kleding.js — de kledingkast: alle hoeden, sjaals, outfits, handschoenen en schoenen (alleen gegevens; geen three, geen DOM).
// Een set heeft vijf stukken in dezelfde stijl. vorm = welke hoed, d = welk patroon (p2_kleding.js tekent het plat, kleding3d.js in 3D).
// k = [hoofdkleur, tweede kleur, accent]. verf = je mag er zelf een kleur voor kiezen. rang 0..4 = Common … Supreme.
export const SLOTS = [['hoed', 'Hats'], ['sjaal', 'Scarves'], ['trui', 'Outfits'], ['hand', 'Gloves'], ['schoen', 'Shoes']];
export const SLOT_IDS = SLOTS.map((s) => s[0]);
export const VERF = ['#ec2f3c', '#ff7a2a', '#ffc72e', '#8ed63a', '#1fa58c', '#37d8ff', '#3f7bff', '#8a4dff', '#ff5fb8', '#8a5230', '#f6efe2', '#8d93a8', '#2a2438'];
export const SETS = [
  { id: 'simpel', naam: 'Simple', rang: 0, start: true, verf: true, d: 'glad', vorm: 'paddo', k: ['#3f7bff', '#fff0d2', '#ffd23a'], n: ['Toadstool Cap', 'Plain Scarf', 'Plain Hoodie', 'Plain Gloves', 'Plain Boots'] },
  { id: 'streep', naam: 'Cozy', rang: 0, verf: true, d: 'streep', vorm: 'muts', k: ['#ff5fb8', '#fff3df', '#fff3df'], n: ['Cozy Beanie', 'Striped Scarf', 'Striped Sweater', 'Striped Mittens', 'Striped Sneakers'] },
  { id: 'ster', naam: 'All-Star', rang: 0, verf: true, d: 'ster', vorm: 'pet', k: ['#ff7a2a', '#ffffff', '#ffffff'], n: ['All-Star Cap', 'Star Scarf', 'Star Jersey', 'Star Gloves', 'Star Sneakers'] },
  { id: 'ranger', naam: 'Ranger', rang: 1, d: 'leer', vorm: 'cowboy', k: ['#a8683a', '#5c3218', '#ffd23a'], sjaal: ['#d8433a', '#fff0d2', '#fff0d2'], n: ['Ranger Hat', 'Dusty Bandana', 'Ranger Vest', 'Leather Gloves', 'Ranger Boots'] },
  { id: 'piraat', naam: 'Buccaneer', rang: 1, d: 'goud', vorm: 'steek', k: ['#27306e', '#c8283c', '#ffcf3a'], sjaal: ['#c8283c', '#ffcf3a', '#ffcf3a'], n: ['Buccaneer Hat', 'Sea Dog Scarf', 'Captain Coat', 'Captain Cuffs', 'Deck Boots'] },
  { id: 'viking', naam: 'Frost Raider', rang: 2, d: 'bont', vorm: 'helm', k: ['#8fa2bd', '#e9dcc6', '#d99a3a'], sjaal: ['#e9dcc6', '#b89a78', '#d99a3a'], hand: ['#7a4a2c', '#e9dcc6', '#d99a3a'], schoen: ['#7a4a2c', '#e9dcc6', '#d99a3a'], n: ['Horned Helm', 'Wolf Fur Collar', 'Chain Mail', 'Fur Gauntlets', 'Fur Boots'] },
  { id: 'magier', naam: 'Star Mage', rang: 2, d: 'sterren', vorm: 'punt', k: ['#4a35c8', '#2b1c86', '#ffd84a'], n: ['Star Mage Hat', 'Comet Scarf', 'Star Robe', 'Spell Gloves', 'Moon Slippers'] },
  { id: 'ruimte', naam: 'Moonwalker', rang: 3, d: 'ruimte', vorm: 'bol', k: ['#f1f3fb', '#ff7a2a', '#46d8ff'], sjaal: ['#c3c9dc', '#ff7a2a', '#46d8ff'], n: ['Space Bubble', 'Oxygen Hose', 'Space Suit', 'Space Gloves', 'Moon Boots'] },
  { id: 'koning', naam: 'Royal', rang: 3, d: 'koning', vorm: 'kroon', k: ['#b3123f', '#fffaf0', '#ffce2e'], n: ['Royal Crown', 'Ermine Collar', 'Royal Robe', 'Royal Gloves', 'Royal Boots'] },
  { id: 'lava', naam: 'Magma', rang: 3, d: 'lava', vorm: 'lava', k: ['#3a2030', '#ff6a1e', '#ffd23a'], n: ['Magma Cap', 'Ember Scarf', 'Magma Armor', 'Magma Fists', 'Magma Boots'] },
  { id: 'ijs', naam: 'Black Ice', rang: 4, d: 'ijs', vorm: 'ijs', k: ['#20305e', '#3f82c8', '#9af5ff'], n: ['Black Ice Hat', 'Black Ice Scarf', 'Black Ice Armor', 'Black Ice Gloves', 'Black Ice Boots'] },
  { id: 'heelal', naam: 'Galaxy', rang: 4, d: 'heelal', vorm: 'heelal', k: ['#2a1470', '#d23cc8', '#7fe9ff'], n: ['Galaxy Cap', 'Galaxy Scarf', 'Galaxy Suit', 'Galaxy Gloves', 'Galaxy Boots'] },
];
export const KLEDING = SETS.flatMap((s) => SLOT_IDS.map((slot, i) => ({ id: s.id + '_' + slot, slot, set: s.id, setNaam: s.naam, naam: s.n[i], rang: s.rang, start: !!s.start, verf: !!s.verf, d: s.d, vorm: s.vorm, k: s[slot] || s.k })));
const OP = Object.fromEntries(KLEDING.map((k) => [k.id, k])); export const stuk = (id) => OP[id] || null;
/** wat iemand aanheeft: { hoed: { id, verf? } … } → { sleutel, hoed: { …stuk, k } | null … }; niets aan = het eigen, vertrouwde kledingstuk */
export function outfit(aan) {
  const o = { sleutel: '' }; for (const s of SLOT_IDS) { const a = aan && aan[s], q = a && OP[a.id]; if (!q || q.slot !== s) { o[s] = null; continue; } const v = q.verf && VERF.includes(a.verf) ? a.verf : null; o[s] = { ...q, k: v ? [v, ...q.k.slice(1).map((c) => c === '#fff0d2' || c === '#fff3df' || c === '#ffffff' ? (v === '#f6efe2' ? '#e0483c' : c) : c)] : q.k }; o.sleutel += (o.sleutel ? '.' : '') + a.id + (v ? v.slice(1) : ''); }
  return o;
}
