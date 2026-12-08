import { z } from "zod";

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
] as const;

/** Accepts "98765 43210", "+91-98765-43210", "098765 43210"; returns the 10 digits or null. */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "");
  const m = digits.match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  return m ? m[1] : null;
}

const text = (label: string, min: number, max: number) =>
  z.string().trim().min(min, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);

const noControl = (s: string) => !/[\u0000-\u001f\u007f<>]/.test(s);

export const addressSchema = z.object({
  label: z.string().trim().max(30, "Label must be at most 30 characters.").optional().transform((v) => v || null),
  fullName: text("Full name", 2, 80),
  phone: z.string().trim().transform((v, ctx) => {
    const p = normalizeIndianPhone(v);
    if (!p) { ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9." }); return z.NEVER; }
    return p;
  }),
  line1: text("Address line 1", 5, 120),
  line2: z.string().trim().max(120, "Address line 2 must be at most 120 characters.").optional().transform((v) => v || null),
  landmark: z.string().trim().max(80, "Landmark must be at most 80 characters.").optional().transform((v) => v || null),
  city: text("City", 2, 60),
  state: z.enum(INDIAN_STATES, { error: "Choose a state or union territory." }),
  pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code (it cannot start with 0)."),
  isDefault: z.boolean(),
}).superRefine((v, ctx) => {
  for (const k of ["label", "fullName", "line1", "line2", "landmark", "city"] as const) {
    const val = v[k];
    if (typeof val === "string" && !noControl(val)) ctx.addIssue({ code: "custom", path: [k], message: "Remove special characters such as < or >." });
  }
});

export const profileSchema = z.object({
  name: text("Name", 2, 80).refine(noControl, "Remove special characters such as < or >."),
  phone: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const p = normalizeIndianPhone(v);
    if (!p) { ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9, or leave blank." }); return z.NEVER; }
    return p;
  }),
  marketingConsent: z.boolean(),
});

export const MAX_ADDRESSES = 10;
