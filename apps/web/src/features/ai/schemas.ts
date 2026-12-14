import { z } from "zod";

const colorSchema = z.object({
  name: z.string(),
  hex: z.string(),
  role: z.string().optional(),
  rationale: z.string().optional(),
});

export const paletteSchema = z.object({
  colors: z.array(colorSchema).min(3),
  contrastNotes: z.string().optional(),
  rationale: z.string(),
});

export const namesSchema = z.object({
  names: z.array(z.object({
    name: z.string(),
    meaning: z.string(),
    pronunciation: z.string().optional(),
    rationale: z.string(),
    tagline: z.string().optional(),
  })).min(1),
});

export const typographySchema = z.object({
  headingFont: z.string(),
  bodyFont: z.string(),
  personality: z.string(),
  usage: z.string(),
  rationale: z.string(),
});

export const uixSchema = z.object({
  layoutPatterns: z.array(z.string()),
  navigation: z.string(),
  componentStyle: z.string(),
  spacingDensity: z.string(),
  animation: z.string(),
  visualHierarchy: z.string(),
});

export const ideationSchema = z.object({
  improvements: z.array(z.string()),
  missingFeatures: z.array(z.string()),
  useCases: z.array(z.string()),
  audiences: z.array(z.string()),
  integrations: z.array(z.string()),
});

export const directionsSchema = z.object({
  directions: z.array(z.object({
    name: z.string(),
    description: z.string(),
    personality: z.string(),
    palette: z.array(z.string()),
    typography: z.string(),
    uiDirection: z.string(),
    rationale: z.string(),
  })).min(2),
});

export const analysisSchema = z.object({
  summary: z.string(),
  mood: z.string(),
  patterns: z.array(z.string()),
  colors: z.array(z.string()),
  inconsistencies: z.array(z.string()),
  intentionalContrasts: z.array(z.string()).optional(),
  improvements: z.array(z.string()),
});

export const schemas: Record<string, z.ZodTypeAny> = {
  analysis: analysisSchema,
  palette: paletteSchema,
  naming: namesSchema,
  typography: typographySchema,
  uix: uixSchema,
  ideation: ideationSchema,
  directions: directionsSchema,
};

export type SuggestionKind = keyof typeof schemas;

export function parseSuggestion(kind: string, text: string): unknown {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  }
  const parsed: unknown = JSON.parse(cleaned);
  const schema = schemas[kind];
  if (!schema) throw new Error(`Unknown suggestion kind: ${kind}`);
  return schema.parse(parsed);
}
