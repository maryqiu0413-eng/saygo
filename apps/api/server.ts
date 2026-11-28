import { PrismaClient } from "@prisma/client";
import nodemailer from "nodemailer";
import { createApp } from "./app";

const origin = new URL(process.env.APP_ORIGIN ?? "http://localhost:3000").origin;
const localDev = process.env.AUTH_LOG_LINKS === "1" && origin === "http://localhost:3000";
const { SMTP_URL, MAIL_FROM } = process.env;
if (!localDev && (!SMTP_URL || !MAIL_FROM || !origin.startsWith("https://"))) {
  throw new Error("Configure HTTPS, SMTP_URL and MAIL_FROM, or use localhost development mode");
}
const mailer = SMTP_URL ? nodemailer.createTransport(SMTP_URL) : undefined;
const db = new PrismaClient();
const app = await createApp({
  db, origin,
  async sendParentLink(email, link) {
    if (localDev) {
      console.info(`Local sign-in link for ${email}: ${link}`);
      return;
    }
    await mailer!.sendMail({
      from: MAIL_FROM, to: email, subject: "Sign in to SayGo!",
      text: `Open this link within 15 minutes to sign in to SayGo!\n\n${link}`,
    });
  },
});
app.addHook("onClose", async () => db.$disconnect());
await app.listen({ port: Number(process.env.API_PORT ?? 3001), host: "127.0.0.1" });
