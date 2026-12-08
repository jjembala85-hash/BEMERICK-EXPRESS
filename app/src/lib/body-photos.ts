// Photos inside a story's text (D-057). The body stores only the photo's library id;
// the page looks up the photo, its description, caption and credit from the library
// when it is shown, so a credit can never be lost or edited away inside the text.

export const BODY_PHOTO_NODE = "bxPhoto";
export const MAX_BODY_PHOTOS = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BodyNode = { type?: string; attrs?: Record<string, unknown>; content?: BodyNode[] };

/** The library id of an in-body photo node, or null for any other node or a bad id. */
export function bodyPhotoId(node: BodyNode | null | undefined): string | null {
  if (node?.type !== BODY_PHOTO_NODE) return null;
  const id = String(node.attrs?.mediaId ?? "");
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Every distinct photo id used in a story body, in reading order (at most MAX_BODY_PHOTOS). */
export function bodyPhotoIds(doc: unknown): string[] {
  const ids = new Set<string>();
  const walk = (node: BodyNode) => {
    if (ids.size >= MAX_BODY_PHOTOS) return;
    const id = bodyPhotoId(node);
    if (id) ids.add(id);
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  if (doc && typeof doc === "object") walk(doc as BodyNode);
  return [...ids];
}
