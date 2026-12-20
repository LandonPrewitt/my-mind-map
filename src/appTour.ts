import type { Question } from "./schema";
import type { Scene } from "./TourIllustration";

const key = "my-mind-map:app-tour:v1";

export function shouldShowTour() {
  try {
    return localStorage.getItem(key) === null;
  } catch {
    return true;
  }
}

export function dismissTour() {
  try {
    localStorage.setItem(key, "dismissed");
  } catch {
    // Browsers can deny storage. The tour still closes for this session.
  }
}

interface TourStep {
  scene: Scene;
  title: string;
  text: string;
  questions?: boolean;
  targets?: string[];
}

export const steps: TourStep[] = [
  {
    scene: "map",
    title: "Create your first mind map",
    text: "Pick one topic to explore. You can make a separate map for every subject.",
  },
  {
    scene: "node",
    title: "Try making a node",
    text: "A node is one idea or thing on your map. Double-click an empty spot on the grid or choose Add node.",
    targets: ["node-name", "grid", "add-node"],
  },
  {
    scene: "properties",
    title: "One node or a group?",
    text: "Use the pencil to edit your node. Keep Single item for one idea. Choose Group if it should hold other nodes, like Planets holding Earth and Mars.",
    targets: ["structure", "edit"],
  },
  {
    scene: "sources",
    title: "Add details when you need them",
    text: "Choose Concept for an idea or Thing for a specific example. Definitions, aliases, tags, sources, files, visuals and study questions can wait. Save changes when ready.",
    targets: ["aliases", "edit"],
  },
  {
    scene: "ask", questions: true,
    title: "Start with one question",
    text: "Choose + in Questions. Type one thing you wonder about and select Add question. Keep adding questions as they occur to you.",
    targets: ["composer", "new-question"],
  },
  {
    scene: "answer", questions: true,
    title: "Try a short answer",
    text: "Open the question, write what you know and choose Mark answered. You can change your answer as you learn more.",
    targets: ["answer", "phrases", "prompt"],
  },
  {
    scene: "pieces", questions: true,
    title: "Turn words into nodes",
    text: "Highlight a name like Earth in the question or answer. Choose Node, then Thing and Create node. Repeat for Sun. Existing names link automatically.",
    targets: ["extract", "phrases", "prompt"],
  },
  {
    scene: "link", questions: true,
    title: "Connect two nodes",
    text: "In the answer, highlight a word like “orbits” and choose Link. Choose Earth under From and Sun under To. Select Create link.",
    targets: ["extract", "link", "phrases", "prompt"],
  },
  {
    scene: "together", questions: true,
    title: "See your question on the map",
    text: "Select the question to highlight its nodes on the grid. Open a linked node to explore its connections. What new question comes to mind?",
    targets: ["linked", "prompt"],
  },
  {
    scene: "define", questions: true,
    title: "Define what you discover",
    text: "Under Undefined nodes, explain each idea in your own words and choose Save. You can also edit a definition later with the pencil.",
    targets: ["definitions", "phrases", "prompt"],
  },
  {
    scene: "direction",
    title: "Which way does it go?",
    text: "Try the arrows above. Use Add relationship on the map for one-way links, mutual influence or a simple association.",
    targets: ["relationship"],
  },
  {
    scene: "navigate",
    title: "Explore the grid",
    text: "Drag empty space to move. Pinch or scroll to zoom. Click the zoom percentage to fit the map, or search for a name or #tag.",
    targets: ["zoom"],
  },
  {
    scene: "path",
    title: "Take the shortest path",
    text: "Choose Find path, then pick two nodes. Try Follow arrows only to see how the route changes.",
    targets: ["directed", "path"],
  },
  {
    scene: "visual",
    title: "Try a tiny experiment",
    text: "Move Earth with the slider. For more experiments, open Visual on Quantization in the demo or add one under Visuals in your node editor.",
  },
];

type Progress = Pick<Question, "id" | "answer"> & Partial<Pick<Question, "relationshipIds">>;

export function afterQuestionSave(index: number, before: Progress[], after: Progress[]) {
  const scene = steps[index]?.scene;
  if (scene === "ask" && after.length > before.length) return index + 1;
  if (scene === "link") {
    const counts = new Map(before.map(q => [q.id, q.relationshipIds?.length ?? 0]));
    if (after.some(q => (q.relationshipIds?.length ?? 0) > (counts.get(q.id) ?? 0))) return index + 1;
  }
  if (scene === "answer") {
    const open = new Set(before.filter(q => !q.answer?.trim()).map(q => q.id));
    if (after.some(q => open.has(q.id) && q.answer?.trim())) return index + 1;
  }
  return index;
}
