import { c, row, uid } from "./db.ts";
import { check, title, mail } from "./auth.ts";
import { stages, priorities, roles, visible, cyclic } from "./shared.ts";
import { z } from "zod";
import sanitize from "sanitize-html";
import fs from "node:fs/promises";
import multer from "multer";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
const str = z.string().max(20000),
  ids = z.array(z.string().uuid()).max(300),
  date = z.string().regex(/^$|^\d{4}-\d\d-\d\d$/);
const taskSchema = z.object({
  title,
  body: str,
  status: z.enum(stages),
  priority: z.enum(priorities),
  labels: z.array(title).max(12),
  due: date,
  assignee: z.string(),
  deps: ids,
  sub: z.array(z.object({ text: title, done: z.boolean() })).max(100),
  pos: z.number().finite(),
  repeat: z.enum(["", "Weekly", "Monthly"]).optional(),
});
export async function scope(w: string, user: string) {
  const m = await c("members").findOne({ w, user }),
    space = await c("spaces").findOne({ id: w });
  check(m && space);
  const role = m!.role,
    admin = roles.indexOf(role) < 2;
  const projects = (
    await c("projects").find({ w }).sort({ created: 1, _id: 1 }).toArray()
  ).filter((p) => visible(p, user, role));
  const allowed = projects.map((p) => p.id);
  return {
    w,
    user,
    role,
    admin,
    projects,
    allowed,
    space: space!,
    filter: { w, p: { $in: allowed } },
  };
}
const bucket = process.env.S3_BUCKET,
  s3 = bucket ? new S3Client({}) : null;
async function removeFile(f: any) {
  if (f.cloud)
    await s3!.send(new DeleteObjectCommand({ Bucket: bucket, Key: f.id }));
  else await fs.rm(".data/" + f.id, { force: true });
  await c("files").deleteOne({ id: f.id });
}
const upload = multer({
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
}).single("file");
export function routes(app: any, io: any) {
  app.use("/api/w/:w", async (req, res, next) => {
    req.ctx = await scope(req.params.w, req.user.id);
    next();
  });
  app.get("/api/w/:w", async (req, res) => {
    const { w, user, role, admin, projects, filter, space, allowed } = req.ctx;
    check(!space.deleted);
    const members = await c("members").find({ w }).toArray();
    const users = await c("users")
      .find(
        { id: { $in: members.map((m) => m.user) } },
        { projection: { id: 1, name: 1, avatar: 1, bio: 1 } },
      )
      .toArray();
    const data: any = {
      space,
      role,
      projects,
      people: users.map((u) => ({
        ...u,
        role: members.find((m) => m.user === u.id)?.role,
      })),
    };
    await Promise.all(
      [
        "tasks",
        "docs",
        "comments",
        "files",
        "notes",
        "events",
        "audit",
        "invites",
        "requests",
        "prefs",
      ].map(async (n) => {
        if (["audit", "invites", "requests"].includes(n) && !admin) return;
        const query = ["invites", "requests"].includes(n)
          ? { w }
          : n === "prefs"
            ? { w, user }
            : n === "events" || n === "notes" || n === "audit"
              ? {
                  w,
                  p: { $in: [...allowed, null] },
                  ...(n === "notes" ? { user } : {}),
                }
              : filter;
        data[n] = await c(n)
          .find(query, { projection: { state: 0 } })
          .sort({ created: -1 })
          .limit(["events", "audit", "notes"].includes(n) ? 200 : 0)
          .toArray();
      }),
    );
    data.stats = await c("tasks")
      .aggregate([
        { $match: filter },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();
    res.json(data);
  });
  app.get("/api/w/:w/search", async (req, res) => {
    const { filter, w, allowed, space } = req.ctx;
    check(!space.deleted);
    const term = z.string().trim().min(1).max(100).parse(req.query.q);
    const results = await Promise.all(
      ["tasks", "docs", "projects", "comments"].map(async (n) => {
        const scope = n === "projects" ? { w, id: { $in: allowed } } : filter;
        return c(n)
          .find(
            { ...scope, $text: { $search: term } },
            { projection: { id: 1, score: { $meta: "textScore" } } },
          )
          .sort({ score: { $meta: "textScore" } })
          .limit(25)
          .toArray();
      }),
    );
    res.json(
      results
        .flat()
        .sort((a, b) => b.score - a.score)
        .map((r) => r.id),
    );
  });
  app.get("/api/w/:w/file/:id", async (req, res) => {
    const x = req.ctx;
    check(!x.space.deleted);
    const f = await c("files").findOne({ ...x.filter, id: req.params.id });
    check(f);
    if (f!.cloud)
      return res.redirect(
        await getSignedUrl(
          s3!,
          new GetObjectCommand({ Bucket: bucket, Key: f!.id }),
          { expiresIn: 90 },
        ),
      );
    res.set({
      "Content-Type": f!.type,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Content-Disposition":
        (req.query.download ? "attachment" : "inline") +
        "; filename*=UTF-8''" +
        encodeURIComponent(f!.title),
    });
    res.sendFile(f!.id, { root: process.cwd() + "/.data", dotfiles: "allow" });
  });
  app.post("/api/w/:w/:op", upload, async (req, res) => {
    const { w, user, role, admin, projects, space, filter } = req.ctx,
      { op } = req.params,
      b = req.body;
    const id = z.string().optional().parse(b.id),
      now = new Date();
    let p: any = null,
      result: any = {},
      action = "",
      sensitive = false,
      resource = id;
    const notify = async (to: string, body: string) => {
      if (
        to &&
        to !== user &&
        (await c("members").findOne({ w, user: to })) &&
        (await c("users").findOne({ id: to, muted: { $ne: true } }))
      )
        await c("notes").insertOne(
          row({ w, p, user: to, body, resource, read: false }),
        );
    };
    check(!space.deleted || ["restore", "purge"].includes(op));
    if (["space", "removeSpace", "restore", "purge"].includes(op)) {
      check(op === "space" ? admin : role === "Owner");
      sensitive = true;
      if (op === "purge") {
        check(space.deleted);
        for (const f of await c("files").find({ w }).toArray())
          await removeFile(f);
        for (const n of [
          "projects",
          "members",
          "tasks",
          "docs",
          "versions",
          "comments",
          "events",
          "audit",
          "invites",
          "requests",
          "prefs",
          "notes",
        ])
          await c(n).deleteMany({ w });
        await c("spaces").deleteOne({ id: w });
        io.to(w).emit("refresh");
        io.in(w).disconnectSockets(true);
        return res.json({});
      }
      await c("spaces").updateOne(
        { id: w },
        {
          $set:
            op === "space"
              ? {
                  title: title.parse(b.title),
                  description: str.parse(b.description),
                }
              : { deleted: op === "restore" ? null : now },
        },
      );
      action =
        op === "space"
          ? "updated workspace settings"
          : op === "restore"
            ? "restored workspace"
            : "moved workspace to trash";
    } else if (op === "invite") {
      check(admin);
      const email = z.string().trim().toLowerCase().email().parse(b.email);
      const invite = row({
        w,
        email,
        expires: new Date(Date.now() + 604800000),
      });
      await c("invites").insertOne(invite);
      result.link = process.env.APP_URL + "/?invite=" + invite.id;
      await mail(email, "Join " + space.title, result.link);
      action = "invited a member";
      sensitive = true;
    } else if (op === "approve" || op === "reject") {
      check(admin);
      const pending = await c("requests").findOne({ id, w });
      check(pending);
      if (op === "approve")
        await c("members").updateOne(
          { w, user: pending!.user },
          { $setOnInsert: row({ w, user: pending!.user, role: "Member" }) },
          { upsert: true },
        );
      await c("requests").deleteOne({ w, id });
      action =
        op === "approve"
          ? "approved a membership request"
          : "declined a membership request";
      sensitive = true;
    } else if (op === "cancel") {
      check(admin);
      await c("invites").deleteOne({ w, id });
      action = "revoked an invitation";
      sensitive = true;
    } else if (op === "role" || op === "kick") {
      const m = await c("members").findOne({ w, user: id });
      check(
        admin &&
          m &&
          m.role !== "Owner" &&
          (role === "Owner" || (m.role !== "Admin" && b.role !== "Admin")),
      );
      if (op === "role") {
        check(roles.slice(1).includes(b.role));
        await c("members").updateOne(
          { w, user: id },
          { $set: { role: b.role } },
        );
        await notify(id!, "Your role is now " + b.role);
      } else {
        await c("members").deleteOne({ w, user: id });
        await c("projects").updateMany(
          { w },
          { $pull: { members: id } as any },
        );
      }
      action =
        op === "kick" ? "removed a member" : "changed member role to " + b.role;
      sensitive = true;
    } else if (op === "read") {
      await c("notes").updateMany(
        { w, user, ...(id ? { id } : {}) },
        { $set: { read: true } },
      );
    } else if (op === "project") {
      const data = z
        .object({
          title,
          description: str,
          members: ids,
          private: z.boolean(),
          status: z.enum(["Active", "On hold", "Completed", "Archived"]),
          due: date,
          start: date.optional(),
          milestones: z.array(title).optional(),
        })
        .parse(b);
      check(
        admin ||
          (role === "Manager" &&
            (!id ||
              projects.some((t) => t.id === id && t.members.includes(user)))),
      );
      if (!data.members.includes(user)) data.members.push(user);
      check(
        (await c("members").countDocuments({
          w,
          user: { $in: data.members },
        })) === data.members.length,
      );
      if (id) {
        check(projects.some((t) => t.id === id));
        await c("projects").updateOne({ w, id }, { $set: data });
        p = id;
      } else {
        const project = row({ w, ...data });
        await c("projects").insertOne(project);
        p = project.id;
      }
      action = (id ? "updated " : "created ") + data.title;
      result.id = p;
      for (const to of data.members)
        await notify(to, req.user.name + " " + action);
    } else {
      const project = projects.find((t) => t.id === b.p);
      check(project);
      p = project.id;
      const q = { w, p },
        manage =
          admin || (role === "Manager" && project.members.includes(user));
      const get = async (n: string, key: any = id) => {
        const item = await c(n).findOne({ ...q, id: z.string().parse(key) });
        check(item, "Resource unavailable", 404);
        return item!;
      };
      if (op === "pref") {
        await c("prefs").updateOne(
          { ...q, user },
          { $set: { view: title.parse(b.view) }, $setOnInsert: { id: uid() } },
          { upsert: true },
        );
      } else if (op === "task") {
        const data = taskSchema.parse(b);
        data.body = sanitize(data.body, {
          allowedTags: [
            "p",
            "br",
            "strong",
            "em",
            "ul",
            "ol",
            "li",
            "code",
            "pre",
            "h2",
            "s",
            "blockquote",
          ],
          allowedAttributes: {},
        });
        if (data.assignee)
          check(
            (await c("members").findOne({ w, user: data.assignee })) &&
              (!project.private ||
                project.members.includes(data.assignee) ||
                data.assignee === space.owner),
          );
        const existing = id ? await get("tasks") : null;
        const tasks = await c("tasks").find(q).toArray();
        check(
          data.deps.every((d) => tasks.some((t) => t.id === d)) &&
            !cyclic(tasks, id || "", data.deps),
          "Invalid or circular dependency",
          400,
        );
        if (id) {
          const update = await c("tasks").updateOne(
            { ...q, id, v: z.number().parse(b.v) },
            { $set: { ...data, updated: now }, $inc: { v: 1 } },
          );
          check(
            update.matchedCount,
            "Someone edited this task. Reopen it to see their changes.",
            409,
          );
          if (
            data.repeat &&
            data.status === "Done" &&
            existing!.status !== "Done"
          ) {
            const next = new Date(
              (data.due || now.toISOString().slice(0, 10)) + "T12:00Z",
            );
            if (data.repeat === "Weekly")
              next.setUTCDate(next.getUTCDate() + 7);
            else next.setUTCMonth(next.getUTCMonth() + 1);
            const s = await c("spaces").findOneAndUpdate(
              { id: w },
              { $inc: { counter: 1 } },
              { returnDocument: "after" },
            );
            await c("tasks").insertOne(
              row({
                ...q,
                ...data,
                status: "To do",
                due: next.toISOString().slice(0, 10),
                num: s!.counter,
                v: 0,
                watch: [],
                updated: now,
              }),
            );
          }
        } else {
          const s = await c("spaces").findOneAndUpdate(
            { id: w },
            { $inc: { counter: 1 } },
            { returnDocument: "after" },
          );
          const task = row({
            ...q,
            ...data,
            num: s!.counter,
            v: 0,
            watch: [],
            updated: now,
          });
          await c("tasks").insertOne(task);
          resource = task.id;
        }
        result.id = resource;
        action = !id
          ? "created " + data.title
          : existing!.status !== data.status
            ? "moved " + data.title + " to " + data.status
            : "updated " + data.title;
        if (data.assignee !== existing?.assignee)
          await notify(data.assignee, "Assigned to you · " + data.title);
        for (const to of existing?.watch || []) await notify(to, action);
      } else if (op === "watch") {
        const t = await get("tasks");
        await c("tasks").updateOne(
          { ...q, id },
          (t.watch.includes(user)
            ? { $pull: { watch: user } }
            : { $addToSet: { watch: user } }) as any,
        );
      } else if (op === "deleteTask") {
        const t = await get("tasks");
        await c("tasks").deleteOne({ ...q, id });
        await c("tasks").updateMany(q, { $pull: { deps: id } as any });
        await c("comments").deleteMany({ ...q, task: id });
        for (const f of await c("files")
          .find({ ...q, task: id })
          .toArray())
          await removeFile(f);
        action = "deleted " + t.title;
      } else if (op === "comment") {
        const task = b.task ? await get("tasks", b.task) : null,
          body = str.trim().min(1).parse(b.body);
        if (id) {
          const old = await get("comments");
          check(old.user === user);
          await c("comments").updateOne(
            { ...q, id },
            { $set: { body, edited: true } },
          );
        } else {
          const parent = b.parent ? await get("comments", b.parent) : null;
          if (parent)
            check(parent.task === task?.id || (!parent.task && !task));
          const comment = row({
            ...q,
            user,
            task: task?.id || "",
            parent: parent?.id || "",
            body,
            reactions: [],
          });
          await c("comments").insertOne(comment);
          result.id = comment.id;
          resource = task?.id;
          const targets = new Set<string>([
            task?.assignee,
            parent?.user,
            ...(task?.watch || []),
          ]);
          const members = await c("members").distinct("user", { w });
          for (const u of await c("users")
            .find({ id: { $in: members } })
            .toArray())
            if (body.includes("@" + u.name)) targets.add(u.id);
          for (const to of targets)
            await notify(
              to,
              req.user.name + " commented on " + (task?.title || project.title),
            );
        }
        action = "commented on " + (task?.title || project.title);
      } else if (op === "react" || op === "deleteComment") {
        const item = await get("comments");
        if (op === "deleteComment") {
          check(item.user === user);
          await c("comments").updateOne(
            { ...q, id },
            { $set: { body: "[deleted]", removed: true } },
          );
        } else {
          const key = user + ":" + z.enum(["👍", "❤️", "🎉"]).parse(b.emoji);
          await c("comments").updateOne(
            { ...q, id },
            (item.reactions.includes(key)
              ? { $pull: { reactions: key } }
              : { $addToSet: { reactions: key } }) as any,
          );
        }
      } else if (op === "doc") {
        const data = z
          .object({ title, folder: str, editors: ids, archived: z.boolean() })
          .parse(b);
        if (id) {
          const d = await get("docs");
          check(manage || d.user === user);
          await c("docs").updateOne({ ...q, id }, { $set: data });
        } else {
          const d = row({ ...q, ...data, user, body: "" });
          await c("docs").insertOne(d);
          resource = d.id;
        }
        result.id = resource;
        action = (id ? "updated " : "created ") + data.title;
        for (const to of data.editors)
          await notify(to, "Document shared · " + data.title);
      } else if (["versions", "restoreDoc", "deleteDoc"].includes(op)) {
        const d = await get("docs");
        if (op === "versions")
          return res.json(
            await c("versions")
              .find({ ...q, doc: id }, { projection: { state: 0 } })
              .sort({ created: -1 })
              .limit(40)
              .toArray(),
          );
        check(manage || d.user === user);
        if (op === "deleteDoc") {
          await c("docs").deleteOne({ ...q, id });
          await c("versions").deleteMany({ ...q, doc: id });
          for (const f of await c("files")
            .find({ ...q, doc: id })
            .toArray())
            await removeFile(f);
        } else {
          const v = await get("versions", b.version);
          check(v.doc === id);
          await c("docs").updateOne(
            { ...q, id },
            { $set: { state: v.state, body: v.body, epoch: uid() } },
          );
          io.to(id).emit("reloadDoc");
        }
        action = (op === "deleteDoc" ? "deleted " : "restored ") + d.title;
      } else if (op === "upload") {
        const f = req.file;
        check(
          f &&
            [
              "image/png",
              "image/jpeg",
              "image/webp",
              "application/pdf",
              "text/plain",
              "text/csv",
            ].includes(f.mimetype),
          "Choose an image, PDF, CSV or text file",
          400,
        );
        if (b.task) await get("tasks", b.task);
        if (b.doc) await get("docs", b.doc);
        if (b.comment) await get("comments", b.comment);
        const file = row({
          ...q,
          user,
          title: f.originalname,
          size: f.size,
          type: f.mimetype,
          task: b.task || "",
          doc: b.doc || "",
          comment: b.comment || "",
          cloud: !!bucket,
        });
        if (s3)
          await s3.send(
            new PutObjectCommand({
              Bucket: bucket,
              Key: file.id,
              Body: f.buffer,
              ContentType: f.mimetype,
            }),
          );
        else await fs.writeFile(".data/" + file.id, f.buffer);
        await c("files").insertOne(file);
        action = "uploaded " + file.title;
        result.id = file.id;
      } else if (op === "deleteFile") {
        const f = await get("files");
        check(manage || user === f.user);
        await removeFile(f);
        action = "removed " + f.title;
      } else check(false);
    }
    if (action) {
      const event = row({ w, p, user, body: action, resource });
      await c("events").insertOne({ ...event });
      if (sensitive) await c("audit").insertOne({ ...event });
    }
    io.to(w).emit("refresh");
    if (
      ["role", "kick", "project", "removeSpace", "doc", "deleteDoc"].includes(
        op,
      )
    )
      io.in(w).disconnectSockets(true);
    res.json(result);
  });
}
