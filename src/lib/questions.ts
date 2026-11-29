import { z } from "zod";

// Dependency-free (no Supabase client import) so server functions can use it.

export const customQuestionSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(200),
  type: z.enum(["text", "textarea", "select"]),
  required: z.boolean(),
  options: z.array(z.string().max(200)).max(20).optional(),
});
export type CustomQuestion = z.infer<typeof customQuestionSchema>;

export function parseCustomQuestions(value: unknown): CustomQuestion[] {
  const parsed = z.array(customQuestionSchema).safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.filter((q) => q.label.trim());
}

export function newQuestionId(): string {
  return `q_${Math.random().toString(36).slice(2, 10)}`;
}
