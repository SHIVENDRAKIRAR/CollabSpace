import React, { useEffect, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import Cursor from "@tiptap/extension-collaboration-cursor";
import Table from "@tiptap/extension-table";
import Row from "@tiptap/extension-table-row";
import Cell from "@tiptap/extension-table-cell";
import Header from "@tiptap/extension-table-header";
import Image from "@tiptap/extension-image";
import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import {
  ArrowLeft,
  History,
  Settings2,
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Code,
  Table2,
  ImagePlus,
  Undo,
  Redo,
} from "lucide-react";
import { Files, upload } from "./Forms";
import { tell } from "./ui";
export default function Editor({ x, d }: any) {
  const [ready, R] = useState<any>(null),
    [revision, K] = useState(0),
    [versions, V] = useState<any>(null);
  useEffect(() => {
    const s = x.socket;
    if (!s) return;
    const doc = new Y.Doc(),
      awareness = new Awareness(doc);
    let disposed = false;
    const open = () =>
      s.emit("doc", { id: d.id, op: "open" }, (data) => {
        if (disposed) return;
        if (data.error) return tell(data.error);
        if (data.state)
          Y.applyUpdate(
            doc,
            Uint8Array.from(atob(data.state), (c) => c.charCodeAt(0)),
            "remote",
          );
        R({ ...data, doc, awareness });
      });
    const change = (u) => Y.applyUpdate(doc, new Uint8Array(u), "remote");
    const cursor = (u) =>
      applyAwarenessUpdate(awareness, new Uint8Array(u), "remote");
    const reload = () => {
      R(null);
      K((a) => a + 1);
      V(null);
    };
    awareness.on("update", ({ added, updated, removed }, origin) => {
      if (origin !== "remote")
        s.emit("doc", {
          id: d.id,
          op: "cursor",
          update: encodeAwarenessUpdate(awareness, [
            ...added,
            ...updated,
            ...removed,
          ]),
        });
    });
    s.on("change", change);
    s.on("cursor", cursor);
    s.on("reloadDoc", reload);
    s.on("connect", open);
    if (s.connected) open();
    return () => {
      disposed = true;
      s.off("change", change);
      s.off("cursor", cursor);
      s.off("reloadDoc", reload);
      s.off("connect", open);
      awareness.destroy();
      doc.destroy();
      s.emit("leaveDoc", d.id);
    };
  }, [revision, x.socket, d.id]);
  return (
    <div>
      <div className="row wrap">
        <button
          onClick={() => {
            x.J("");
            x.refresh();
          }}
        >
          <ArrowLeft />
          Documents
        </button>
        <i />
        <button
          onClick={async () => V(versions ? null : await x.post("versions", d))}
        >
          <History />
          History
        </button>
        <button onClick={() => x.open("Document", d)}>
          <Settings2 />
          Settings
        </button>
      </div>
      {versions && (
        <div className="panel pad versions">
          {!versions.length && "No saved revisions yet"}
          {versions.map((v) => (
            <div className="row line" key={v.id}>
              <small>
                {new Date(v.created).toLocaleString()} ·{" "}
                {x.person(v.user)?.name}
              </small>
              {v.body.slice(0, 45)}
              <i />
              <button
                onClick={() =>
                  confirm("Restore this version?") &&
                  x.post("restoreDoc", { ...d, version: v.id })
                }
              >
                Restore
              </button>
            </div>
          ))}
        </div>
      )}
      {ready ? (
        <Writing key={revision} r={ready} x={x} d={d} />
      ) : (
        <p>Connecting…</p>
      )}
      <Files x={x} p={d.p} doc={d.id} />
    </div>
  );
}
function Writing({ r, x, d }: any) {
  const [status, S] = useState("Saved");
  const editor = useEditor({
    editable: r.edit,
    extensions: [
      StarterKit.configure({ history: false }),
      Table,
      Row,
      Cell,
      Header,
      Image,
      Collaboration.configure({ document: r.doc }),
      Cursor.configure({
        provider: { awareness: r.awareness },
        user: { name: x.me.name, color: "#7951ed" },
      }),
    ],
    onCreate({ editor }) {
      if (!r.state && r.body && editor.isEmpty && r.edit)
        editor.commands.setContent({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: r.body }] },
          ],
        });
    },
  });
  useEffect(() => {
    if (!editor || !r.edit) return;
    let timer: any,
      dirty = false;
    function save() {
      if (!dirty) return;
      dirty = false;
      x.socket.emit(
        "doc",
        {
          id: d.id,
          op: "save",
          epoch: r.epoch,
          update: Y.encodeStateAsUpdate(r.doc),
          body: editor!.getText(),
        },
        (a) => {
          if (!dirty) S(a.ok ? "Saved" : "Save failed");
        },
      );
    }
    const update = (_, origin) => {
      if (origin === "remote") return;
      dirty = true;
      S("Saving…");
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    };
    r.doc.on("update", update);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      save();
      r.doc.off("update", update);
      window.removeEventListener("pagehide", save);
    };
  }, [editor, r]);
  const actions: any[] = [
    [Bold, "Bold", "toggleBold"],
    [Italic, "Italic", "toggleItalic"],
    [Heading2, "Heading", "toggleHeading", { level: 2 }],
    [List, "Bullets", "toggleBulletList"],
    [ListOrdered, "Numbering", "toggleOrderedList"],
    [Code, "Code block", "toggleCodeBlock"],
    [Table2, "Table", "insertTable", { rows: 3, cols: 3 }],
    [Undo, "Undo", "undo"],
    [Redo, "Redo", "redo"],
  ];
  return (
    <div className="panel paper">
      <div className="row between">
        <h1>{d.title}</h1>
        <small>{r.edit ? status : "Read only"}</small>
      </div>
      {r.edit && editor && (
        <div className="row wrap formatting">
          {actions.map(([I, label, cmd, arg]) => (
            <button
              key={cmd}
              title={label}
              onClick={() => editor.chain().focus()[cmd](arg).run()}
            >
              <I />
            </button>
          ))}
          <label className="file" title="Insert image">
            <ImagePlus />
            <input
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const f = await upload(x, file, { p: d.p, doc: d.id });
                  editor
                    .chain()
                    .focus()
                    .setImage({ src: "/api/w/" + x.w + "/file/" + f.id })
                    .run();
                }
              }}
            />
          </label>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
