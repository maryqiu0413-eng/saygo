import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createApp } from "./app";

test("family access, single-use links and voice consent against PostgreSQL", async () => {
  const origin = "http://localhost:3000";
  const db = new PrismaClient();
  const mail = new Map<string, string>();
  const emails = [`parent-${randomUUID()}@example.test`, `other-${randomUUID()}@example.test`];
  const app = await createApp({
    db, origin,
    async sendParentLink(email, link) { mail.set(email, link); },
  });
  const post = (url: string, payload: object, cookie = "") =>
    app.inject({ url, method: "POST", payload, headers: { origin, cookie } });
  const get = (url: string, cookie: string) =>
    app.inject({ url, headers: { cookie } });

  async function signIn(email: string) {
    assert.equal((await post("/api/parent/link", { email })).statusCode, 202);
    const link = mail.get(email);
    assert.ok(link);
    const token = new URL(link).hash.slice(1);
    const result = await post("/api/enter/parent", { token });
    assert.equal(result.statusCode, 200, result.body);
    assert.equal((await post("/api/enter/parent", { token })).statusCode, 410);
    return `saygo_parent=${result.cookies[0].value}`;
  }

  try {
    const parent = await signIn(emails[0]);
    const other = await signIn(emails[1]);
    const response = await post("/api/parent/children", { displayName: "Kai" }, parent);
    assert.equal(response.statusCode, 201);
    const { id } = response.json();
    const childIds = (await get("/api/parent/children", parent)).json().map(({ id }: { id: string }) => id);
    assert.deepEqual(childIds, [id]);
    assert.deepEqual((await get("/api/parent/children", other)).json(), []);

    const path = `/api/parent/children/${id}`;
    assert.equal((await post(`${path}/consent`, { granted: true }, other)).statusCode, 404);
    assert.equal((await post(`${path}/link`, {}, other)).statusCode, 404);
    const invite = await post(`${path}/link`, {}, parent);
    assert.equal(invite.statusCode, 200);
    const token = new URL(invite.json().link).hash.slice(1);
    const exchanges = await Promise.all([
      post("/api/enter/child", { token }),
      post("/api/enter/child", { token }),
    ]);
    assert.deepEqual(exchanges.map(result => result.statusCode).sort(), [200, 410]);
    const signedIn = exchanges.find(result => result.statusCode === 200)!;
    assert.equal(signedIn.cookies[0].httpOnly, true);
    const child = `saygo_child=${signedIn.cookies[0].value}`;
    assert.equal((await get("/api/parent/children", child)).statusCode, 401);
    assert.equal((await get("/api/child/profile", parent)).statusCode, 401);
    assert.deepEqual((await get("/api/child/profile", child)).json(), { displayName: "Kai", voiceAllowed: false });
    assert.equal((await post("/api/child/voice/check", {}, child)).statusCode, 403);
    assert.equal((await post(`${path}/consent`, { granted: true }, parent)).statusCode, 200);
    assert.equal((await post("/api/child/voice/check", {}, child)).statusCode, 200);
    const crossOrigin = await app.inject({
      url: `${path}/consent`, method: "POST", payload: { granted: false },
      headers: { origin: "https://example.test", cookie: parent },
    });
    assert.equal(crossOrigin.statusCode, 403);
    assert.equal((await post(`${path}/consent`, { granted: false }, parent)).statusCode, 200);
    assert.equal((await post("/api/child/voice/check", {}, child)).statusCode, 403);
    assert.equal((await post("/api/child/sign-out", {}, child)).statusCode, 200);
    assert.equal((await get("/api/child/profile", child)).statusCode, 401);
  } finally {
    const links = await db.guardianLink.findMany({ where: { parent: { email: { in: emails } } } });
    await db.childProfile.deleteMany({ where: { id: { in: links.map(link => link.childId) } } });
    await db.accessToken.deleteMany({ where: { email: { in: emails } } });
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    await db.$disconnect();
  }
});
