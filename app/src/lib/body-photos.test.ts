import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyPhotoId, bodyPhotoIds, MAX_BODY_PHOTOS } from "./body-photos";

const A = "11111111-2222-4333-8444-555555555555";
const B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const photo = (mediaId: unknown) => ({ type: "bxPhoto", attrs: { mediaId } });

test("finds in-body photo ids in reading order, once each", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "One" }] },
      photo(A),
      { type: "blockquote", content: [photo(B)] },
      photo(A.toUpperCase()),
    ],
  };
  assert.deepEqual(bodyPhotoIds(doc), [A, B]);
});

test("ignores bad ids and other node types", () => {
  assert.equal(bodyPhotoId(photo("not-an-id")), null);
  assert.equal(bodyPhotoId(photo("' or 1=1 --")), null);
  assert.equal(bodyPhotoId({ type: "image", attrs: { mediaId: A } }), null);
  assert.deepEqual(bodyPhotoIds(null), []);
  assert.deepEqual(bodyPhotoIds("text"), []);
  assert.deepEqual(bodyPhotoIds({ type: "doc", content: "nope" }), []);
});

test("stops at the maximum number of photos", () => {
  const ids = Array.from({ length: MAX_BODY_PHOTOS + 5 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  const doc = { type: "doc", content: ids.map(photo) };
  assert.equal(bodyPhotoIds(doc).length, MAX_BODY_PHOTOS);
});
