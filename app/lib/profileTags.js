import { TAG_OPTIONS } from "./tags";

export const PROFILE_REPRESENTATIVE_TAG_LIMIT = 3;

export function normalizeRepresentativeTags(tags = [], limit = PROFILE_REPRESENTATIVE_TAG_LIMIT) {
  if (!Array.isArray(tags)) return [];
  const allowed = new Set(TAG_OPTIONS);
  return Array.from(
    new Set(
      tags
        .map((tag) => String(tag || "").trim())
        .filter((tag) => tag && allowed.has(tag))
    )
  ).slice(0, limit);
}

// globalTagShares (optional): Map/object of tag -> share of all dishes (0..1) across
// the community. When given, tags that almost everyone has (e.g. "high protein")
// are down-weighted so each profile shows what is distinctive about that person.
export function getTopRepresentativeTags(dishes = [], limit = PROFILE_REPRESENTATIVE_TAG_LIMIT, globalTagShares = null) {
  const counts = new Map();
  let taggedDishCount = 0;
  dishes.forEach((dish) => {
    const tags = Array.isArray(dish?.tags) ? dish.tags : [];
    let hasKnownTag = false;
    tags.forEach((rawTag) => {
      const tag = String(rawTag || "").trim();
      if (!TAG_OPTIONS.includes(tag)) return;
      hasKnownTag = true;
      counts.set(tag, (counts.get(tag) || 0) + 1);
    });
    if (hasKnownTag) taggedDishCount += 1;
  });

  const getGlobalShare = (tag) => {
    if (!globalTagShares) return 0;
    const value = globalTagShares instanceof Map ? globalTagShares.get(tag) : globalTagShares[tag];
    return Number(value) || 0;
  };
  const score = (tag, count) => {
    const globalShare = getGlobalShare(tag);
    if (!globalShare || !taggedDishCount) return count;
    const userShare = count / taggedDishCount;
    return count * Math.sqrt(userShare / globalShare);
  };

  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count, score: score(tag, count) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.count !== a.count) return b.count - a.count;
      return TAG_OPTIONS.indexOf(a.tag) - TAG_OPTIONS.indexOf(b.tag);
    })
    .slice(0, limit)
    .map(({ tag }) => tag);
}

export function getGlobalTagShares(dishLists = []) {
  const counts = new Map();
  let total = 0;
  dishLists.forEach((dishes) => {
    (Array.isArray(dishes) ? dishes : []).forEach((dish) => {
      const tags = Array.isArray(dish?.tags) ? dish.tags : [];
      const known = Array.from(new Set(tags.map((tag) => String(tag || "").trim()).filter((tag) => TAG_OPTIONS.includes(tag))));
      if (!known.length) return;
      total += 1;
      known.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
    });
  });
  const shares = new Map();
  if (!total) return shares;
  counts.forEach((count, tag) => shares.set(tag, count / total));
  return shares;
}

export function resolveRepresentativeTags(explicitTags = [], dishes = [], limit = PROFILE_REPRESENTATIVE_TAG_LIMIT, globalTagShares = null) {
  const normalizedExplicit = normalizeRepresentativeTags(explicitTags, limit);
  if (normalizedExplicit.length) return normalizedExplicit;
  return getTopRepresentativeTags(dishes, limit, globalTagShares);
}
