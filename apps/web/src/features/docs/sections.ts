export const BRIEF_SECTIONS: string[] = [
  "Overview",
  "Problem Statement",
  "Goals",
  "Non-Goals",
  "Target Users",
  "Success Metrics",
  "Scope",
  "Constraints",
  "Risks",
  "Open Questions",
  "Dependencies",
  "Assumptions",
  "Timeline",
  "Glossary",
];

export const BLUEPRINT_SECTIONS: string[] = [
  "Overview",
  "Functional and Non-Functional Requirements",
  "Feature Breakdown",
  "User Stories",
  "Flows",
  "UI/UX Guidance",
  "Design System",
  "Data Models",
  "Architecture",
  "Stack",
  "API",
  "Security",
  "Milestones",
  "Acceptance Criteria",
];

export interface DocSectionDef {
  kind: "brief" | "blueprint";
  title: string;
}

export function defaultDocSections(): DocSectionDef[] {
  return [
    ...BRIEF_SECTIONS.map((title) => ({ kind: "brief" as const, title })),
    ...BLUEPRINT_SECTIONS.map((title) => ({ kind: "blueprint" as const, title })),
  ];
}
