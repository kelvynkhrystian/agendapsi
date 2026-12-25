import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const publicFormTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const publicFormValidityMs = 7 * 24 * 60 * 60 * 1000;
export const pendingPublicFormStatuses = ["PENDING", "IN_PROGRESS"] as const;

export function createPublicFormToken() {
  return randomBytes(32).toString("hex");
}

export function hashPublicFormToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function findPublicForm(token: string) {
  if (!publicFormTokenSchema.safeParse(token).success) return null;
  const assignment = await prisma.patientFormAssignment.findUnique({
    where: { publicTokenHash: hashPublicFormToken(token) },
    select: { id: true, status: true, expiresAt: true, snapshot: true },
  });
  if (!assignment?.expiresAt || assignment.expiresAt <= new Date()) return null;
  if (assignment.status !== "COMPLETED" && assignment.status !== "PENDING" && assignment.status !== "IN_PROGRESS") return null;
  return assignment;
}

const publicQuestionSchema = z.object({
  id: z.string(),
  type: z.enum(["SHORT_TEXT", "LONG_TEXT", "NUMBER", "DATE", "YES_NO", "SINGLE_CHOICE", "MULTIPLE_CHOICE", "DROPDOWN", "INFO_SECTION"]),
  label: z.string(),
  description: z.string().nullish(),
  placeholder: z.string().nullish(),
  options: z.array(z.string()).nullish(),
  isRequired: z.boolean(),
});

export const publicFormSnapshotSchema = z.object({
  templateId: z.string().optional(),
  title: z.string(),
  description: z.string().nullish(),
  instructions: z.string().nullish(),
  questions: z.array(publicQuestionSchema),
});

export type PublicFormSnapshot = z.infer<typeof publicFormSnapshotSchema>;
export const publicFormAnswersSchema = z.record(z.string(), z.union([
  z.string().max(10000), z.number().finite(), z.boolean(), z.array(z.string().max(1000)).max(100),
]));

export function validatePublicFormAnswers(form: PublicFormSnapshot, received: z.infer<typeof publicFormAnswersSchema>) {
  const answers: typeof received = {};
  for (const question of form.questions) {
    if (question.type === "INFO_SECTION") continue;
    const value = Object.hasOwn(received, question.id) ? received[question.id] : undefined;
    if (value === undefined || value === "" || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length)) {
      if (question.isRequired) return { error: `Responda à pergunta “${question.label}”.` };
      continue;
    }
    const options = question.options ?? [];
    const isValid = (() => {
      switch (question.type) {
        case "MULTIPLE_CHOICE": return Array.isArray(value) && new Set(value).size === value.length && value.every((option) => options.includes(option));
        case "SINGLE_CHOICE":
        case "DROPDOWN": return typeof value === "string" && options.includes(value);
        case "YES_NO": return typeof value === "boolean";
        case "NUMBER": return typeof value === "number";
        case "DATE": return typeof value === "string" && z.string().date().safeParse(value).success;
        default: return typeof value === "string";
      }
    })();
    if (!isValid) return { error: `Verifique a resposta de “${question.label}”.` };
    Object.defineProperty(answers, question.id, { enumerable: true, value });
  }
  return { answers };
}
