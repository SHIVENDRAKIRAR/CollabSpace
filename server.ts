import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { auth, session, setupMail, check } from "./auth.ts";
import { connect, c, row } from "./db.ts";
import { routes, scope } from "./api.ts";
import { ZodError } from "zod";
import * as Y from "yjs";
import fs from "node:fs";
import { Redis } from "ioredis";
import { createAdapter } from "@socket.io/redis-adapter";
if (fs.existsSync(".env")) process.loadEnvFile();
const port = Number(process.env.PORT || 4173);
const origin = (process.env.APP_URL ||= "http://localhost:" + port);
fs.mkdirSync(".data", { recursive: true });
await connect();
setupMail();
const app = express(),
  server = createServer(app);
const io = new Server(server, {
  allowRequest: (req, done) =>
    done(null, !req.headers.origin || req.headers.origin === origin),
});
if (process.env.REDIS_URL) {
  const pub = new Redis(process.env.REDIS_URL);
  io.adapter(createAdapter(pub, pub.duplicate()));
}
app.disable("x-powered-by");
app.use(
  "/api",
  rateLimit({ windowMs: 60000, limit: 600 }),
  cookies(),
  express.json({ limit: "1mb" }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    check(
      !req.headers.origin || req.headers.origin === origin,
      "Use " + origin + " to access this server",
    );
    next();
  },
);
auth(app, io);
routes(app, io);
app.use("/api", (_, res) => res.status(404).json({ error: "Not found" }));
app.use((err: any, req: any, res: any, next: any) => {
  if (err instanceof ZodError)
    return res
      .status(400)
      .json({
        error: err.issues[0].path.join(".") + " " + err.issues[0].message,
      });
  if (err.code === 11000)
    return res.status(409).json({ error: "Already exists" });
  if (err.code === "LIMIT_FILE_SIZE")
    return res.status(413).json({ error: "8 MB maximum" });
  if (!err.status) console.error(err);
  res
    .status(err.status || 500)
    .json({ error: err.status ? err.message : "Could not complete request" });
});
async function deadlines() {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  for (const task of await c("tasks")
    .find({ due: tomorrow, status: { $ne: "Done" }, assignee: { $ne: "" } })
    .toArray()) {
    const { w, p, assignee: user, id } = task;
    if (!(await c("users").findOne({ id: user, muted: { $ne: true } })))
      continue;
    const uniqueKey = [user, id, tomorrow].join("/");
    const result = await c("notes").updateOne(
      { uniqueKey },
      {
        $setOnInsert: row({
          w,
          p,
          user,
          uniqueKey,
          read: false,
          resource: id,
          body: "Due tomorrow · " + task.title,
        }),
      },
      { upsert: true },
    );
    if (result.upsertedCount) io.to(w).emit("refresh");
  }
}
setInterval(() => deadlines().catch(console.error), 15 * 60000).unref();
void deadlines().catch(console.error);
const presence = async (w: string) =>
  io
    .to(w)
    .emit("online", [
      ...new Set((await io.in(w).fetchSockets()).map((s) => s.data.user)),
    ]);
io.on("connection", (socket) => {
  const sid = socket.handshake.headers.cookie
    ?.split("; ")
    .find((x) => x.startsWith("sid="))
    ?.slice(4);
  const { w } = socket.handshake.auth;
  const access = async () => {
    const s = await session(sid);
    check(s && typeof w === "string");
    const ctx = await scope(w, s!.user);
    check(!ctx.space.deleted);
    return ctx;
  };
  access()
    .then(async (x) => {
      const current = await session(sid);
      if (!current) return socket.disconnect();
      socket.data.user = x.user;
      await socket.join([w, "session:" + current.id, "user:" + x.user]);
      const timer = setTimeout(
        () => socket.disconnect(),
        Math.max(1, current.expires.getTime() - Date.now()),
      );
      socket.on("disconnect", () => clearTimeout(timer));
      await presence(w);
      socket.on("disconnect", () => void presence(w));
    })
    .catch(() => socket.disconnect());
  socket.on("typing", async (p, task) => {
    try {
      const x = await access();
      if (x.allowed.includes(p))
        socket.to("project:" + p).emit("typing", x.user, task);
    } catch {
      socket.disconnect();
    }
  });
  socket.on("project", async (p) => {
    try {
      if ((await access()).allowed.includes(p))
        await socket.join("project:" + p);
    } catch {
      socket.disconnect();
    }
  });
  socket.on("leaveDoc", (id) => {
    if (typeof id === "string" && id !== w && !id.includes(":"))
      socket.leave(id);
  });
  socket.on("doc", async (data, cb) => {
    try {
      const x = await access(),
        user = x.user;
      check(typeof data.id === "string");
      const q = { ...x.filter, id: data.id };
      const d = await c("docs").findOne(q);
      check(d);
      const edit =
        x.admin ||
        user === d!.user ||
        !d!.editors.length ||
        d!.editors.includes(user);
      if (data.op === "open") {
        await socket.join(d!.id);
        return cb({ state: d!.state, body: d!.body, edit, epoch: d!.epoch });
      }
      check(socket.rooms.has(d!.id) && data.epoch === d!.epoch);
      if (data.op === "cursor") {
        socket.to(d!.id).emit("cursor", data.update);
        return;
      }
      check(edit && typeof data.body === "string");
      for (let i = 0; i < 6; i++) {
        const prev = await c("docs").findOne({ ...q, epoch: d!.epoch ?? null });
        check(prev);
        const doc = new Y.Doc();
        if (prev!.state) Y.applyUpdate(doc, Buffer.from(prev!.state, "base64"));
        Y.applyUpdate(doc, new Uint8Array(data.update));
        const state = Buffer.from(Y.encodeStateAsUpdate(doc)).toString(
            "base64",
          ),
          body = data.body.slice(0, 50000);
        check(state.length < 4000000);
        const ok = await c("docs").updateOne(
          { ...q, epoch: d!.epoch ?? null, state: prev!.state ?? null },
          { $set: { state, body, updated: new Date() } },
        );
        if (ok.matchedCount) {
          await c("versions").insertOne(
            row({ w, p: d!.p, doc: d!.id, user, state, body }),
          );
          socket.to(d!.id).emit("change", data.update);
          cb?.({ ok: true });
          return;
        }
      }
      cb?.({ error: "Retry save" });
    } catch {
      cb?.({ error: "Document unavailable or permissions changed" });
    }
  });
});
if (process.argv.includes("--prod")) {
  app.use(express.static("dist"));
  app.use((_, res) => res.sendFile(process.cwd() + "/dist/index.html"));
} else {
  const vite = await (
    await import("vite")
  ).createServer({
    server: {
      middlewareMode: true,
      hmr: { server },
      fs: { deny: ["**/.data/**", "**/.env*", "**/.git/**"] },
    },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
server.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("CollabSpace " + origin),
);
