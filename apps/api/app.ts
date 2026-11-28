import cookie from "@fastify/cookie";
import { PrismaClient, type AccessKind, type Prisma } from "@prisma/client";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import { childInput, consentInput, emailInput, linkInput, voiceConsent } from "../../packages/contracts/foundation";

const minutes = 60_000;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

type Options = {
  db: PrismaClient;
  origin: string;
  sendParentLink: (email: string, link: string) => Promise<void>;
};

async function issue(
  db: Prisma.TransactionClient,
  data: Omit<Prisma.AccessTokenUncheckedCreateInput, "digest" | "expiresAt">,
  lifetime: number,
) {
  const token = randomBytes(32).toString("base64url");
  await db.accessToken.create({
    data: { ...data, digest: digest(token), expiresAt: new Date(Date.now() + lifetime) },
  });
  return token;
}

export async function createApp({ db, origin, sendParentLink }: Options) {
  const app = Fastify({ bodyLimit: 8192 });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof Error && "statusCode" in error &&
        typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: "Invalid request" });
    }
    request.log.error({ err: error }, "Request failed");
    return reply.code(500).send({ error: "Something went wrong. Try again." });
  });
  await app.register(cookie);
  const secure = new URL(origin).protocol === "https:";
  const cookieOptions = { httpOnly: true, secure, sameSite: "strict" as const, path: "/" };

  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    if (request.method === "POST" && request.headers.origin !== origin) {
      return reply.code(403).send({ error: "Request origin rejected" });
    }
  });

  const cookieName = (kind: "PARENT_SESSION" | "CHILD_SESSION") =>
    kind === "PARENT_SESSION" ? "saygo_parent" : "saygo_child";

  async function session(request: FastifyRequest, kind: "PARENT_SESSION" | "CHILD_SESSION") {
    const token = request.cookies[cookieName(kind)];
    if (!token) return null;
    return db.accessToken.findFirst({
      where: { digest: digest(token), kind, expiresAt: { gt: new Date() } },
    });
  }

  async function owns(parentId: string, childId: string) {
    return db.guardianLink.findUnique({ where: { parentId_childId: { parentId, childId } } });
  }

  async function voiceAllowed(childId: string) {
    const latest = await db.consentEvent.findFirst({
      where: { childId, kind: "VOICE_PROCESSING" },
      orderBy: { id: "desc" },
    });
    return latest?.version === voiceConsent.version && latest.granted;
  }

  app.post("/api/parent/link", async (request, reply) => {
    const input = emailInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Enter a valid email address" });
    const { email } = input.data;
    const token = await db.$transaction(async tx => {
      // Serialize requests per address so simultaneous submissions share the cooldown.
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${email}))) AS locked`;
      const recent = await tx.accessToken.findFirst({
        where: { kind: "PARENT_LINK", email, expiresAt: { gt: new Date(Date.now() + 14 * minutes) } },
      });
      if (recent) return null;
      return issue(tx, { kind: "PARENT_LINK", email }, 15 * minutes);
    });
    if (token) {
      try {
        await sendParentLink(email, `${origin}/enter/parent#${token}`);
      } catch {
        await db.accessToken.deleteMany({ where: { digest: digest(token), usedAt: null } });
        return reply.code(503).send({ error: "Sign-in email could not be sent. Try again." });
      }
    }
    return reply.code(202).send({ ok: true });
  });

  async function exchange(request: FastifyRequest, reply: FastifyReply, kind: "PARENT_LINK" | "CHILD_LINK") {
    const input = linkInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid link" });
    const hash = digest(input.data.token);
    const sessionKind: AccessKind = kind === "PARENT_LINK" ? "PARENT_SESSION" : "CHILD_SESSION";
    const lifetime = (kind === "PARENT_LINK" ? 12 * 60 : 7 * 24 * 60) * minutes;
    const newToken = await db.$transaction(async tx => {
      const link = await tx.accessToken.findUnique({ where: { digest: hash } });
      if (!link || link.kind !== kind) return null;
      const now = new Date();
      const claimed = await tx.accessToken.updateMany({
        where: { digest: hash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return null;
      if (kind === "PARENT_LINK" && link.email) {
        const user = await tx.user.upsert({ where: { email: link.email }, update: {}, create: { email: link.email } });
        return issue(tx, { kind: sessionKind, parentId: user.id }, lifetime);
      }
      if (kind === "CHILD_LINK" && link.childId && link.parentId) {
        const guardian = await tx.guardianLink.findUnique({
          where: { parentId_childId: { parentId: link.parentId, childId: link.childId } },
        });
        if (guardian) return issue(tx, { kind: sessionKind, childId: link.childId }, lifetime);
      }
      return null;
    });
    if (!newToken) return reply.code(410).send({ error: "This link has expired or was already used." });
    return reply.setCookie(cookieName(sessionKind), newToken, {
      ...cookieOptions, maxAge: lifetime / 1000,
    }).send({ ok: true });
  }

  app.post("/api/enter/parent", (request, reply) => exchange(request, reply, "PARENT_LINK"));
  app.post("/api/enter/child", (request, reply) => exchange(request, reply, "CHILD_LINK"));

  app.get("/api/parent/children", async (request, reply) => {
    const parentId = (await session(request, "PARENT_SESSION"))?.parentId;
    if (!parentId) return reply.code(401).send({ error: "Sign in as a parent" });
    const links = await db.guardianLink.findMany({
      where: { parentId }, include: { child: true }, orderBy: { child: { displayName: "asc" } },
    });
    return Promise.all(links.map(async ({ child }) => ({
      ...child, voiceAllowed: await voiceAllowed(child.id),
    })));
  });

  app.post("/api/parent/children", async (request, reply) => {
    const parentId = (await session(request, "PARENT_SESSION"))?.parentId;
    if (!parentId) return reply.code(401).send({ error: "Sign in as a parent" });
    const input = childInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Enter a nickname of 1 to 32 characters" });
    const child = await db.childProfile.create({
      data: { ...input.data, guardians: { create: { parentId } } },
    });
    return reply.code(201).send(child);
  });

  app.post<{ Params: { id: string } }>("/api/parent/children/:id/consent", async (request, reply) => {
    const parentId = (await session(request, "PARENT_SESSION"))?.parentId;
    if (!parentId) return reply.code(401).send({ error: "Sign in as a parent" });
    const childId = request.params.id;
    if (!await owns(parentId, childId)) return reply.code(404).send({ error: "Child profile not found" });
    const input = consentInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Choose whether to allow voice practice" });
    await db.consentEvent.create({
      data: { childId, parentId, kind: "VOICE_PROCESSING", granted: input.data.granted, version: voiceConsent.version },
    });
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/parent/children/:id/link", async (request, reply) => {
    const parentId = (await session(request, "PARENT_SESSION"))?.parentId;
    if (!parentId) return reply.code(401).send({ error: "Sign in as a parent" });
    const childId = request.params.id;
    if (!await owns(parentId, childId)) return reply.code(404).send({ error: "Child profile not found" });
    const token = await issue(db, { kind: "CHILD_LINK", parentId, childId }, 10 * minutes);
    return { link: `${origin}/enter/child#${token}` };
  });

  app.get("/api/child/profile", async (request, reply) => {
    const childId = (await session(request, "CHILD_SESSION"))?.childId;
    if (!childId) return reply.code(401).send({ error: "Open a practice link from your parent" });
    const child = await db.childProfile.findUniqueOrThrow({ where: { id: childId } });
    return { displayName: child.displayName, voiceAllowed: await voiceAllowed(childId) };
  });

  app.post("/api/child/voice/check", async (request, reply) => {
    const childId = (await session(request, "CHILD_SESSION"))?.childId;
    if (!childId) return reply.code(401).send({ error: "Open a practice link from your parent" });
    if (!await voiceAllowed(childId)) return reply.code(403).send({ error: "A parent needs to allow voice practice" });
    return { permitted: true };
  });

  for (const role of ["parent", "child"] as const) {
    const kind = role === "parent" ? "PARENT_SESSION" : "CHILD_SESSION";
    app.post(`/api/${role}/sign-out`, async (request, reply) => {
      const current = await session(request, kind);
      if (current) await db.accessToken.deleteMany({ where: { digest: current.digest } });
      return reply.clearCookie(cookieName(kind), cookieOptions).send({ ok: true });
    });
  }
  return app;
}
