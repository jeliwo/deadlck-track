const API = () => process.env.DEADLOCK_API || 'https://api.deadlock-api.com';
const SIX_HOURS = 6 * 3600 * 1000;

let cache = { at: 0, items: null, comps: null, skip: null };

/* Item list from /v1/assets/items (a mix of abilities, weapons and shop upgrades). Only upgrades are kept.
   Returns { items: [{ id, name, slot, tier, cost, shop, img }], comps: Map(itemId -> Set(componentItemIds)), skip: Set(ids of abilities and weapons) }
   Match data lists abilities and weapons next to the shop items a player bought; `skip` is how we recognise and drop those. */
async function getItemAssets() {
  if (cache.items && Date.now() - cache.at < SIX_HOURS) return cache;
  try {
    const r = await fetch(`${API()}/v1/assets/items`);
    if (!r.ok) throw new Error('assets ' + r.status);
    const all = (await r.json()).filter(Boolean);
    const raw = all.filter(i => i.type === 'upgrade');
    const skip = new Set(all.filter(i => i.type && i.type !== 'upgrade').map(i => i.id));
    const byClass = new Map(raw.map(i => [i.class_name, i.id]));
    const comps = new Map();
    for (const i of raw) {
      const ids = (i.component_items || []).map(c => (typeof c === 'number' ? c : byClass.get(c))).filter(Boolean);
      if (ids.length) comps.set(i.id, new Set(ids));
    }
    cache = {
      at: Date.now(), comps, skip,
      items: raw.map(i => ({ id: i.id, name: i.name, slot: String(i.item_slot_type ?? '').toLowerCase(), tier: i.item_tier ?? 0, cost: Number.isFinite(Number(i.cost)) && Number(i.cost) > 0 ? Number(i.cost) : null, shop: i.shopable !== false && !i.disabled,
      // shop_image is the real shop icon; the plain `image` field is an older glyph that can belong to a different item
      img: i.shop_image_small_webp || i.shop_image_webp || i.shop_image_small || i.shop_image || i.image_webp || i.image || null }))
    };
  } catch (err) {
    if (!cache.items) throw err;      // nothing to fall back on
  }
  return cache;
}

module.exports = { getItemAssets };
