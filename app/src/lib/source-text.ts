// Reads the words of a source article from the web for the originality check (D-062).
// Staff-only, on demand. Guarded so it can only reach ordinary public websites: no
// private or local addresses, http(s) on normal ports, short timeout, size cap.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { decodeText } from "@/lib/news-leads";

const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

/** True for addresses that are not on the public internet (local, private, reserved). */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // shared carrier space
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff");
}

async function publicUrl(raw: string): Promise<URL | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return null;
  try {
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) return null;
  } catch {
    return null;
  }
  return url;
}

/** Title and main text of an article page. Keeps paragraph text, drops menus and scripts. */
export function articleText(html: string): { title: string; text: string } {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i)?.[1];
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = decodeText(og ?? titleTag ?? "");

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, " ");
  const paragraphs = [...cleaned.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => decodeText(m[1]))
    .filter((p) => p.length >= 40);
  const text = paragraphs.length ? paragraphs.join("\n") : decodeText(cleaned.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "");
  return { title, text: text.slice(0, 60_000) };
}

export type SourceText = { ok: true; title: string; text: string } | { ok: false; reason: string };

/** Fetches a public article page and returns its words, or why it could not be read. */
export async function fetchSourceText(raw: string): Promise<SourceText> {
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await publicUrl(current);
    if (!url) return { ok: false, reason: "This address can't be checked." };
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; BXNewsroom/1.0)", accept: "text/html" },
      });
    } catch {
      return { ok: false, reason: "The site did not answer in time." };
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) return { ok: false, reason: "The site sent us elsewhere without an address." };
      current = new URL(next, url).toString();
      continue;
    }
    if (!res.ok) return { ok: false, reason: `The site refused (error ${res.status}). It may block automatic reading or need a login.` };
    if (!(res.headers.get("content-type") ?? "").includes("html")) return { ok: false, reason: "This link is not a web page." };

    // Read at most MAX_BYTES so a huge page can't tie up the server.
    const reader = res.body?.getReader();
    if (!reader) return { ok: false, reason: "The page was empty." };
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel().catch(() => {});
    const { title, text } = articleText(new TextDecoder().decode(Buffer.concat(chunks)));
    if (text.split(/\s+/).length < 40) return { ok: false, reason: "Too little article text was found on the page (it may need a login or load by script)." };
    return { ok: true, title, text };
  }
  return { ok: false, reason: "Too many redirects." };
}
