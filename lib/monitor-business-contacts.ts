export type OfficialBusinessContact = { email: string; sourceUrl: string };

// Real small-business storefronts often include a large inline theme. Keep a
// strict cap while allowing a typical contact link near the end of the page.
const maxHtmlBytes = 450_000;
const blockedSuffixes = [".localhost", ".local", ".internal", ".lan", ".home", ".test", ".example", ".invalid", ".onion", ".arpa", ".nip.io", ".sslip.io", ".xip.io"];

/** Candidate URLs come from business research, but this is still a network trust boundary. */
function safeBusinessUrl(value: string, expectedHost?: string): URL | null {
  if (typeof value !== "string" || value.length > 800) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return null;
    if (expectedHost && host !== expectedHost) return null;
    if (host.length > 253 || !host.includes(".") || blockedSuffixes.some((suffix) => host.endsWith(suffix))) return null;
    // A domain is required: direct IPv4/IPv6 destinations and numeric host aliases are excluded.
    if (/^\[|^[\d.]+$/.test(host) || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) return null;
    url.hash = "";
    return url;
  } catch { return null; }
}

function htmlEntities(value: string): string {
  return value.replace(/&(?:amp|#38|#x26);/gi, "&").replace(/&(?:commat|#64|#x40);/gi, "@");
}

function validPublishedEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || /[\r\n\s?&#]/.test(email)) return null;
  const [local, domain, extra] = email.split("@");
  if (extra !== undefined || !local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!/^[a-z0-9.!#$%&'*+/=_`{|}~-]+$/.test(local)) return null;
  if (!domain || domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(domain)) return null;
  return email;
}

async function readSmallHtml(response: Response): Promise<string | null> {
  const size = response.headers.get("content-length");
  if (size && Number(size) > maxHtmlBytes) return null;
  const contentType = response.headers.get("content-type") || "";
  if (!/^text\/html(?:\s*;|$)/i.test(contentType)) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > maxHtmlBytes) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

function publishedEmail(html: string): string | null {
  const body = html.match(/<body\b[^>]*>([^]*?)<\/body\s*>/i)?.[1] || html;
  const publicMarkup = body
    .replace(/<!--[^]*?-->/g, " ")
    .replace(/<(?:script|style|template|svg|noscript)\b[^>]*>[^]*?<\/(?:script|style|template|svg|noscript)\s*>/gi, " ");
  // Mailto links are explicit publication. Never use a guessed name or address pattern.
  for (const match of publicMarkup.matchAll(/\bhref\s*=\s*["']?mailto:([^"'\s>]+)/gi)) {
    try {
      const address = decodeURIComponent(htmlEntities(match[1].split("?")[0]));
      const email = validPublishedEmail(address);
      if (email) return email;
    } catch { /* Malformed URL encoding. */ }
  }
  // A plain address must appear in page text, not a script, attribute, comment or metadata.
  const visible = publicMarkup.replace(/<[^>]*>/g, " ");
  for (const match of htmlEntities(visible).matchAll(/\b[a-z0-9.!#$%&'*+/=_`{|}~-]+@[a-z0-9.-]+\.[a-z][a-z0-9-]{1,62}\b/gi)) {
    const email = validPublishedEmail(match[0]);
    if (email) return email;
  }
  return null;
}

function contactPage(html: string, homepage: URL): URL | null {
  const publicMarkup = html.replace(/<!--[^]*?-->/g, " ")
    .replace(/<(?:script|style|template|svg|noscript)\b[^>]*>[^]*?<\/(?:script|style|template|svg|noscript)\s*>/gi, " ");
  for (const match of publicMarkup.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([^]*?)<\/a\s*>/gi)) {
    const href = htmlEntities(match[1] || match[2] || match[3] || "");
    const label = match[4].replace(/<[^>]*>/g, " ");
    if (!/(?:contact(?:-us)?|get[-\s]?in[-\s]?touch)/i.test(`${href} ${label}`)) continue;
    try {
      const page = safeBusinessUrl(new URL(href, homepage).href, homepage.hostname.toLowerCase());
      if (page && page.href !== homepage.href) return page;
    } catch { /* Invalid link. */ }
  }
  return null;
}

export type BusinessSiteContext = { text: string; emails: string[]; pages: string[] };

function visibleText(html: string): string {
  return htmlEntities(html.replace(/<!--[^]*?-->/g, " ")
    .replace(/<(?:script|style|template|svg|noscript|nav|footer)\b[^>]*>[^]*?<\/(?:script|style|template|svg|noscript|nav|footer)\s*>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/&nbsp;/gi, " ").replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, "\"").replace(/\s+/g, " ").trim();
}

function allPublishedEmails(html: string): string[] {
  const found = new Set<string>();
  for (const match of htmlEntities(html).matchAll(/(?:mailto:)?([a-z0-9.!#$%&'*+/=_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const email = validPublishedEmail(match[1]);
    // Skip image filenames and template placeholders such as email@example.com.
    if (email && !/\.(?:png|jpe?g|gif|webp|svg)$/.test(email) && !/@(?:example|domain|yourdomain|email|test|sentry|wixpress|sentry-next)\./.test(email) && !/^(?:email|name|your(?:name|email)?|user)@/.test(email)) found.add(email);
    if (found.size >= 6) break;
  }
  return [...found];
}

/** A page that says what the business sells: about, menu, services, classes or shop. */
function aboutPage(html: string, homepage: URL): URL | null {
  const markup = html.replace(/<!--[^]*?-->/g, " ").replace(/<(?:script|style|template|svg|noscript)\b[^>]*>[^]*?<\/(?:script|style|template|svg|noscript)\s*>/gi, " ");
  for (const match of markup.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([^]*?)<\/a\s*>/gi)) {
    const href = htmlEntities(match[1] || match[2] || match[3] || "");
    const label = match[4].replace(/<[^>]*>/g, " ");
    if (!/(?:about|our[-\s]?story|who[-\s]?we[-\s]?are|menu|services|classes|treatments|shop|collections?)/i.test(`${href} ${label}`)) continue;
    try {
      const page = safeBusinessUrl(new URL(href, homepage).href, homepage.hostname.toLowerCase());
      if (page && page.href !== homepage.href) return page;
    } catch { /* Invalid link. */ }
  }
  return null;
}

/** What the business says about itself on its own site: homepage plus one about/menu/services page. */
export async function readBusinessSite(website: string): Promise<BusinessSiteContext | null> {
  const homepage = safeBusinessUrl(website);
  if (!homepage) return null;
  const apex = homepage.hostname.toLowerCase().replace(/^www\./, "");
  const allowedHosts = new Set([apex, `www.${apex}`]);
  let page: URL | null = homepage;
  let redirects = 0;
  const texts: string[] = [], pages: string[] = [], emails = new Set<string>();
  for (let requests = 0; requests < 3 && page && pages.length < 2; requests++) {
    try {
      const response: Response = await fetch(page.href, {
        method: "GET", redirect: "manual", signal: AbortSignal.timeout(5_000),
        headers: { accept: "text/html", "user-agent": "ABG public business context lookup (https://abg.brawnyflour32.chatgpt.site)" },
      });
      if ([301, 302, 307, 308].includes(response.status)) {
        if (redirects++ > 0) break;
        const location = response.headers.get("location");
        const target: URL | null = location ? safeBusinessUrl(new URL(location, page).href) : null;
        if (!target || !allowedHosts.has(target.hostname.toLowerCase()) || target.href === page.href) break;
        page = target;
        continue;
      }
      if (response.status !== 200) break;
      const html = await readSmallHtml(response);
      if (html === null) break;
      pages.push(page.href);
      texts.push(visibleText(html).slice(0, 2_500));
      for (const email of allPublishedEmails(html)) emails.add(email);
      page = pages.length === 1 ? aboutPage(html, page) : null;
    } catch { break; }
  }
  return pages.length ? { text: texts.join("\n---\n").slice(0, 5_000), emails: [...emails].slice(0, 6), pages } : null;
}

/** Look only at the official site's first page and one linked contact page. */
export async function findOfficialBusinessEmail(website: string, options: { deadlineMs?: number } = {}): Promise<OfficialBusinessContact | null> {
  const homepage = safeBusinessUrl(website);
  if (!homepage) return null;
  const apex = homepage.hostname.toLowerCase().replace(/^www\./, "");
  const allowedHosts = new Set([apex, `www.${apex}`]);
  let page = homepage;
  let pagesRead = 0;
  let redirects = 0;
  const deadline = Math.min(Date.now() + 10_000, options.deadlineMs ?? Infinity);
  // At most two HTML pages plus one optional www/apex redirect.
  for (let requests = 0; requests < 3 && pagesRead < 2; requests++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return null;
    try {
      const response = await fetch(page.href, {
        method: "GET", redirect: "manual", signal: AbortSignal.timeout(Math.min(5_000, remaining)),
        headers: { accept: "text/html", "user-agent": "ABG public business contact lookup (https://abg.brawnyflour32.chatgpt.site)" },
      });
      if ([301, 302, 307, 308].includes(response.status)) {
        if (redirects++ > 0) return null;
        const location = response.headers.get("location");
        if (!location) return null;
        const target = safeBusinessUrl(new URL(location, page).href);
        if (!target || !allowedHosts.has(target.hostname.toLowerCase()) || target.href === page.href) return null;
        page = target;
        continue;
      }
      if (response.status !== 200 || (response.url && !allowedHosts.has(safeBusinessUrl(response.url)?.hostname.toLowerCase() || ""))) return null;
      const html = await readSmallHtml(response);
      if (html === null) return null;
      pagesRead++;
      const email = publishedEmail(html);
      if (email) return { email, sourceUrl: page.href };
      const next = pagesRead === 1 ? contactPage(html, page) : null;
      if (!next) return null;
      page = next;
    } catch { return null; }
  }
  return null;
}
