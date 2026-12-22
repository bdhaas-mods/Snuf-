// reward.js — DE ENE PLEK waar het spel een extraatje weggeeft. Nu: altijd gratis en meteen.
// Later kan hier (en alleen hier) iets vrijwilligs in, bv. een beloningsvideo of eenmalige aankoop. Nu bewust NIET ingebouwd.
//   const r = await offer('gratisEi')   → { ok:true, kind }
export async function offer(kind) { return { ok: true, kind }; }
export const reward = { offer };
