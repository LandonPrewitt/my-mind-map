import type { Question } from "./schema";
import type { Scene } from "./TourIllustration";

const key = "my-mind-map:app-tour:v1";

export function shouldShowTour(returningUser: boolean) {
  if (returningUser) return false;
  try {
    return localStorage.getItem(key) === null;
  } catch {
    return true;
  }
}

export function rememberTourShown() {
  try {
    localStorage.setItem(key, "shown");
  } catch {
    // The app also records first use in its saved preferences.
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
    targets: ["node-name", "add-node"],
  },
  {
    scene: "properties",
    title: "One node or a group?",
    text: "Select your node, then use the pencil to edit it. Keep Single item for one idea. Choose Group if it should hold other nodes, like Planets holding Earth and Mars.",
    targets: ["structure", "edit"],
  },
  {
    scene: "sources",
    title: "Add details when you need them",
    text: "Choose Concept for an idea or Thing for a specific example. Definitions, aliases, tags, sources, files, visuals and study questions can wait. Changes save automatically.",
    targets: ["meaning", "node-heading"],
  },
  {
    scene: "ask", questions: true,
    title: "Start with one question",
    text: "Choose + in Questions. Type one thing you wonder about and select Add question. Keep adding questions as they occur to you.",
    targets: ["create-question", "composer", "new-question"],
  },
  {
    scene: "answer", questions: true,
    title: "Try a short answer",
    text: "Open the question, write what you know and choose Mark answered. You can change your answer as you learn more.",
    targets: ["mark-answered", "answer", "saved-answer", "prompt", "new-question"],
  },
  {
    scene: "pieces", questions: true,
    title: "Turn words into nodes",
    text: "Highlight a name like Earth in the question or answer. Choose Node, then Thing and Create node. Repeat for Sun. Existing names link automatically.",
    targets: ["extract-node", "extract", "phrases", "prompt", "new-question"],
  },
  {
    scene: "link", questions: true,
    title: "Connect two nodes",
    text: "In the answer, highlight a word like “orbits” and choose Link. Choose Earth under From and Sun under To. Select Create link.",
    targets: ["extract-link", "extract", "saved-answer", "answer", "phrases", "prompt", "new-question"],
  },
  {
    scene: "together", questions: true,
    title: "See your question on the map",
    text: "Select the question to highlight its nodes on the grid. Open a linked node to explore its connections. What new question comes to mind?",
    targets: ["node-chip", "phrases", "prompt", "new-question"],
  },
  {
    scene: "define", questions: true,
    title: "Define what you discover",
    text: "Under Undefined nodes, explain each idea in your own words and choose Save. You can also edit a definition later with the pencil.",
    targets: ["save-definitions", "definition", "node-chip", "editor-definition", "phrases", "prompt", "new-question"],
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
    text: "Drag empty space or scroll with two fingers to move the map, and turn the mouse wheel or pinch to zoom. To select several nodes and groups, hold the mouse still on empty space or inside a group until a small circle appears, then drag. Drag one of them to move them all.",
    targets: ["fit"],
  },
  {
    scene: "keys-node",
    title: "One key, one action",
    text: "Click a node or group to select it, then use these keys to work on it right on the grid.",
  },
  {
    scene: "keys-save",
    title: "Save without the mouse",
    text: "Use these keys when you finish typing. While renaming a node, Esc keeps the old name instead.",
  },
  {
    scene: "keys-view",
    title: "Find your way around",
    text: "Jump to a node, make more room for the map, or move through it without the mouse.",
  },
  {
    scene: "keys-edit",
    title: "Copy, undo and draw",
    text: "Reuse a node or a whole group, and take back a move you did not mean to make. To draw an arrow, press A and drag from one node or group to another.",
  },
  {
    scene: "keys-mouse",
    title: "Hold a key while you use the mouse",
    text: "Hold Space to move the map even when you start on a node. Select a node first, then hold Shift and click another to connect them. The last three change how dragging works. To resize a selected group, drag its edges. The button above it makes the group compact again.",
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

// Give the learner the next available action when the view changes mid-step.
export function tourHint(scene: Scene, target?: string) {
  switch (target) {
    case "structure":
      return { title: "One node or a group?", text: "Keep Single item for one idea. Choose Group to let this node hold other nodes, like Planets holding Earth and Mars." };
    case "answer":
      if (scene === "link") return { title: "Find a connection", text: "Highlight the words in your answer that connect two ideas, then choose Link." };
      return { title: "Try a short answer", text: "Write what you know here. You can revise your answer as you learn." };
    case "node-name":
      return { title: "Give your node a name", text: "Try Gravity. Press Enter to save the name. Everything else can wait." };
    case "node-heading":
      return { title: "Concept or Thing?", text: "The symbol beside the name tells you what the node represents. A network marks a general idea like gravity. A cube marks a specific thing like Earth." };
    case "show-questions":
      return { title: "Show your questions", text: "Open Questions to pick up where you left off." };
    case "new-question":
      return { title: "Start with one question", text: "Choose + to write down something you want to understand." };
    case "composer":
      return { title: "What are you curious about?", text: "Type one question here. You can add more as they come to you." };
    case "create-question":
      return { title: "Keep this question", text: "Choose Add question when you are ready to try an answer." };
    case "prompt":
      return { title: "Open a question", text: "Select this question to reveal its answer and linked nodes." };
    case "mark-answered":
      return { title: "Save your answer", text: "Save what you know now. You can revise your answer as you learn." };
    case "saved-answer":
      if (scene === "answer") return { title: "Here is your answer", text: "You can revise it with the pencil. Next, look for ideas to turn into nodes." };
      break;
    case "extract-node":
      return { title: "Make this a node", text: "Choose Node to add the selected words to your map." };
    case "extract-link":
      return { title: "Make this a relationship", text: "Choose Link to connect two nodes with the words you selected." };
    case "node-chip":
      if (scene === "define") return { title: "Revisit a definition", text: "These nodes already have definitions. Open one and use the pencil to revise it." };
      return { title: "Your question is on the map", text: "Open this linked node to see its connections on the grid." };
    case "editor-definition":
      return { title: "Define your node", text: "Explain the idea here in your own words, then save your changes." };
    case "save-definitions":
      return { title: "Save your definition", text: "Choose Save to add what you have learned to the node." };
    case "phrases":
      if (scene === "link") return { title: "Find a connection", text: "Highlight the words that connect two ideas in this question, then choose Link." };
      if (scene !== "pieces") return { title: "Start with a node", text: "This question has no linked nodes yet. Highlight a phrase and choose Node to create one." };
      break;
    case "directed":
      return { title: "Follow the arrows", text: "Try this switch to see which routes are possible when you follow the direction of each link." };
  }
}
