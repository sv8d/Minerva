export interface DirectionItem {
  name: string;
  description: string;
  personality: string;
  palette: string[];
  typography: string;
  uiDirection: string;
  rationale: string;
}

export function mergeDirections(a: DirectionItem, b: DirectionItem): DirectionItem {
  return {
    name: `${a.name} + ${b.name}`,
    description: `${a.description} ${b.description}`,
    personality: `${a.personality} / ${b.personality}`,
    palette: Array.from(new Set([...a.palette, ...b.palette])),
    typography: `${a.typography} / ${b.typography}`,
    uiDirection: `${a.uiDirection} / ${b.uiDirection}`,
    rationale: `Combined from “${a.name}” and “${b.name}”.`,
  };
}
