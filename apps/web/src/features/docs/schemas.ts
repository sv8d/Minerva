import { z } from "zod";
import type { ProjectIdentityDto } from "./api";

export const identityColorSchema = z.object({
  name: z.string(),
  hex: z.string(),
});

export const typographySchema = z.object({
  headingFont: z.string(),
  bodyFont: z.string(),
  personality: z.string(),
  usage: z.string(),
  rationale: z.string(),
});

export const identitySchema = z.object({
  name: z.string().min(1),
  tagline: z.string(),
  description: z.string().nullable(),
  personality: z.string(),
  palette: z.array(identityColorSchema),
  typography: typographySchema,
  logoRefs: z.array(z.string()),
  visualDirection: z.string(),
  updatedAt: z.number().optional(),
});

export const docSectionSchema = z.object({
  content: z.string().min(1),
});

export function parseIdentity(value: unknown): ProjectIdentityDto {
  return identitySchema.parse(value) as ProjectIdentityDto;
}

export function parseDocSection(text: string): { content: string } {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  }
  return docSectionSchema.parse(JSON.parse(cleaned));
}
