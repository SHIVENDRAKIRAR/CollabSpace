import { c, row, uid, digest, workspace } from "./db.ts";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import { Queue, Worker } from "bullmq";
export const check = (ok: any, msg = "Access denied", status = 403) => {
  if (!ok) throw Object.assign(new Error(msg), { status });
};
export const title = z.string().trim().min(1).max(120);
const email = z.string().trim().toLowerCase().email().max(200),
  password = z
    .string()
    .min(8)
    .max(72)
    .refine((s) => Buffer.byteLength(s) <= 72, "Maximum 72 bytes");
const env = process.env;
let queue: any;
const send = async (data: any) =>
  nodemailer
    .createTransport(env.SMTP_URL!)
    .sendMail({ ...data, from: env.MAIL_FROM });
export function setupMail() {
  if (env.REDIS_URL && env.SMTP_URL) {
    const connection = { url: env.REDIS_URL };
    queue = new Queue("mail", { connection });
    new Worker(
      "mail",
      async (job) => {
        await send(job.data);
      },
      { connection },
    ).on("error", (err) => console.warn(err.message));
  }
}
export async function mail(to: string, subject: string, link: string) {
  if (!env.SMTP_URL) {
    console.log("Local mail:", to, subject, link);
    return;
  }
  const data = { to, subject, text: subject + "\n" + link };
  if (queue)
    await queue.add("send", data, {
      attempts: 4,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: true,
    });
  else await send(data);
}
export async function session(raw = "") {
  return c("sessions").findOne({
    hash: digest(raw),
    expires: { $gt: new Date() },
  });
}
export async function token(user: any, kind: string) {
  const key = uid();
  await c("tokens").insertOne(
    row({
      hash: digest(key),
      user: user.id,
      kind,
      expires: new Date(Date.now() + 3600000),
    }),
  );
  await mail(
    user.email,
    kind === "reset" ? "Reset your password" : "Verify your email",
    env.APP_URL + "/?" + kind + "=" + key,
  );
}
export function auth(app: any, io: any) {
  app.get("/api/config", (_, res) =>
    res.json({ google: env.GOOGLE_CLIENT_ID, demo: env.DEMO !== "false" }),
  );
  app.post(
    "/api/auth/:op",
    rateLimit({ windowMs: 60000, limit: 25 }),
    async (req, res) => {
      const { op } = req.params,
        b = req.body;
      let u: any;
      if (op === "demo") {
        check(env.DEMO !== "false");
        u = row({
          name: "Alex Morgan",
          email: uid() + "@demo.invalid",
          demo: true,
        });
        await c("users").insertOne(u);
        await workspace(u.id, "Northstar", true);
      } else if (["verify", "reset"].includes(op)) {
        const pass =
          op === "reset"
            ? await bcrypt.hash(password.parse(b.password), 12)
            : null;
        const t = await c("tokens").findOneAndDelete({
          hash: digest(z.string().parse(b.key)),
          kind: op,
          expires: { $gt: new Date() },
        });
        check(t, "Link expired or already used", 400);
        await c("users").updateOne(
          { id: t!.user },
          { $set: pass ? { pass } : { verified: true } },
        );
        if (pass) {
          await c("sessions").deleteMany({ user: t!.user });
          io.in("user:" + t!.user).disconnectSockets(true);
        }
        return res.json({ ok: true });
      } else if (op === "google") {
        check(env.GOOGLE_CLIENT_ID);
        const ticket = await new OAuth2Client().verifyIdToken({
          idToken: b.credential,
          audience: env.GOOGLE_CLIENT_ID,
        });
        const profile = ticket.getPayload()!;
        check(profile.email_verified);
        const address = email.parse(profile.email);
        u = await c("users").findOne({ email: address });
        if (!u) {
          u = row({
            email: address,
            name: profile.name || address,
            verified: true,
          });
          await c("users").insertOne(u);
        } else
          check(
            u.verified,
            "Verify your account email before connecting Google.",
          );
      } else {
        const address = email.parse(b.email);
        check(!address.endsWith(".invalid"));
        u = await c("users").findOne({ email: address });
        if (op === "forgot") {
          if (u) await token(u, "reset");
          return res.json({ ok: true });
        }
        if (op === "signup") {
          check(!u, "This email is already registered", 409);
          u = row({
            email: address,
            name: title.parse(b.name),
            pass: await bcrypt.hash(password.parse(b.password), 12),
          });
          await c("users").insertOne(u);
          await token(u, "verify");
        } else
          check(
            op === "login" &&
              u?.pass &&
              (await bcrypt.compare(password.parse(b.password), u.pass)),
            "Email or password incorrect",
            401,
          );
      }
      const key = uid(),
        expires = new Date(Date.now() + 604800000);
      await c("sessions").insertOne(
        row({
          user: u.id,
          hash: digest(key),
          expires,
          agent: req.get("user-agent")?.slice(0, 150),
        }),
      );
      res
        .cookie("sid", key, {
          httpOnly: true,
          sameSite: "lax",
          secure: env.APP_URL!.startsWith("https"),
          expires,
        })
        .json({ ok: true });
    },
  );
  app.use("/api", async (req, res, next) => {
    const s = await session(req.cookies.sid);
    check(s, "Sign in to continue", 401);
    req.sid = s!.id;
    req.user = await c("users").findOne({ id: s!.user });
    check(req.user, "Session ended", 401);
    next();
  });
  app.get("/api/me", async (req, res) => {
    const { pass, _id, ...me } = req.user;
    const memberships = await c("members").find({ user: me.id }).toArray();
    const spaces = await c("spaces")
      .find({ id: { $in: memberships.map((m) => m.w) } })
      .toArray();
    const sessions = await c("sessions")
      .find({ user: me.id }, { projection: { hash: 0 } })
      .toArray();
    res.json({ me, spaces, sessions, sid: req.sid });
  });
  app.post("/api/account/:op", async (req, res) => {
    const u = req.user,
      user = u.id,
      { op } = req.params,
      b = req.body;
    if (op === "logout" || op === "revoke") {
      const id = op === "logout" ? req.sid : z.string().parse(b.id);
      const r = await c("sessions").deleteOne({ user, id });
      if (r.deletedCount) io.in("session:" + id).disconnectSockets(true);
    } else if (op === "verify") await token(u, "verify");
    else if (op === "profile")
      await c("users").updateOne(
        { id: user },
        {
          $set: z
            .object({
              name: title,
              bio: z.string().max(500),
              muted: z.boolean(),
              avatar: z
                .string()
                .regex(
                  /^$|^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/,
                )
                .max(250000),
            })
            .parse(b),
        },
      );
    else if (op === "password") {
      check(
        u.pass && (await bcrypt.compare(String(b.old), u.pass)),
        "Incorrect current password",
      );
      await c("users").updateOne(
        { id: user },
        { $set: { pass: await bcrypt.hash(password.parse(b.password), 12) } },
      );
      await c("sessions").deleteMany({ user, id: { $ne: req.sid } });
      io.in("user:" + user)
        .except("session:" + req.sid)
        .disconnectSockets(true);
    } else if (op === "delete") {
      check(
        !(await c("spaces").findOne({ owner: user })),
        "Delete owned workspaces first",
      );
      await c("members").deleteMany({ user });
      await c("sessions").deleteMany({ user });
      await c("users").deleteOne({ id: user });
      io.in("user:" + user).disconnectSockets(true);
    } else if (op === "create")
      return res.json({ id: await workspace(user, title.parse(b.title)) });
    else if (op === "request") {
      const w = z.string().uuid().parse(b.w);
      check(
        (await c("spaces").findOne({ id: w, deleted: null })) &&
          !(await c("members").findOne({ user, w })),
        "Workspace unavailable or already joined",
      );
      await c("requests").insertOne(
        row({ w, user, name: u.name, email: u.email }),
      );
      io.to(w).emit("refresh");
    } else if (op === "join") {
      const invite = await c("invites").findOne({
        id: z.string().parse(b.key),
        email: u.email,
        expires: { $gt: new Date() },
      });
      check(invite, "Use the invited email address and a valid link");
      check(await c("spaces").findOne({ id: invite!.w, deleted: null }));
      await c("members").insertOne(row({ user, w: invite!.w, role: "Member" }));
      await c("invites").deleteOne({ id: invite!.id });
      return res.json({ id: invite!.w });
    } else check(false);
    res.json({ ok: true });
  });
}
