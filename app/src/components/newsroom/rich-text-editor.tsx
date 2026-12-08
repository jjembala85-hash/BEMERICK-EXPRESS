"use client";

import { useEditor, EditorContent, Node, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { BODY_PHOTO_NODE } from "@/lib/body-photos";
import { LeadPhoto, type LeadPhotoValue } from "./lead-photo";

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * A photo inside the story text (D-057). Only mediaId matters to the public page,
 * which looks the photo up in the library; the other attributes are just for the
 * preview here in the editor.
 */
const BodyPhoto = Node.create({
  name: BODY_PHOTO_NODE,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      mediaId: { default: null },
      previewUrl: { default: null },
      alt: { default: "" },
      credit: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "figure[data-bx-photo]",
        getAttrs: (el) => ({
          mediaId: el.getAttribute("data-bx-photo"),
          previewUrl: el.querySelector("img")?.getAttribute("src") ?? null,
          alt: el.querySelector("img")?.getAttribute("alt") ?? "",
          credit: el.getAttribute("data-credit") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    const { mediaId, previewUrl, alt, credit } = node.attrs as Record<string, string | null>;
    return [
      "figure",
      { "data-bx-photo": mediaId ?? "", "data-credit": credit ?? "", class: "my-4 rounded-md border border-mist bg-paper p-2" },
      ["img", { src: previewUrl ?? "", alt: alt ?? "", class: "aspect-video w-full rounded bg-mist object-cover" }],
      ["figcaption", { class: "mt-1 font-sans text-xs text-slate" }, `Photo in the story · ${credit ?? ""}`],
    ];
  },
});

export function RichTextEditor({
  name,
  initial,
  editable = true,
  storageReady = false,
}: {
  name: string;
  initial: unknown;
  editable?: boolean;
  /** Whether new photos can be uploaded (choosing from the library always works). */
  storageReady?: boolean;
}) {
  const start: JSONContent =
    initial && typeof initial === "object" && "type" in initial ? (initial as JSONContent) : EMPTY_DOC;
  const [json, setJson] = useState(() => JSON.stringify(start));
  const [words, setWords] = useState(0);
  const [addingPhoto, setAddingPhoto] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"] },
      }),
      BodyPhoto,
    ],
    content: start,
    editable,
    editorProps: {
      attributes: {
        class:
          "bx-editor min-h-[22rem] px-4 py-3 font-serif text-lg leading-relaxed text-ink outline-none",
      },
    },
    onCreate: ({ editor }) => setWords(countWords(editor.getText())),
    onUpdate: ({ editor }) => {
      setJson(JSON.stringify(editor.getJSON()));
      setWords(countWords(editor.getText()));
    },
  });

  return (
    <div className="rounded-md border border-mist bg-surface focus-within:border-lake-ink">
      {editable ? <Toolbar editor={editor} onPhoto={() => setAddingPhoto((open) => !open)} photoOpen={addingPhoto} /> : null}
      {editable && addingPhoto && editor && (
        <div className="border-b border-mist bg-paper p-3">
          <LeadPhoto
            fieldName=""
            storageReady={storageReady}
            label="Add a photo to the story text"
            hint="It goes where the cursor is. Its caption and credit show under it, as in the library."
            saveHint=""
            onChange={(photo: LeadPhotoValue) => {
              editor
                .chain()
                .focus()
                .insertContent({
                  type: BODY_PHOTO_NODE,
                  attrs: { mediaId: photo.id, previewUrl: photo.previewUrl, alt: photo.altText, credit: photo.credit },
                })
                .run();
              setAddingPhoto(false);
            }}
          />
        </div>
      )}
      <EditorContent editor={editor} />
      <div className="border-t border-mist px-4 py-1.5 text-right text-xs text-slate">{words} words</div>
      <input type="hidden" name={name} value={json} />
    </div>
  );
}

function countWords(text: string) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

function Toolbar({ editor, onPhoto, photoOpen }: { editor: Editor | null; onPhoto: () => void; photoOpen: boolean }) {
  if (!editor) return <div className="h-11 border-b border-mist" />;

  const setLink = () => {
    const previous = (editor.getAttributes("link").href as string | undefined) ?? "";
    const url = window.prompt("Link address (leave empty to remove the link)", previous || "https://");
    if (url === null) return;
    if (url.trim() === "" || url.trim() === "https://") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
    }
  };

  const buttons: { label: string; title: string; active?: boolean; run: () => void; className?: string }[] = [
    { label: "B", title: "Bold", className: "font-bold", active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run() },
    { label: "I", title: "Italic", className: "italic", active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run() },
    { label: "H2", title: "Heading", active: editor.isActive("heading", { level: 2 }), run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "H3", title: "Sub-heading", active: editor.isActive("heading", { level: 3 }), run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { label: "❝", title: "Quote", active: editor.isActive("blockquote"), run: () => editor.chain().focus().toggleBlockquote().run() },
    { label: "• List", title: "Bullet list", active: editor.isActive("bulletList"), run: () => editor.chain().focus().toggleBulletList().run() },
    { label: "1. List", title: "Numbered list", active: editor.isActive("orderedList"), run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: "Link", title: "Add or remove a link", active: editor.isActive("link"), run: setLink },
    { label: "Photo", title: "Add a photo in the text", active: photoOpen, run: onPhoto },
    { label: "↶", title: "Undo", run: () => editor.chain().focus().undo().run() },
    { label: "↷", title: "Redo", run: () => editor.chain().focus().redo().run() },
  ];

  return (
    <div className="flex flex-wrap gap-1 border-b border-mist px-2 py-1.5">
      {buttons.map((b) => (
        <button
          key={b.title}
          type="button"
          title={b.title}
          aria-label={b.title}
          aria-pressed={b.active}
          onClick={b.run}
          className={`min-w-9 rounded px-2 py-1.5 text-sm font-semibold hover:bg-mist ${b.className ?? ""} ${
            b.active ? "bg-mist text-lake-ink" : "text-ink"
          }`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}
