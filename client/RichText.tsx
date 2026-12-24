import React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, Code } from "lucide-react";
export function RichText({ value, set }: any) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: value,
    onUpdate: ({ editor }) => set(editor.getHTML()),
  });
  return (
    <div className="rich">
      <div className="row">
        <b>Description</b>
        <i />
        {[
          [Bold, "Bold", "toggleBold"],
          [Italic, "Italic", "toggleItalic"],
          [List, "Bullets", "toggleBulletList"],
          [Code, "Code", "toggleCode"],
        ].map(([I, label, op]: any) => (
          <button
            key={op}
            title={label}
            onClick={() => editor?.chain().focus()[op]().run()}
          >
            <I />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
