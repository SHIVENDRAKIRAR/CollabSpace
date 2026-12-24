import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { io } from "socket.io-client";
import {
  Search,
  ChevronDown,
  ChevronRight,
  Plus,
  PanelsTopLeft,
  Inbox,
  FileText,
  ChartNoAxesCombined,
  Activity,
  Settings2,
  Users,
  Orbit,
  Palette,
  ChartSpline,
  SquareCheckBig,
  PanelLeft,
  Columns3,
  List,
  CalendarDays,
  GanttChart,
  MessagesSquare,
  SlidersHorizontal,
  Ellipsis,
  UserPlus,
  ArrowUpDown,
  LayoutGrid,
  LogOut,
  Check,
  ArrowRight,
  Archive,
  Trash2,
  FolderKanban,
  Lock,
  ChevronLeft,
  Download,
  SquarePen,
} from "lucide-react";
import {
  Logo,
  Theme,
  Login,
  Avatar,
  Modal,
  Field,
  useUI,
  tell,
  api,
  Priority,
} from "./ui";
import { day, priorities, stages, colors } from "../shared";
import Board, { short, Tag } from "./Board";
import { Forms, Comments, Files } from "./Forms";
const Editor = React.lazy(() => import("./Editor"));
import "@fontsource-variable/inter/index.css";
import "./style.css";
if (import.meta.env.PROD && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js");
const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
const params = new URLSearchParams(location.search);
const nav: any[] = [
  ["My tasks", SquareCheckBig],
  ["Inbox", Inbox],
  ["Documents", FileText],
  ["Analytics", ChartNoAxesCombined],
  ["Activity", Activity],
  ["Files", Archive],
];
const tabs: any[] = [
  ["Board", Columns3],
  ["List", List],
  ["Calendar", CalendarDays],
  ["Timeline", GanttChart],
  ["Discussion", MessagesSquare],
  ["Overview", PanelsTopLeft],
];
const refresh = () => cache.invalidateQueries();
function Root() {
  const { toast, dark } = useUI();
  const account = useQuery({ queryKey: ["account"], queryFn: () => api("me") });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    for (const op of ["verify", "invite"])
      if (params.has(op) && (op === "verify" || account.data)) {
        const key = params.get(op);
        params.delete(op);
        history.replaceState({}, "", "/");
        api(op === "verify" ? "auth/verify" : "account/join", { key })
          .then((r) => {
            if (r.id) localStorage.w = r.id;
            tell(op === "verify" ? "Email verified" : "Joined workspace");
            refresh();
          })
          .catch(() => {});
      }
  }, [account.data]);
  return (
    <>
      {account.isLoading ? (
        <div className="center">Opening workspace…</div>
      ) : account.data && !account.error ? (
        <App key={account.data.me.id} account={account.data} />
      ) : (
        <Login refresh={refresh} />
      )}{" "}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  );
}
function App({ account }: any) {
  const { me, spaces } = account;
  const [wid, W] = useState(localStorage.w),
    [pid, P] = useState(localStorage.p),
    [page, G] = useState("Project"),
    [view, V] = useState("Board"),
    [modal, M] = useState(""),
    [draft, D] = useState<any>({}),
    [q, Q] = useState(""),
    [filter, F] = useState<any>({}),
    [sort, S] = useState("Manual"),
    [filtering, H] = useState(false),
    [side, B] = useState(innerWidth > 850),
    [online, O] = useState<string[]>([]),
    [doc, J] = useState(""),
    [checked, K] = useState<string[]>([]),
    [month, L] = useState(new Date()),
    [typing, T] = useState<any>({}),
    [socket, A] = useState<any>(null);
  const w = (
    spaces.find((s) => s.id === wid && !s.deleted) ||
    spaces.find((s) => !s.deleted)
  )?.id;
  const key = ["space", w],
    query = useQuery({
      queryKey: key,
      queryFn: () => api("w/" + w),
      enabled: !!w,
    });
  const data = query.data || {},
    {
      projects = [],
      tasks = [],
      people = [],
      comments = [],
      docs = [],
      files = [],
      notes = [],
      events = [],
      prefs = [],
      role,
      space,
    } = data;
  const project =
      projects.find((t) => t.id === pid) ||
      (me.demo && projects.find((t) => t.title === "Orbit Mobile")) ||
      projects.find((t) => t.status !== "Archived") ||
      projects[0],
    p = project?.id;
  useEffect(() => {
    if (!w) return;
    const s = io({ auth: { w } });
    A(s);
    s.on("disconnect", (reason) => {
      if (reason === "io server disconnect") {
        refresh();
        setTimeout(async () => {
          try {
            const a = await api("me");
            if (a.spaces.some((item) => item.id === w && !item.deleted))
              s.connect();
          } catch {}
        }, 600);
      }
    });
    s.on("refresh", () => refresh());
    s.on("online", O);
    s.on("connect", () => {
      refresh();
      if (p) s.emit("project", p);
    });
    s.on("typing", (user, task) => {
      T({ user, task });
      setTimeout(() => T({}), 2500);
    });
    return () => {
      s.disconnect();
    };
  }, [w]);
  useEffect(() => {
    socket?.emit("project", p);
    V(prefs.find((a) => a.p === p)?.view || "Board");
    K([]);
  }, [p, socket]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        open("Search");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const person = (id) => people.find((a) => a.id === id);
  const code = (t) =>
    (projects.find((a) => a.id === t.p)?.title || "CS")
      .slice(0, 3)
      .toUpperCase() +
    "-" +
    String(t.num).padStart(2, "0");
  const close = () => M(""),
    open = (m, d: any = {}) => {
      D({ ...d });
      M(m);
    };
  function go(name, id?: string) {
    G(name);
    J("");
    Q("");
    F({});
    S("Manual");
    K([]);
    H(false);
    close();
    if (innerWidth < 851) B(false);
    if (id) {
      P(id);
      localStorage.p = id;
    }
  }
  function select(id) {
    W(id);
    localStorage.w = id;
    P("");
    go("Project");
  }
  async function post(op, b: any = {}, target = w) {
    const r = await api(
      "w/" + target + "/" + op,
      b instanceof FormData ? b : { p, ...b },
    );
    await refresh();
    return r;
  }
  async function accountOp(op, b: any = {}) {
    const r = await api("account/" + op, b);
    if (
      ["logout", "delete"].includes(op) ||
      (op === "revoke" && b.id === account.sid)
    ) {
      cache.clear();
      location.assign("/");
      return;
    }
    await refresh();
    if (r.id) select(r.id);
    return r;
  }
  const add = (status = "To do", due = "") =>
    open("Task", {
      p,
      title: "",
      body: "",
      status,
      due,
      priority: "Medium",
      labels: [],
      assignee: "",
      sub: [],
      watch: [],
      pos: Date.now(),
      deps: [],
    });
  const move = async (t) => {
    cache.setQueryData(key, {
      ...data,
      tasks: tasks.map((a) => (a.id === t.id ? t : a)),
    });
    try {
      await post("task", t);
    } catch {
      refresh();
    }
  };
  const x = {
    refresh,
    ...data,
    ...account,
    p,
    w,
    project,
    me,
    person,
    code,
    post,
    accountOp,
    open,
    close,
    add,
    move,
    select,
    go,
    online,
    socket,
    typing,
    J,
    P,
    D,
    draft,
    modal,
    view,
    V,
    admin: ["Admin", "Owner"].includes(role),
  };
  const unread = notes.filter((n) => !n.read).length;
  const isProject = page === "Project",
    all = tasks.filter((t) => t.p === p),
    done = all.filter((t) => t.status === "Done").length;
  const items = (isProject ? all : tasks.filter((t) => t.assignee === me.id))
    .filter(
      (t) =>
        [t.title, t.body, code(t), ...t.labels]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()) &&
        Object.entries(filter).every(([k, v]) => !v || t[k] === v),
    )
    .sort((a, b) =>
      sort === "Priority"
        ? priorities.indexOf(b.priority) - priorities.indexOf(a.priority)
        : sort === "Due date"
          ? (a.due || "z").localeCompare(b.due || "z")
          : sort === "Title"
            ? a.title.localeCompare(b.title)
            : a.pos - b.pos,
    );
  const Icon =
    [Orbit, Palette, ChartSpline][projects.indexOf(project) % 3] ||
    FolderKanban;
  const editProject = () =>
    open(
      "Project",
      project || {
        title: "",
        members: [],
        status: "Active",
        due: "",
        description: "",
        private: false,
      },
    );
  const newProject = () =>
    open("Project", {
      title: "",
      members: [],
      status: "Active",
      due: "",
      description: "",
      private: false,
    });
  const currentDoc = docs.find((d) => d.id === doc);
  const toolbar = (
    <>
      <div className="row toolbar wrap">
        <div className="search">
          <Search />
          <input
            placeholder="Search tasks"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
        </div>
        <div className="row stack">
          {people
            .filter((a) => !project?.private || project.members.includes(a.id))
            .slice(0, 5)
            .map((a) => (
              <button
                key={a.id}
                className={filter.assignee === a.id ? "selected" : ""}
                onClick={() =>
                  F({
                    ...filter,
                    assignee: filter.assignee === a.id ? "" : a.id,
                  })
                }
              >
                <Avatar person={a} />
              </button>
            ))}
        </div>
        <i />
        <button
          className={
            "outline " +
            (filtering || Object.values(filter).some(Boolean) ? "selected" : "")
          }
          onClick={() => H(!filtering)}
        >
          <SlidersHorizontal />
          Filter
        </button>
        <button
          className="outline"
          onClick={() => open("Sort tasks", { sort, S })}
        >
          <ArrowUpDown />
          {sort === "Manual" ? "Sort" : sort}
        </button>
      </div>
      {filtering && (
        <div className="row filters wrap">
          {["assignee", "priority", "status"].map((k, i) => (
            <Field
              key={k}
              options={[
                { id: "", name: "All " + k + "s" },
                ...[people, priorities, stages][i],
              ]}
              value={filter[k]}
              onChange={(v) => F({ ...filter, [k]: v })}
            />
          ))}
          <button onClick={() => F({})}>Reset</button>
        </div>
      )}
    </>
  );
  function list(rows) {
    return (
      <div className="panel">
        {!!checked.length && (
          <div className="row pad">
            <b>{checked.length} selected</b>
            <Field
              options={["Move to…", ...stages]}
              value="Move to…"
              onChange={async (status) => {
                for (const t of rows.filter((t) => checked.includes(t.id)))
                  await post("task", { ...t, status });
                K([]);
              }}
            />
            <button onClick={() => K([])}>Clear</button>
          </div>
        )}
        {rows.map((t) => (
          <div key={t.id} className="line row">
            <input
              type="checkbox"
              checked={checked.includes(t.id)}
              onChange={() =>
                K(
                  checked.includes(t.id)
                    ? checked.filter((v) => v !== t.id)
                    : [...checked, t.id],
                )
              }
            />
            <button className="grow" onClick={() => open("Task", t)}>
              <Priority value={t.priority} />
              <small>{code(t)}</small>
              {t.title}
            </button>
            <small>{short(t.due)}</small>
            <Tag label={t.status} />
            <Avatar person={person(t.assignee)} />
          </div>
        ))}
        {!rows.length && <p className="pad">No matching tasks</p>}
      </div>
    );
  }
  function calendar() {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    return (
      <>
        <div className="row pad">
          <button
            onClick={() => L(new Date(first.setMonth(first.getMonth() - 1)))}
          >
            <ChevronLeft />
          </button>
          <b>
            {month.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </b>
          <button
            onClick={() => L(new Date(first.setMonth(first.getMonth() + 1)))}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="calendar">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <b key={d}>{d}</b>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const date = new Date(
                first.getFullYear(),
                first.getMonth(),
                1 + i - first.getDay(),
              ),
              s = [
                date.getFullYear(),
                String(date.getMonth() + 1).padStart(2, "0"),
                String(date.getDate()).padStart(2, "0"),
              ].join("-");
            return (
              <div key={s} className={s === day() ? "selected" : ""}>
                <button onClick={() => add("To do", s)}>
                  {date.getDate()}
                </button>
                {items
                  .filter((t) => t.due === s)
                  .map((t) => (
                    <button
                      className="event"
                      key={t.id}
                      onClick={() => open("Task", t)}
                    >
                      {t.title}
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </>
    );
  }
  function timeline() {
    const dated = items.filter((t) => t.due),
      start = Math.min(
        Date.now(),
        ...dated.map((t) => +new Date(t.created)),
        ...dated.map((t) => Date.parse(t.due)),
      ),
      end =
        Math.max(Date.now(), ...dated.map((t) => Date.parse(t.due))) + 86400000;
    return (
      <div className="panel pad">
        <div className="row between">
          <b>Created → Due</b>
          <small>
            {short(new Date(start).toISOString().slice(0, 10))} —{" "}
            {short(new Date(end).toISOString().slice(0, 10))}
          </small>
        </div>
        {dated.map((t) => (
          <button
            className="timeline"
            key={t.id}
            onClick={() => open("Task", t)}
          >
            <span>{t.title}</span>
            <div>
              <div
                style={{
                  background: colors[stages.indexOf(t.status)],
                  marginLeft:
                    (100 *
                      (Math.min(+new Date(t.created), Date.parse(t.due)) -
                        start)) /
                      (end - start) +
                    "%",
                  width:
                    (100 *
                      Math.max(
                        86400000,
                        Date.parse(t.due) +
                          86400000 -
                          Number(new Date(t.created)),
                      )) /
                      (end - start) +
                    "%",
                }}
              />
            </div>
            {short(t.due)}
          </button>
        ))}
        <p>{items.length - dated.length} tasks without deadlines</p>
      </div>
    );
  }
  return (
    <div className={"shell " + (side ? "show" : "")}>
      {side && <div className="scrim" onClick={() => B(false)} />}
      <aside>
        <Logo />
        <button className="workspace" onClick={() => open("Workspaces")}>
          <span className="mark">{space?.title?.[0] || "+"}</span>
          <div className="grow">
            {space?.title || "Workspaces"}
            <small>{role}</small>
          </div>
          <ChevronDown />
        </button>
        <button className="nav searchnav" onClick={() => open("Search")}>
          <Search />
          Search
          <i />
          <kbd>Ctrl K</kbd>
        </button>
        {nav.map(([n, I]) => (
          <button
            key={n}
            className={"nav " + (n === page ? "active" : "")}
            onClick={() => go(n)}
          >
            <I />
            {n}
            <i />
            {n === "Inbox" && !!unread && <em>{unread}</em>}
          </button>
        ))}
        <div className="row caption">
          Projects
          <i />
          {role !== "Member" && (
            <button title="New project" onClick={newProject}>
              <Plus />
            </button>
          )}
        </div>
        {projects.map((a, i) => (
          <button
            key={a.id}
            className={"nav " + (isProject && p === a.id ? "active" : "")}
            onClick={() => go("Project", a.id)}
          >
            <span
              className="dot"
              style={{ background: ["#7959ed", "#ee9c47", "#24b393"][i % 3] }}
            />
            {a.title}
            {a.private && <Lock />}
            {a.status === "Archived" && <Archive />}
          </button>
        ))}
        <i />
        <button
          className={"nav " + (page === "Members" ? "active" : "")}
          onClick={() => go("Members")}
        >
          <Users />
          Members
        </button>
        <button className="nav" onClick={() => open("Settings", space)}>
          <Settings2 />
          Settings
        </button>
        <button className="profile" onClick={() => open("Profile", me)}>
          <Avatar person={me} size={33} />
          <div className="grow">
            {me.name}
            <small>{me.demo ? "Demo account" : me.email}</small>
          </div>
          <Ellipsis />
        </button>
      </aside>
      <main className="main">
        <div className="top row">
          <button aria-label="Toggle navigation" onClick={() => B(!side)}>
            <PanelLeft />
          </button>
          <span className="crumb">{space?.title || "CollabSpace"}</span>
          <ChevronRight />
          <b>{isProject ? project?.title || "Projects" : page}</b>
          <i />
          <Theme />
          {x.admin && (
            <button className="invite" onClick={() => open("Invite member")}>
              <UserPlus />
              Invite
            </button>
          )}
          <button onClick={() => open("Profile", me)}>
            <Avatar person={me} size={29} />
          </button>
        </div>
        {!w ? (
          <div className="center">
            <h1>Start your workspace</h1>
            <p>Create a home for your projects and team.</p>
            <button className="primary" onClick={() => open("New workspace")}>
              <Plus />
              New workspace
            </button>
            <button onClick={() => open("Workspaces")}>
              Manage workspaces
            </button>
          </div>
        ) : !space ? (
          <div className="center">
            {query.error ? "Workspace unavailable" : "Loading…"}
            <button onClick={() => open("Workspaces")}>Switch workspace</button>
          </div>
        ) : (
          <div className="content">
            <div className="row heading">
              <div className="row grow">
                {isProject && (
                  <span className="projectIcon">
                    <Icon size={25} />
                  </span>
                )}
                <h1>{isProject ? project?.title || "Projects" : page}</h1>
                {project && isProject && (
                  <button title="Project settings" onClick={editProject}>
                    <Ellipsis />
                  </button>
                )}
              </div>
              {project && ["Project", "My tasks"].includes(page) && (
                <button className="primary" onClick={() => add()}>
                  <Plus />
                  New task
                </button>
              )}
              {page === "Documents" && project && (
                <button
                  className="primary"
                  onClick={() =>
                    open("Document", {
                      p,
                      title: "",
                      folder: "",
                      editors: [],
                      archived: false,
                    })
                  }
                >
                  <Plus />
                  New document
                </button>
              )}
              {page === "Members" && x.admin && (
                <button
                  className="primary"
                  onClick={() => open("Invite member")}
                >
                  <UserPlus />
                  Invite member
                </button>
              )}
              {page === "Inbox" && (
                <button onClick={() => post("read")}>Mark all read</button>
              )}
            </div>
            {isProject && !project ? (
              <div className="center">
                {role === "Member" ? (
                  "Ask your team to add you to a project."
                ) : (
                  <button className="primary" onClick={newProject}>
                    Create first project
                  </button>
                )}
              </div>
            ) : isProject ? (
              <>
                <div className="tabs row">
                  {tabs.map(([n, I]) => (
                    <button
                      key={n}
                      className={view === n ? "current" : ""}
                      onClick={() => {
                        V(n);
                        post("pref", { view: n });
                      }}
                    >
                      <I />
                      {n}
                    </button>
                  ))}
                </div>
                {!["Discussion", "Overview"].includes(view) && toolbar}
                {view === "Board" ? (
                  <Board x={x} items={items} />
                ) : view === "List" ? (
                  list(items)
                ) : view === "Calendar" ? (
                  calendar()
                ) : view === "Timeline" ? (
                  timeline()
                ) : view === "Discussion" ? (
                  <Comments x={x} p={p} />
                ) : (
                  <>
                    <div className="panel pad">
                      <h2>
                        {project.status} · {done}/{all.length} complete
                      </h2>
                      <p>{project.description}</p>
                      <p>
                        {project.start} → {project.due || "No deadline"}
                      </p>
                      {project.milestones?.map((m) => (
                        <p key={m}>◇ {m}</p>
                      ))}
                      <progress value={done} max={all.length || 1} />
                    </div>
                    <History x={x} entries={events.filter((a) => a.p === p)} />
                  </>
                )}
              </>
            ) : page === "My tasks" ? (
              <>
                {toolbar}
                {list(items)}
              </>
            ) : page === "Documents" ? (
              currentDoc ? (
                <React.Suspense fallback={<p>Opening editor…</p>}>
                  <Editor key={doc} x={x} d={currentDoc} />
                </React.Suspense>
              ) : (
                <>
                  <div className="search">
                    <Search />
                    <input
                      value={q}
                      placeholder="Search documents"
                      onChange={(e) => Q(e.target.value)}
                    />
                  </div>
                  <div className="tiles">
                    {[...docs]
                      .sort((a, b) => a.folder.localeCompare(b.folder))
                      .filter((d) =>
                        (d.title + d.folder + d.body)
                          .toLowerCase()
                          .includes(q.toLowerCase()),
                      )
                      .map((d) => (
                        <button
                          className="panel tile"
                          key={d.id}
                          onClick={() => J(d.id)}
                        >
                          <FileText />
                          <small>
                            {projects.find((a) => a.id === d.p)?.title} /{" "}
                            {d.folder || "General"}{" "}
                            {d.archived ? "· Archived" : ""}
                          </small>
                          <h2>{d.title}</h2>
                          <p>{d.body.slice(0, 100) || "Open document"}</p>
                        </button>
                      ))}
                  </div>
                  {!docs.length && (
                    <p>Create a project and add your first shared document.</p>
                  )}
                </>
              )
            ) : page === "Files" ? (
              <Files x={x} />
            ) : page === "Activity" ? (
              <History x={x} entries={events} />
            ) : page === "Analytics" ? (
              <Analytics x={x} />
            ) : page === "Members" ? (
              <Members x={x} />
            ) : (
              <div className="panel">
                {notes.map((n) => (
                  <button
                    className="line full"
                    key={n.id}
                    onClick={() => {
                      post("read", { id: n.id });
                      const t = tasks.find((t) => t.id === n.resource);
                      if (t) open("Task", t);
                    }}
                  >
                    {!n.read && <span className="dot" />}
                    {n.body}
                    <i />
                    <small>{new Date(n.created).toLocaleString()}</small>
                  </button>
                ))}
                {!notes.length && <p className="pad">You’re all caught up.</p>}
              </div>
            )}
          </div>
        )}
      </main>
      {modal && <Forms key={modal} x={x} />}
    </div>
  );
}
function History({ x, entries }: any) {
  const [a, A] = useState(""),
    [q, Q] = useState(""),
    [audit, U] = useState(false);
  return (
    <>
      <div className="row toolbar wrap">
        <Field
          options={[{ id: "", name: "All members" }, ...x.people]}
          value={a}
          onChange={A}
        />
        <Field placeholder="Filter actions" value={q} onChange={Q} />
        {x.admin && (
          <button className="outline" onClick={() => U(!audit)}>
            {audit ? "All activity" : "Admin audit"}
          </button>
        )}
      </div>
      <div className="panel">
        {(audit ? x.audit : entries)
          .filter(
            (e) =>
              (!a || e.user === a) &&
              e.body.toLowerCase().includes(q.toLowerCase()),
          )
          .map((e) => (
            <div className="line row" key={e.id}>
              <Avatar person={x.person(e.user)} />
              <b>{x.person(e.user)?.name}</b>
              {e.body}
              <i />
              <small>{new Date(e.created).toLocaleString()}</small>
            </div>
          ))}
      </div>
    </>
  );
}
function Analytics({ x }: any) {
  const { tasks, projects, people, stats } = x;
  const [days, D] = useState("7");
  return (
    <>
      <div className="tiles">
        {[
          [
            "Active projects",
            projects.filter((p) => p.status === "Active").length,
          ],
          ["Total tasks", tasks.length],
          ["Completed", tasks.filter((t) => t.status === "Done").length],
          [
            "Overdue",
            tasks.filter((t) => t.due && t.due < day() && t.status !== "Done")
              .length,
          ],
        ].map(([k, v]) => (
          <div className="panel pad" key={k}>
            <p>{k}</p>
            <h1>{v}</h1>
          </div>
        ))}
      </div>
      <div className="tiles">
        {[
          ["Status", stages, "status"],
          ["Priority", priorities, "priority"],
          ["Workload", people, "assignee"],
        ].map(([k, values, field]: any) => (
          <div className="panel pad" key={k}>
            <h2>{k}</h2>
            {values.map((v, i) => {
              const n =
                field === "status"
                  ? stats.find((a) => a._id === v)?.count || 0
                  : tasks.filter((t) => t[field] === (v.id || v)).length;
              return (
                <div key={v.id || v}>
                  <p className="row between">
                    {v.name || v}
                    <b>{n}</b>
                  </p>
                  <div className="bar">
                    <div
                      style={{
                        width: (100 * n) / (tasks.length || 1) + "%",
                        background: colors[i % 5],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="panel pad">
        <div className="row between">
          <h2>Tasks completed by last update</h2>
          <Field
            value={days}
            onChange={D}
            options={[
              { id: "7", name: "Last 7 days" },
              { id: "30", name: "Last 30 days" },
            ]}
          />
        </div>
        <div className="trend">
          {Array.from({ length: +days }, (_, i) => {
            const d = day(i + 1 - Number(days)),
              n = tasks.filter(
                (t) => t.status === "Done" && t.updated?.startsWith(d),
              ).length;
            return (
              <div key={d} title={d + " · " + n}>
                <small>{n}</small>
                <div style={{ height: Math.min(n * 16 + 3, 120) }} />
                <small>{d.slice(-2)}</small>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
function Members({ x }: any) {
  return (
    <div className="panel">
      {x.people.map((u) => (
        <div className="line row" key={u.id}>
          <Avatar person={u} />
          <b>{u.name}</b>
          <small>{x.online.includes(u.id) ? "🟢 Online" : "Offline"}</small>
          <i />
          {x.admin &&
          u.role !== "Owner" &&
          (x.role === "Owner" || u.role !== "Admin") ? (
            <>
              <Field
                value={u.role}
                options={
                  x.role === "Owner"
                    ? ["Admin", "Manager", "Member"]
                    : ["Manager", "Member"]
                }
                onChange={(role) => x.post("role", { id: u.id, role })}
              />
              <button
                title="Remove member"
                onClick={() =>
                  confirm("Remove " + u.name + "?") &&
                  x.post("kick", { id: u.id })
                }
              >
                <Trash2 />
              </button>
            </>
          ) : (
            u.role
          )}
        </div>
      ))}
      {x.requests?.map((a) => (
        <div className="line row" key={a.id}>
          Request · {a.name} ({a.email})<i />
          <button onClick={() => x.post("approve", a)}>Approve</button>
          <button onClick={() => x.post("reject", a)}>Decline</button>
        </div>
      ))}
      {x.invites?.map((a) => (
        <div key={a.id} className="line row">
          Pending · {a.email}
          <i />
          <button onClick={() => x.post("cancel", { id: a.id })}>Revoke</button>
        </div>
      ))}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <Root />
  </QueryClientProvider>,
);
