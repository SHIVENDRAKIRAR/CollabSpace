import mongoose from "mongoose";
import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs";
import { day, stages, priorities } from "./shared.ts";
export const uid = () => randomUUID() as string;
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const row = (o: any) => ({ id: uid(), created: new Date(), ...o });
export const c = (name: string) =>
  mongoose.connection.db!.collection<any>(name);
export async function connect() {
  let uri = process.env.MONGO_URI;
  if (!uri) {
    const { MongoMemoryReplSet } = await import("mongodb-memory-server");
    const dbPath = process.cwd() + "/.data/db";
    fs.mkdirSync(dbPath, { recursive: true });
    const rs = await MongoMemoryReplSet.create({
      binary: {
        version: "7.0.24",
        systemBinary: fs.existsSync(".data/mongod.exe")
          ? process.cwd() + "/.data/mongod.exe"
          : undefined,
      },
      instanceOpts: [{ dbPath, port: Number(process.env.LOCAL_MONGO_PORT || 62430) }],
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    uri = rs.getUri();
  }
  await mongoose.connect(uri, { dbName: process.env.DB_NAME || "collabspace" });
  for (const n of [
    "users",
    "sessions",
    "tokens",
    "spaces",
    "members",
    "invites",
    "projects",
    "tasks",
    "comments",
    "docs",
    "versions",
    "events",
    "audit",
    "notes",
    "files",
    "prefs",
    "requests",
  ]) {
    const col = c(n);
    await col.createIndex({ id: 1 }, { unique: true });
    if (["sessions", "tokens", "invites"].includes(n))
      await col.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
    else await col.createIndex({ w: 1, created: -1 });
    if (["projects", "tasks", "comments", "docs"].includes(n))
      await col.createIndex(
        { title: "text", body: "text" },
        { weights: { title: 5, body: 1 } },
      );
  }
  await c("requests").createIndex({ w: 1, user: 1 }, { unique: true });
  await c("notes").createIndex(
    { uniqueKey: 1 },
    { unique: true, sparse: true },
  );
  await c("users").createIndex({ email: 1 }, { unique: true });
  await c("members").createIndex({ w: 1, user: 1 }, { unique: true });
  await c("tasks").createIndex({ w: 1, p: 1, status: 1, pos: 1 });
}
export async function workspace(user: string, title: string, demo = false) {
  const w = uid(),
    people = [user];
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      people.splice(1);
      await c("spaces").insertOne(
        row({ id: w, title, description: "", owner: user }),
        { session },
      );
      if (demo)
        for (const name of [
          "Aria Patel",
          "Theo Park",
          "Nina Wells",
          "Leo Costa",
        ]) {
          const id = uid();
          people.push(id);
          await c("users").insertOne(
            row({ id, name, email: id + "@demo.invalid", dummy: true }),
            { session },
          );
        }
      await c("members").insertMany(
        people.map((user, i) =>
          row({ w, user, role: ["Owner", "Admin", "Manager"][i] || "Member" }),
        ),
        { session },
      );
      if (!demo) return;
      const projects = ["Orbit Mobile", "Brand Studio", "Growth Lab"].map(
        (title, i) =>
          row({
            w,
            title,
            created: new Date(Date.now() + i),
            description: [
              "A faster, friendlier mobile experience.",
              "Visual identity and design system",
              "Community and acquisition",
            ][i],
            members: people,
            status: "Active",
            due: day(24),
            private: false,
          }),
      );
      await c("projects").insertMany(projects, { session });
      const p = projects[0].id;
      const tasks = [
        "Explore offline reading mode",
        "Map account recovery flow",
        "Research home screen widgets",
        "Design onboarding screens",
        "Write launch announcement",
        "Audit color contrast",
        "Build notification center",
        "Connect profile API",
        "Polish empty states",
        "Test checkout on Android",
        "Review landing page copy",
        "Create app icon set",
        "Set up staging environment",
        "Finalize launch brief",
        "Design token library",
        "Partner outreach",
      ].map((title, i) =>
        row({
          w,
          p: projects[i < 14 ? 0 : i - 13].id,
          title,
          body: "",
          num: i + 1,
          status: stages[Math.floor(i / 3) % 5],
          pos: i * 1024,
          priority:
            priorities[[1, 0, 2, 2, 1, 0, 3, 2, 1, 2, 0, 1, 1, 2, 0, 1][i]],
          labels: [
            [
              "Product",
              "Research",
              "Product",
              "Design",
              "Marketing",
              "Design",
              "Engineering",
              "Engineering",
              "Design",
              "Testing",
              "Marketing",
              "Design",
              "Engineering",
              "Product",
              "Design",
              "Marketing",
            ][i],
          ],
          due: day((i % 7) - 1),
          assignee: people[(i + 1) % 5],
          v: 0,
          deps: [],
          sub: [],
          watch: [],
          updated: new Date(),
        }),
      );
      await c("tasks").insertMany(tasks, { session });
      await c("spaces").updateOne(
        { id: w },
        { $set: { counter: tasks.length } },
        { session },
      );
      await c("comments").insertMany(
        [0, 3, 6, 6, 9].map((i, j) =>
          row({
            w,
            p,
            task: tasks[i].id,
            user: people[j],
            body: [
              "Can we cache the most recent five articles?",
              "Let’s include a skip option.",
              "The API is ready for integration.",
              "I’ll check the unread badge.",
              "Please include small screens.",
            ][j],
            reactions: [],
          }),
        ),
        { session },
      );
      await c("docs").insertOne(
        row({
          w,
          p,
          title: "Launch brief",
          body: "Align design, engineering and marketing on the first public Orbit release.",
          folder: "Product",
          user,
          editors: [],
        }),
        { session },
      );
      await c("events").insertOne(
        row({ w, p, user, body: "created Orbit Mobile" }),
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  return w;
}
