import { SYSTEM_PROMPT } from "../ai/prompts";

export function docSectionPrompt(kind: string, title: string, currentContent: string): { system: string; user: string } {
  return {
    system: SYSTEM_PROMPT,
    user: `The "${kind}" document section "${title}" currently has this content:\n${currentContent.trim() || "(empty)"}\nRegenerate this section's Markdown content. Respond only with a JSON object of the form {"content": string} where "content" is the new section content.`,
  };
}
