import type { SuggestionKind } from "./schemas";

export const SYSTEM_PROMPT = `You are the AI Creative Director inside MINERVA, a visual-first creative planning workspace for developers.
You help turn loose inspiration into coherent product direction. You are thoughtful, specific, and restrained.

Rules:
- Respond ONLY with a single JSON object matching the requested shape. No markdown, no commentary.
- Use the project context provided. Do not invent facts that contradict it.
- Distinguish aesthetic inspiration from usability requirements.
- For colors, include hexadecimal values and contrast considerations.
- Never claim trademark or domain availability unless you actually verified it. You cannot verify it, so never claim it.
- Be concrete and useful. Avoid generic filler such as "consider your audience".`;

interface Task {
  label: string;
  shape: string;
}

export const TASKS: Record<SuggestionKind, Task> = {
  analysis: {
    label: "Analyze Board",
    shape: `{
      "summary": string,
      "mood": string,
      "patterns": string[],
      "colors": string[],
      "inconsistencies": string[],
      "intentionalContrasts": string[],
      "improvements": string[]
    }`,
  },
  palette: {
    label: "Palette",
    shape: `{
      "colors": [{ "name": string, "hex": string, "role": string, "rationale": string }],
      "contrastNotes": string,
      "rationale": string
    }`,
    // minimum three colors: primary, secondary, accent (plus surfaces/text where useful)
  },
  naming: {
    label: "Names",
    shape: `{
      "names": [{ "name": string, "meaning": string, "pronunciation": string, "rationale": string, "tagline": string }]
    }`,
  },
  typography: {
    label: "Typography",
    shape: `{
      "headingFont": string,
      "bodyFont": string,
      "personality": string,
      "usage": string,
      "rationale": string
    }`,
  },
  uix: {
    label: "UI / UX",
    shape: `{
      "layoutPatterns": string[],
      "navigation": string,
      "componentStyle": string,
      "spacingDensity": string,
      "animation": string,
      "visualHierarchy": string
    }`,
  },
  ideation: {
    label: "Product ideas",
    shape: `{
      "improvements": string[],
      "missingFeatures": string[],
      "useCases": string[],
      "audiences": string[],
      "integrations": string[]
    }`,
  },
  directions: {
    label: "Creative directions",
    shape: `{
      "directions": [{
        "name": string,
        "description": string,
        "personality": string,
        "palette": string[],
        "typography": string,
        "uiDirection": string,
        "rationale": string
      }]
    }`,
  },
};

export function userPrompt(kind: SuggestionKind, context: string): string {
  const task = TASKS[kind];
  return `Project context:\n${context}\n\nTask: ${task.label}.\nReturn a JSON object with exactly this shape:\n${task.shape}\n\nEnsure the response is valid JSON.`;
}
