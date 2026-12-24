import { test, expect, request } from "@playwright/test";
test("workspace isolation, invitations, RBAC, stale writes and session revocation", async ({
  baseURL,
}) => {
  const a = await request.newContext({ baseURL }),
    b = await request.newContext({ baseURL });
  expect((await a.post("/api/auth/demo", { data: {} })).ok()).toBeTruthy();
  const email = "tester" + Date.now() + "@example.org",
    password = "Test-password-1";
  expect(
    (
      await b.post("/api/auth/signup", {
        data: { name: "Test member", email, password },
      })
    ).ok(),
  ).toBeTruthy();
  const w = (await (await a.get("/api/me")).json()).spaces[0].id,
    path = "/api/w/" + w;
  expect((await b.get(path)).status()).toBe(403);
  const data = await (await a.get(path)).json(),
    t = data.tasks[0];
  expect((await b.post(path + "/task", { data: t })).status()).toBe(403);
  const invite = await (
    await a.post(path + "/invite", { data: { email } })
  ).json();
  expect(
    (
      await b.post("/api/account/join", {
        data: { key: new URL(invite.link).searchParams.get("invite") },
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (
      await b.post(path + "/role", {
        data: { id: data.people[0].id, role: "Owner" },
      })
    ).status(),
  ).toBe(403);
  const changes = await Promise.all(
    [a, b].map((agent) =>
      agent.post(path + "/task", { data: { ...t, title: "Updated" } }),
    ),
  );
  expect(changes.map((r) => r.status()).sort()).toEqual([200, 409]);
  const secret = await a.post(path + "/project", {
    data: {
      title: "Private",
      private: true,
      members: [],
      description: "",
      due: "",
      status: "Active",
    },
  });
  const id = (await secret.json()).id;
  expect(id).toBeTruthy();
  expect(
    (await (await b.get(path)).json()).projects.some((p) => p.id === id),
  ).toBeFalsy();
  expect(
    (
      await b.post(path + "/task", { data: { ...t, p: id, id: undefined } })
    ).status(),
  ).toBe(403);
  const up = await a.post(path + "/upload", {
    multipart: {
      p: t.p,
      task: t.id,
      file: {
        name: "test.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("ok"),
      },
    },
  });
  const file = (await up.json()).id;
  expect(await (await b.get(path + "/file/" + file)).text()).toBe("ok");
  const member = await (await b.get("/api/me")).json();
  await a.post(path + "/kick", { data: { id: member.me.id } });
  expect((await b.get(path + "/file/" + file)).status()).toBe(403);
  await b.post("/api/account/revoke", { data: { id: member.sid } });
  expect((await b.get("/api/me")).status()).toBe(401);
  await a.post(path + "/removeSpace", { data: {} });
  await a.post(path + "/purge", { data: {} });
  await a.dispose();
  await b.dispose();
});
test("demo, task creation, drag, live updates, search, comments and mobile", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByText("Explore demo workspace").click();
  await expect(page.locator(".card")).toHaveCount(14);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator(".card")).toHaveCount(14);
  await page.getByText("New task", { exact: true }).click();
  await page.getByLabel("Task title").fill("Test release");
  await page.getByText("Create task", { exact: true }).click();
  await expect(other.locator(".card")).toHaveCount(15);
  const source = page.locator(".card").first(),
    dest = page.locator(".column").nth(2).locator(".card").first();
  const a = (await source.boundingBox())!,
    b = (await dest.boundingBox())!;
  await page.mouse.move(a.x + 35, a.y + 35);
  await page.mouse.down();
  await page.mouse.move(a.x + 62, a.y + 38, { steps: 6 });
  await page.mouse.move(b.x + 40, b.y + 40, { steps: 16 });
  await page.mouse.up();
  await expect(other.locator(".column").nth(2)).toContainText(
    "Explore offline",
  );
  await page.keyboard.press("Control+k");
  await page
    .getByPlaceholder("Projects, tasks, documents, comments…")
    .fill("Test release");
  await page.locator(".result").first().click();
  await page
    .getByPlaceholder("Write a comment", { exact: false })
    .fill("Looks good");
  await page.getByText("Send", { exact: true }).click();
  await expect(page.locator(".comment")).toContainText("Looks good");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText("New task", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test("two editors synchronize, persist and restore snapshots", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByText("Explore demo workspace").click();
  await expect(page.locator(".card")).toHaveCount(14);
  const other = await context.newPage();
  async function open(p) {
    await p.goto("/");
    await p.locator(".nav").getByText("Documents").click();
    await p.getByText("Launch brief").click();
    await expect(p.locator(".tiptap")).toBeVisible();
  }
  await open(page);
  await page.locator(".tiptap").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" First version");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await open(other);
  await expect(other.locator(".tiptap")).toContainText("First version");
  await other.locator(".tiptap").click();
  await other.keyboard.press("End");
  await other.keyboard.type(" Live edit");
  await expect(page.locator(".tiptap")).toContainText("Live edit");
  await page.getByText("History", { exact: true }).click();
  await expect(page.locator(".versions .line")).toHaveCount(2);
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByText("Restore", { exact: true }).last().click();
  await expect(other.locator(".tiptap")).not.toContainText("Live edit");
  await expect(other.locator(".tiptap")).toContainText("First version");
});
