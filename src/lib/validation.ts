import { z } from "zod";
import { MAX_GIFT_KOBO, MIN_GIFT_KOBO, nairaToKobo } from "@/lib/money";

export const RESERVED_USERNAMES = new Set([
  "admin", "api", "auth", "dashboard", "u", "terms", "privacy", "pay", "login", "signup",
  "settings", "support", "help", "littlesomething", "about",
]);

export const CELEBRATION_TYPES = [
  "birthday", "graduation", "convocation", "wedding", "baby_shower", "new_job", "business_launch", "other",
] as const;
export const CELEBRATION_LABELS: Record<(typeof CELEBRATION_TYPES)[number], string> = {
  birthday: "Birthday",
  graduation: "Graduation",
  convocation: "Convocation",
  wedding: "Wedding",
  baby_shower: "Baby shower",
  new_job: "New job",
  business_launch: "Business launch",
  other: "Something else",
};
export const THEMES = ["sunrise", "plum", "garden", "confetti"] as const;

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), trimmed(max).optional());

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url("Enter a full link starting with https://")
  .refine((u) => u.startsWith("https://"), "Links must start with https://");
const optionalHttpsUrl = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), httpsUrl.optional());

/** Accepts naira as a string or number and converts to integer kobo. */
export const nairaAmount = (min = MIN_GIFT_KOBO, max = MAX_GIFT_KOBO) =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const kobo = nairaToKobo(v);
    if (kobo === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid amount in naira" });
      return z.NEVER;
    }
    if (kobo < min) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Minimum is ₦${(min / 100).toLocaleString("en-NG")}` });
      return z.NEVER;
    }
    if (kobo > max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Maximum is ₦${(max / 100).toLocaleString("en-NG")}` });
      return z.NEVER;
    }
    return kobo;
  });

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Use 3–30 lowercase letters, numbers or underscores")
  .refine((u) => !RESERVED_USERNAMES.has(u), "That username is reserved");

export const profileSchema = z.object({
  username: usernameSchema,
  display_name: trimmed(60).min(1, "Add your name"),
  bio: optionalText(280),
  avatar_url: optionalHttpsUrl,
  instagram: optionalText(40),
  x: optionalText(40),
  tiktok: optionalText(40),
  linkedin: optionalHttpsUrl,
});

export const celebrationSchema = z.object({
  type: z.enum(CELEBRATION_TYPES),
  title: trimmed(100).min(3, "Give your celebration a title (at least 3 characters)"),
  description: optionalText(1000),
  celebration_date: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").optional(),
  ),
  theme: z.enum(THEMES),
});

export const wishlistItemSchema = z.object({
  name: trimmed(100).min(1, "Name the item"),
  description: optionalText(500),
  image_url: optionalHttpsUrl,
  target_amount: nairaAmount(),
  external_url: optionalHttpsUrl,
  priority: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().int().min(1).max(3).optional()),
});

export const goalSchema = z.object({
  title: trimmed(100).min(3, "Give the goal a title"),
  description: optionalText(500),
  target_amount: nairaAmount(),
  deadline: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ),
});

/** Paystack-hosted payment pages only: paystack.com/pay/... or paystack.shop/... */
export const paystackLinkSchema = z
  .string()
  .trim()
  .max(300)
  .refine((v) => /^https:\/\/(paystack\.com\/pay\/|paystack\.shop\/)[A-Za-z0-9._~/-]+$/.test(v), {
    message: "Use a Paystack payment link such as https://paystack.com/pay/your-page",
  });

const MAX_LINKS_IN_NOTE = 1;
const noteBody = trimmed(500)
  .min(1, "Write a short note")
  .refine((v) => (v.match(/https?:\/\/|www\./gi) ?? []).length <= MAX_LINKS_IN_NOTE, "Too many links in your note");

/** Shared anti-spam fields on public forms. */
const antiSpam = {
  website: z.string().max(0, "Spam detected").optional().default(""), // honeypot: must be empty
  started_at: z.number().int().positive(), // ms timestamp when the form was rendered
};

export const giftRequestSchema = z
  .object({
    username: usernameSchema,
    kind: z.enum(["gift", "wishlist", "goal", "surprise"]),
    target_id: z.string().uuid().optional(),
    amount: nairaAmount(),
    supporter_name: optionalText(60),
    supporter_email: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().trim().toLowerCase().email("Enter a valid email").max(254).optional(),
    ),
    is_anonymous: z.boolean().default(false),
    message: z.preprocess((v) => (v === "" ? undefined : v), noteBody.optional()),
    message_public: z.boolean().default(true),
    ...antiSpam,
  })
  .refine((g) => (g.kind === "wishlist" || g.kind === "goal" ? !!g.target_id : !g.target_id), {
    message: "Choose what you are contributing to",
    path: ["target_id"],
  });
export type GiftRequest = z.infer<typeof giftRequestSchema>;

export const noteRequestSchema = z.object({
  username: usernameSchema,
  author_name: optionalText(60),
  is_anonymous: z.boolean().default(false),
  body: noteBody,
  visibility: z.enum(["public", "private"]),
  ...antiSpam,
});

export const reportRequestSchema = z.object({
  username: usernameSchema,
  message_id: z.string().uuid().optional(),
  reason: z.enum(["spam", "abuse", "fraud", "impersonation", "inappropriate", "other"]),
  details: optionalText(1000),
  ...antiSpam,
});

export const externalReportSchema = z.object({
  reference: z.string().regex(/^LS_[A-Za-z0-9]{16,40}$/),
  claim_token: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/),
});

/** Minimum time a human takes to fill a public form. */
export const MIN_FORM_FILL_MS = 2_000;
export function looksAutomated(startedAt: number, now = Date.now()): boolean {
  return now - startedAt < MIN_FORM_FILL_MS || now - startedAt > 1000 * 60 * 60 * 6;
}

export function firstError(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Please check your details";
}

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Upload limits mirrored in the storage bucket configuration. */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export function validateUpload(file: { type: string; size: number }): string | null {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return "Use a JPG, PNG or WebP image";
  if (file.size > UPLOAD_MAX_BYTES) return "Images must be 2 MB or smaller";
  return null;
}
