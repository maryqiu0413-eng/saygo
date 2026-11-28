import { z } from "zod";

export const emailInput = z.object({
  email: z.string().trim().max(254).email().transform(value => value.toLowerCase()),
});

export const childInput = z.object({
  displayName: z.string().trim().min(1).max(32),
});

export const linkInput = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export const consentInput = z.object({ granted: z.boolean() });

export const voiceConsent = {
  version: "1",
  description: "I allow SayGo! to record and process my child's voice for English oral practice. Voice recordings are deleted after scoring. Redacted transcripts and feedback are saved.",
};
