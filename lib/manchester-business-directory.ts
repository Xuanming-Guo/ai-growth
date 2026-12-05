/**
 * Small, source-checked Manchester outreach directory. This is a fallback when
 * live business research fails, not evidence that a business is offering a deal.
 * Contact details were visible on the linked business-owned pages on 2026-12-05.
 */
export type ManchesterBusinessDirectoryEntry = {
  name: string;
  website: string;
  sourceUrl: string;
  contactSourceUrl: string;
  contactEmail: string;
  tags: string[];
  locality: string;
  checkedAt: string;
  provenance: "source-checked-directory";
};

const checkedAt = "2026-12-05";
const provenance = "source-checked-directory" as const;

export const MANCHESTER_BUSINESS_DIRECTORY: ManchesterBusinessDirectoryEntry[] = [
  {
    name: "SYLK", website: "https://sylk-store.com/", sourceUrl: "https://sylk-store.com/pages/contact",
    contactSourceUrl: "https://sylk-store.com/pages/contact", contactEmail: "sylkstore@hotmail.com",
    tags: ["fashion", "vintage", "designer clothing", "outfits", "style", "menswear", "womenswear"],
    locality: "Northern Quarter, Manchester", checkedAt, provenance,
  },
  {
    name: "Mcqueen Independent", website: "https://mcqueenindependent.com/", sourceUrl: "https://mcqueenindependent.com/",
    contactSourceUrl: "https://mcqueenindependent.com/", contactEmail: "mcqueenindependent@gmail.com",
    tags: ["fashion", "independent clothing", "outfits", "style", "shoes", "lifestyle"],
    locality: "Chorlton, Manchester", checkedAt, provenance,
  },
  {
    name: "Steranko", website: "https://www.steranko.co.uk/", sourceUrl: "https://www.steranko.co.uk/pages/about",
    contactSourceUrl: "https://www.steranko.co.uk/pages/about", contactEmail: "info@steranko.co.uk",
    tags: ["fashion", "independent clothing", "menswear", "womenswear", "shoes", "style"],
    locality: "West Didsbury, Manchester", checkedAt, provenance,
  },
  {
    name: "Missi Clothing", website: "https://missiclothing.com/", sourceUrl: "https://missiclothing.com/pages/contact",
    contactSourceUrl: "https://missiclothing.com/pages/contact", contactEmail: "sales@missiclothing.com",
    tags: ["fashion", "clothing", "custom clothing", "streetwear", "activewear", "style"],
    locality: "Cheetham Hill, Manchester", checkedAt, provenance,
  },
  {
    name: "Proper Gym", website: "https://www.propergym.com/", sourceUrl: "https://www.propergym.com/contact",
    contactSourceUrl: "https://www.propergym.com/contact", contactEmail: "info@propergym.com",
    tags: ["fitness", "gym", "training", "workouts", "strength", "bodybuilding"],
    locality: "Ancoats, Manchester", checkedAt, provenance,
  },
  {
    name: "Rock Over Climbing", website: "https://www.rockoverclimbing.com/", sourceUrl: "https://www.rockoverclimbing.com/manchestercentral",
    contactSourceUrl: "https://www.rockoverclimbing.com/manchestercentral", contactEmail: "info@rockoverclimbing.com",
    tags: ["fitness", "climbing", "bouldering", "training", "sport", "outdoors"],
    locality: "Cheviot Street, Manchester", checkedAt, provenance,
  },
  {
    name: "The Health Lab", website: "https://www.thehealthlabstudios.com/", sourceUrl: "https://www.thehealthlabstudios.com/contact",
    contactSourceUrl: "https://www.thehealthlabstudios.com/contact", contactEmail: "manchester@thehealthlabstudios.com",
    tags: ["fitness", "pilates", "yoga", "barre", "wellness", "health"],
    locality: "Dale Street, Manchester", checkedAt, provenance,
  },
  {
    name: "HANDS Manchester", website: "https://www.handsmcr.co.uk/", sourceUrl: "https://www.handsmcr.co.uk/about",
    contactSourceUrl: "https://www.handsmcr.co.uk/about", contactEmail: "grace@handsmcr.co.uk",
    tags: ["beauty", "skincare", "facials", "wellness", "skin", "self care"],
    locality: "Lloyd Street, Manchester", checkedAt, provenance,
  },
  {
    name: "BAB", website: "https://babnq.co.uk/", sourceUrl: "https://babnq.co.uk/",
    contactSourceUrl: "https://babnq.co.uk/", contactEmail: "info@babnq.co.uk",
    tags: ["food", "restaurant", "dining", "cooking", "meze", "lifestyle"],
    locality: "Northern Quarter, Manchester", checkedAt, provenance,
  },
  {
    name: "Bohee Coffee Roasters", website: "https://www.bohee.coffee/", sourceUrl: "https://www.bohee.coffee/pages/about-us",
    contactSourceUrl: "https://www.bohee.coffee/pages/about-us", contactEmail: "hello@bohee.coffee",
    tags: ["food", "coffee", "cafe", "drinks", "lifestyle"],
    locality: "Trafford Park, Manchester", checkedAt, provenance,
  },
  {
    name: "Gemini Coffee Bar", website: "https://www.geminicoffeebar.co.uk/", sourceUrl: "https://www.geminicoffeebar.co.uk/contact",
    contactSourceUrl: "https://www.geminicoffeebar.co.uk/contact", contactEmail: "enquiries@geminicoffeebar.co.uk",
    tags: ["food", "coffee", "cafe", "brunch", "dining", "lifestyle"],
    locality: "Oxford Road, Manchester", checkedAt, provenance,
  },
  {
    name: "NQ64 Manchester Northern Quarter", website: "https://nq64.co.uk/manchester-northern-quarter/", sourceUrl: "https://nq64.co.uk/manchester-northern-quarter/contact/",
    contactSourceUrl: "https://nq64.co.uk/manchester-northern-quarter/contact/", contactEmail: "manchester@nq64.co.uk",
    tags: ["gaming", "arcade", "retro games", "entertainment", "nightlife", "cocktails"],
    locality: "Tib Street, Manchester", checkedAt, provenance,
  },
  {
    name: "Goodtime Games", website: "https://goodtimegames.co.uk/", sourceUrl: "https://goodtimegames.co.uk/",
    contactSourceUrl: "https://goodtimegames.co.uk/", contactEmail: "info@goodtimegames.co.uk",
    tags: ["gaming", "board games", "tabletop", "entertainment", "food", "vegan", "cafe"],
    locality: "West Didsbury, Manchester", checkedAt, provenance,
  },
];

const nicheTerms: Record<string, RegExp> = {
  fashion: /\b(fashion|outfit|style|clothing|clothes|streetwear|menswear|womenswear|vintage|wardrobe|sneaker|shoe|thrift|jewell|dress|styling)\w*\b/i,
  fitness: /\b(fitness|gym|workout|training|bodybuild|lifting|strength|exercise|sport|climb|boulder|pilates|yoga|wellness|running)\w*\b/i,
  food: /\b(food|eat|restaurant|cafe|coffee|brunch|meal|cook|recipe|baking|dining|drink|vegan|cocktail)\w*\b/i,
  beauty: /\b(beauty|makeup|skin|facial|hair|cosmetic|nail|self care|skincare)\w*\b/i,
  gaming: /\b(gam(e|es|ing|er)|esport|stream|arcade|tabletop|board game|retro game|console|twitch|roblox)\w*\b/i,
  lifestyle: /\b(lifestyle|city guide|day out|travel|student life)\b/i,
};

/** Returns only topical candidates; never implies a business has an open budget. */
export function matchManchesterBusinesses(themes: string[], limit = 5): ManchesterBusinessDirectoryEntry[] {
  const context = themes.filter((value) => typeof value === "string").join(" ").slice(0, 2_000).toLowerCase();
  if (!context.trim()) return [];
  const matchedNiches = Object.entries(nicheTerms)
    .filter(([, pattern]) => pattern.test(context))
    .map(([niche]) => niche);
  if (!matchedNiches.length) return [];
  const scored = MANCHESTER_BUSINESS_DIRECTORY.map((entry, index) => {
    const tagText = entry.tags.join(" ").toLowerCase();
    let score = 0;
    for (const niche of matchedNiches) if (nicheTerms[niche].test(tagText)) score += 3;
    for (const tag of entry.tags) if (tag.length > 4 && context.includes(tag.toLowerCase())) score += 2;
    return { entry, index, score };
  });
  return scored.filter(({ score }) => score >= 3)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.max(0, Math.min(10, Math.floor(limit))))
    .map(({ entry }) => entry);
}
