import { z } from "zod";

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(1).max(80).optional(),
  timezone: z
    .string()
    .trim()
    .refine(isValidTimeZone, { message: "Invalid IANA timezone" })
    .default("Asia/Kolkata"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required").max(255),
  password: z.string().min(1, "Password is required").max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
