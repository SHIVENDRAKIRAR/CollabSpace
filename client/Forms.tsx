import React, { useState, useEffect } from "react";
import { Modal, Field, Avatar, tell, api } from "./ui";
import { RichText } from "./RichText";
import { day, priorities, roles, stages } from "../shared";
import {
  Plus,
  Trash2,
  Paperclip,
  Download,
  Send,
  Eye,
  Copy,
  X,
  Check,
  LogOut,
  File,
  ExternalLink,
} from "lucide-react";
export function upload(x: any, file: File, values: any) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) if (v) data.append(k, String(v));
  data.append("file", file);
  return x.post("upload", data);
}
export function Files({ x, task, doc, comment, p }: any) {
  const files = x.files.filter((f) =>
    comment
      ? f.comment === comment
      : task
        ? f.task === task && !f.comment
        : doc
          ? f.doc === doc
          : true,
  );
  return (
    <div>
      {!comment && (
        <label className="outline file">
          <Paperclip />
          Attach file
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.txt,.pdf,.csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(x, f, { p: p || x.p, task, doc });
              e.target.value = "";
            }}
          />
        </label>
      )}
      {files.map((f) => {
        const url = "/api/w/" + x.w + "/file/" + f.id;
        return (
          <div className="row line" key={f.id}>
            <File />
            <a href={url} target="_blank" rel="noreferrer">
              {f.title}
            </a>
            <i />
            <small>{Math.ceil(f.size / 1024)} KB</small>
            <a title="Download" href={url + "?download=1"}>
              <Download />
            </a>
            {(f.user === x.me.id || x.admin) && (
              <button
                title="Delete file"
                onClick={() =>
                  confirm("Delete file?") && x.post("deleteFile", f)
                }
              >
                <Trash2 />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
export function Comments({ x, p, task = "" }: any) {
  const [body, B] = useState(""),
    [parent, R] = useState(""),
    [file, F] = useState<File | null>(null);
  const comments = x.comments
    .filter((a) => a.p === p && a.task === task)
    .reverse();
  function thread(id = "") {
    return comments
      .filter((a) => (a.parent || "") === id)
      .map((a) => (
        <div className="comment" key={a.id}>
          <div className="row">
            <Avatar person={x.person(a.user)} size={25} />
            <b>{x.person(a.user)?.name}</b>
            <small>
              {new Date(a.created).toLocaleString()}{" "}
              {a.edited ? "· edited" : ""}
            </small>
          </div>
          <p>{a.body}</p>
          <Files x={x} comment={a.id} />
          {!a.removed && (
            <div className="row wrap">
              {["👍", "❤️", "🎉"].map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => x.post("react", { id: a.id, p, emoji })}
                >
                  {emoji}
                  {a.reactions.filter((r) => r.endsWith(emoji)).length || ""}
                </button>
              ))}
              <button onClick={() => R(a.id)}>Reply</button>
              {x.me.id === a.user && (
                <>
                  <button
                    onClick={() => {
                      const body = prompt("Edit comment", a.body);
                      if (body) x.post("comment", { ...a, body });
                    }}
                  >
                    Edit
                  </button>
                  <button onClick={() => x.post("deleteComment", a)}>
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
          {thread(a.id)}
        </div>
      ));
  }
  return (
    <div className="discussion">
      <h3>Discussion · {comments.length}</h3>
      {thread()}
      {parent && (
        <button onClick={() => R("")}>
          Replying to{" "}
          {x.person(comments.find((a) => a.id === parent)?.user)?.name}
          <X />
        </button>
      )}
      {x.typing.task === task && (
        <p>{x.person(x.typing.user)?.name} is typing…</p>
      )}
      <textarea
        placeholder="Write a comment, use @Full Name to mention"
        value={body}
        onChange={(e) => {
          B(e.target.value);
          x.socket?.emit("typing", p, task);
        }}
      />
      <div className="row wrap">
        <label className="file">
          <Paperclip />
          {file?.name || "Attach"}
          <input
            hidden
            type="file"
            onChange={(e) => F(e.target.files?.[0] || null)}
          />
        </label>
        <button
          onClick={() => {
            const n = prompt(
              "Mention a teammate by full name",
              x.people.find((a) => a.id !== x.me.id)?.name,
            );
            if (n) B(body + "@" + n + " ");
          }}
        >
          @ Mention
        </button>
        <i />
        <button
          className="primary"
          disabled={!body.trim()}
          onClick={async () => {
            const r = await x.post("comment", { p, task, body, parent });
            if (file) await upload(x, file, { p, task, comment: r.id });
            B("");
            F(null);
            R("");
          }}
        >
          <Send />
          Send
        </button>
      </div>
    </div>
  );
}
function download(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Forms({ x }: any) {
  const {
    draft: d,
    D,
    modal: m,
    open,
    close,
    post,
    accountOp,
    me,
    people = [],
    projects = [],
    tasks = [],
    docs = [],
    comments = [],
    spaces,
  } = x;
  const [text, T] = useState(""),
    [link, L] = useState(""),
    [busy, B] = useState(false);
  const set = (key, v) => D((a) => ({ ...a, [key]: v }));
  const field = (key, label, props: any = {}) => (
    <Field
      label={label}
      value={d[key]}
      onChange={(v) => set(key, v)}
      {...props}
    />
  );
  const choices = (key, items, label) => (
    <div>
      <h3>{label}</h3>
      <div className="row wrap">
        {items.map((a) => (
          <button
            className={"outline " + (d[key]?.includes(a.id) ? "selected" : "")}
            key={a.id}
            onClick={() =>
              set(
                key,
                d[key]?.includes(a.id)
                  ? d[key].filter((v) => v !== a.id)
                  : [...(d[key] || []), a.id],
              )
            }
          >
            {d[key]?.includes(a.id) && <Check />}
            {a.name || a.title}
          </button>
        ))}
      </div>
    </div>
  );
  const split = (s) =>
    s
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
  const submit = (fn, label = "Save changes") => (
    <button
      disabled={busy}
      className="primary"
      onClick={async () => {
        B(true);
        try {
          await fn();
          close();
        } catch {
        } finally {
          B(false);
        }
      }}
    >
      {busy ? "Saving…" : label}
    </button>
  );
  const project = projects.find((a) => a.id === d.p);
  const title = d.id
    ? m === "Task"
      ? x.code(d) + " · Task"
      : m
    : m === "Task" || m === "Project" || m === "Document"
      ? "New " + m.toLowerCase()
      : m;
  const [matches, Matches] = useState<string[]>([]);
  useEffect(() => {
    if (m !== "Search" || !x.w || !text.trim()) {
      Matches([]);
      return;
    }
    let active = true;
    const timer = setTimeout(
      () =>
        api("w/" + x.w + "/search?q=" + encodeURIComponent(text.slice(0, 100)))
          .then((a) => {
            if (active) Matches(a);
          })
          .catch(() => {}),
      200,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [text, x.w, m]);
  const pool = [...projects, ...tasks, ...docs, ...comments];
  const found = [
    ...new Set([
      ...matches.map((id) => pool.find((a) => a.id === id)).filter(Boolean),
      ...pool.filter((a) =>
        [a.title, a.body, a.num && x.code(a)]
          .join(" ")
          .toLowerCase()
          .includes(text.toLowerCase()),
      ),
    ]),
  ].slice(0, 35);
  const live = tasks.find((a) => a.id === d.id);
  return (
    <Modal title={title} close={close} wide={m === "Task"}>
      <div className="form">
        {m === "Task" ? (
          <>
            {field("title", "Task title", {
              autoFocus: true,
              placeholder: "What needs to happen?",
            })}
            <RichText value={d.body} set={(v) => set("body", v)} />
            <div className="grid2">
              {field("status", "Status", { options: stages })}
              {field("priority", "Priority", { options: priorities })}
              {field("assignee", "Assignee", {
                options: [
                  { id: "", name: "Unassigned" },
                  ...people.filter(
                    (a) => !project?.private || project.members.includes(a.id),
                  ),
                ],
              })}
              {field("due", "Due date", { type: "date" })}
              <Field
                label="Labels"
                placeholder="Design, Product"
                value={d.labelInput ?? d.labels.join(", ")}
                onChange={(v) => set("labelInput", v)}
              />
              {field("repeat", "Repeat", {
                options: [{ id: "", name: "Never" }, "Weekly", "Monthly"],
              })}
            </div>
            <h3>Subtasks</h3>
            {d.sub.map((s, i) => (
              <div className="row" key={i}>
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={() =>
                    set(
                      "sub",
                      d.sub.map((a, j) =>
                        i === j ? { ...a, done: !a.done } : a,
                      ),
                    )
                  }
                />
                {s.text}
                <i />
                <button
                  onClick={() =>
                    set(
                      "sub",
                      d.sub.filter((_, j) => j !== i),
                    )
                  }
                >
                  <X />
                </button>
              </div>
            ))}
            <div className="row">
              <input
                placeholder="Add a subtask"
                value={text}
                onChange={(e) => T(e.target.value)}
              />
              <button
                className="outline"
                disabled={!text.trim()}
                onClick={() => {
                  set("sub", [...d.sub, { text, done: false }]);
                  T("");
                }}
              >
                <Plus />
                Add
              </button>
            </div>
            <details>
              <summary>Blocked by · {d.deps.length}</summary>
              {choices(
                "deps",
                tasks.filter((t) => t.p === d.p && t.id !== d.id),
                "Dependencies",
              )}
            </details>
            <div className="row wrap">
              {d.id && (
                <>
                  <button
                    className="danger"
                    onClick={async () => {
                      if (confirm("Delete task and attachments?")) {
                        await post("deleteTask", d);
                        close();
                      }
                    }}
                  >
                    <Trash2 />
                    Delete
                  </button>
                  <button onClick={() => post("watch", d)}>
                    <Eye />
                    {live?.watch.includes(me.id) ? "Unwatch" : "Watch"}
                  </button>
                </>
              )}
              <i />
              {submit(
                () =>
                  post("task", {
                    ...d,
                    labels: split(d.labelInput ?? d.labels.join(",")),
                  }),
                d.id ? "Save changes" : "Create task",
              )}
            </div>
            {d.id && (
              <>
                <Files x={x} task={d.id} p={d.p} />
                <Comments x={x} p={d.p} task={d.id} />
                <details>
                  <summary>Task history</summary>
                  {x.events
                    .filter((e) => e.resource === d.id)
                    .map((e) => (
                      <p key={e.id}>
                        {x.person(e.user)?.name} {e.body} ·{" "}
                        {new Date(e.created).toLocaleString()}
                      </p>
                    ))}
                </details>
              </>
            )}
          </>
        ) : m === "Project" ? (
          <>
            {!d.id && (
              <Field
                label="Start from a template"
                options={[
                  "Blank",
                  "Product launch",
                  "Design sprint",
                  "Content campaign",
                ]}
                value={d.template || "Blank"}
                onChange={(v) =>
                  D({
                    ...d,
                    template: v,
                    title: v === "Blank" ? "" : v,
                    ms:
                      {
                        "Product launch": "Discovery, Build, Launch",
                        "Design sprint": "Map, Sketch, Decide, Prototype, Test",
                        "Content campaign": "Brief, Draft, Publish",
                      }[v] || "",
                  })
                }
              />
            )}
            {field("title", "Project name")}
            {field("description", "Description", { type: "area" })}
            <div className="grid2">
              {field("start", "Start date", { type: "date" })}
              {field("due", "Deadline", { type: "date" })}
            </div>
            {field("status", "Status", {
              options: ["Active", "On hold", "Completed", "Archived"],
            })}
            <Field
              label="Milestones"
              value={d.ms ?? d.milestones?.join(", ")}
              placeholder="Prototype, Beta, Launch"
              onChange={(v) => set("ms", v)}
            />
            <label className="row">
              <input
                type="checkbox"
                checked={d.private}
                onChange={(e) => set("private", e.target.checked)}
              />
              Private project
            </label>
            {choices("members", people, "Project members")}
            {submit(
              async () => {
                const a = await post("project", {
                  ...d,
                  milestones: split(d.ms ?? d.milestones?.join(",") ?? ""),
                });
                x.go("Project", a.id);
              },
              d.id ? "Save project" : "Create project",
            )}
          </>
        ) : m === "Document" ? (
          <>
            {field("title", "Document title")}
            {field("p", "Project", { options: projects, disabled: !!d.id })}
            {field("folder", "Folder path", {
              placeholder: "Product / Research",
            })}
            {choices(
              "editors",
              people,
              "Editors · leave empty for everyone in project",
            )}
            <label className="row">
              <input
                type="checkbox"
                checked={d.archived}
                onChange={(e) => set("archived", e.target.checked)}
              />
              Archived
            </label>
            {submit(
              async () => {
                const r = await post("doc", d);
                x.J(r.id);
              },
              d.id ? "Save changes" : "Create document",
            )}
            {d.id && (
              <button
                className="danger"
                onClick={async () => {
                  if (confirm("Delete document and all versions?")) {
                    await post("deleteDoc", d);
                    x.J("");
                    close();
                  }
                }}
              >
                Delete document
              </button>
            )}
          </>
        ) : m === "Workspaces" ? (
          <>
            {spaces.map((s) => (
              <div key={s.id} className="row">
                <button
                  className="grow"
                  disabled={!!s.deleted}
                  onClick={() => x.select(s.id)}
                >
                  {s.title} {s.id === x.w ? "✓" : ""}
                </button>
                {s.deleted && s.owner === me.id && (
                  <>
                    <button onClick={() => post("restore", {}, s.id)}>
                      Restore
                    </button>
                    <button
                      className="danger"
                      onClick={() =>
                        confirm(
                          "Permanently delete this workspace and all data?",
                        ) && post("purge", {}, s.id)
                      }
                    >
                      Purge
                    </button>
                  </>
                )}
              </div>
            ))}
            <button className="outline" onClick={() => open("New workspace")}>
              <Plus />
              New workspace
            </button>
            <Field
              label="Request access with workspace ID"
              value={text}
              onChange={T}
            />
            {submit(async () => {
              await accountOp("request", { w: text.trim() });
              tell("Request sent. Refresh after approval.");
            }, "Request access")}
          </>
        ) : m === "New workspace" ? (
          <>
            {field("title", "Workspace name")}
            {submit(() => accountOp("create", d), "Create workspace")}
          </>
        ) : m === "Invite member" ? (
          <>
            <div className="row">
              <small>Workspace ID · {x.w}</small>
              <button
                title="Copy workspace ID"
                onClick={() =>
                  navigator.clipboard.writeText(x.w).then(() => tell("Copied"))
                }
              >
                <Copy />
              </button>
            </div>
            {field("email", "Teammate email", { type: "email" })}
            <button
              className="primary"
              onClick={async () => {
                const r = await post("invite", d);
                L(r.link);
              }}
            >
              Create invitation
            </button>
            {link && (
              <>
                <p>Valid for 7 days. Share with the invited email address.</p>
                <input readOnly value={link} />
                <button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(link)
                      .then(() => tell("Copied"))
                  }
                >
                  <Copy />
                  Copy link
                </button>
              </>
            )}
          </>
        ) : m === "Profile" ? (
          <>
            <div className="row">
              <Avatar person={d} size={46} />
              <label className="file">
                Change photo
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 180000)
                      return tell("Choose a photo under 180 KB");
                    const reader = new FileReader();
                    reader.onload = () => set("avatar", reader.result);
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
            </div>
            {field("name", "Display name")}
            {field("bio", "Bio", { type: "area" })}
            <label className="row">
              <input
                type="checkbox"
                checked={!!d.muted}
                onChange={(e) => set("muted", e.target.checked)}
              />
              Mute notifications
            </label>
            {submit(() =>
              accountOp("profile", { bio: "", avatar: "", muted: false, ...d }),
            )}
            {!me.demo && !me.verified && (
              <button
                onClick={() =>
                  accountOp("verify").then(() =>
                    tell("Check your email or local terminal"),
                  )
                }
              >
                Resend verification link
              </button>
            )}
            {!me.demo && (
              <details>
                <summary>Change password</summary>
                {field("old", "Current password", { type: "password" })}
                {field("password", "New password", { type: "password" })}
                {submit(() => accountOp("password", d), "Update password")}
              </details>
            )}
            <details>
              <summary>Active sessions</summary>
              {x.sessions.map((s) => (
                <div className="line row" key={s.id}>
                  <small>
                    {s.agent} {s.id === x.sid ? "· Current" : ""}
                  </small>
                  <button onClick={() => accountOp("revoke", s)}>Revoke</button>
                </div>
              ))}
            </details>
            <button className="outline" onClick={() => accountOp("logout")}>
              <LogOut />
              Sign out
            </button>
            <button
              className="danger"
              onClick={() =>
                confirm("Delete your account permanently?") &&
                accountOp("delete")
              }
            >
              Delete account
            </button>
          </>
        ) : m === "Settings" ? (
          <>
            <button className="outline" onClick={() => open("Profile", me)}>
              Profile & security
            </button>
            {x.admin && (
              <>
                {field("title", "Workspace name")}
                {field("description", "Description", { type: "area" })}
                {submit(() => post("space", d))}
                <button
                  onClick={() =>
                    download(
                      JSON.stringify(
                        {
                          space: x.space,
                          projects,
                          tasks,
                          people,
                          docs,
                          comments,
                          events: x.events,
                        },
                        null,
                        2,
                      ),
                      "workspace.json",
                    )
                  }
                >
                  <Download />
                  Export workspace JSON
                </button>
                <button
                  onClick={() =>
                    download(
                      [
                        "Title,Status,Priority,Due",
                        ...tasks.map((t) =>
                          [t.title, t.status, t.priority, t.due]
                            .map(
                              (v) =>
                                '"' +
                                v
                                  .replace(/^[=+@-]/, "'$&")
                                  .replaceAll('"', '""') +
                                '"',
                            )
                            .join(","),
                        ),
                      ].join("\n"),
                      "tasks.csv",
                    )
                  }
                >
                  <Download />
                  Export tasks CSV
                </button>
                {x.role === "Owner" && (
                  <button
                    className="danger"
                    onClick={async () => {
                      if (confirm("Move workspace to trash?")) {
                        await post("removeSpace");
                        close();
                      }
                    }}
                  >
                    Move workspace to trash
                  </button>
                )}
              </>
            )}
          </>
        ) : m === "Sort tasks" ? (
          ["Manual", "Priority", "Due date", "Title"].map((s) => (
            <button
              key={s}
              onClick={() => {
                d.S(s);
                close();
              }}
            >
              {s}
              {s === d.sort && <Check />}
            </button>
          ))
        ) : m === "Search" ? (
          <>
            <input
              autoFocus
              placeholder="Projects, tasks, documents, comments…"
              value={text}
              onChange={(e) => T(e.target.value)}
            />
            {found.map((a) => (
              <button
                key={a.id}
                className="result"
                onClick={() => {
                  if (projects.includes(a)) x.go("Project", a.id);
                  else if (docs.includes(a)) {
                    x.go("Documents");
                    x.J(a.id);
                  } else if (tasks.includes(a)) open("Task", a);
                  else if (a.task)
                    open(
                      "Task",
                      tasks.find((t) => t.id === a.task),
                    );
                  else {
                    x.go("Project", a.p);
                    x.V("Discussion");
                  }
                }}
              >
                <small>
                  {projects.includes(a)
                    ? "Project"
                    : docs.includes(a)
                      ? "Document"
                      : tasks.includes(a)
                        ? x.code(a)
                        : "Comment"}
                </small>
                {a.title || a.body.slice(0, 100)}
              </button>
            ))}
            {!found.length && <p>No results</p>}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
