import { io } from "socket.io-client";
import assert from "node:assert/strict";
// Local smoke test only. All clients use one isolated demo account.
const url = "http://127.0.0.1:4173";
const demo = await fetch(url + "/api/auth/demo", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: "{}",
});
assert.ok(demo.ok);
const headers = { Cookie: demo.headers.get("set-cookie").split(";")[0] };
const get = async (path) => {
  const response = await fetch(url + "/api/" + path, { headers });
  assert.equal(response.status, 200);
  return response.json();
};
const w = (await get("me")).spaces[0].id;
const clients = Array.from({ length: 50 }, () =>
  io(url, {
    auth: { w },
    extraHeaders: headers,
    transports: ["websocket"],
    forceNew: true,
    autoConnect: false,
    reconnection: false,
  }),
);
try {
  await Promise.all(
    clients.map(
      (s) =>
        new Promise((ok, fail) => {
          const timer = setTimeout(
            () => fail(new Error("Presence timed out")),
            15000,
          );
          s.once("online", () => {
            clearTimeout(timer);
            ok();
          });
          s.once("connect_error", fail);
          s.connect();
        }),
    ),
  );
  assert.equal(clients.filter((c) => c.connected).length, 50);
  const times = await Promise.all(
    Array.from({ length: 100 }, async () => {
      const start = performance.now();
      const result = await get("w/" + w);
      assert.equal(result.tasks.length, 16);
      return performance.now() - start;
    }),
  );
  times.sort((a, b) => a - b);
  console.log(
    "50 sockets and 100 parallel workspace reads passed. p95 " +
      Math.round(times[94]) +
      " ms",
  );
} finally {
  for (const s of clients) s.disconnect();
  for (const op of ["removeSpace", "purge"])
    await fetch(url + "/api/w/" + w + "/" + op, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: "{}",
    });
  await fetch(url + "/api/account/delete", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: "{}",
  });
}
