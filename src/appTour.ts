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
    text: "What would you love to understand? Start a map for that subject, like The Solar System. A title is enough. You can create as many mind maps as you like.",
  },
  {
    scene: "ask", questions: true,
    title: "Get every question out",
    text: "In Questions, choose + and save one question at a time. What puzzles you? What would you ask an expert? List everything, even the small questions. Answers can wait.",
    targets: ["composer", "new-question"],
  },
  {
    scene: "pieces", questions: true,
    title: "Spot the ideas hiding inside",
    text: "Open one question. Highlight a phrase, choose Node, then Create node. Repeat for each piece. An orbit is a Concept, a general idea. Earth and the Sun are Things, specific examples.",
    targets: ["extract", "phrases", "prompt", "new-question"],
  },
  {
    scene: "link", questions: true,
    title: "What connects those pieces?",
    text: "Highlight the connecting words and choose Link. Pick From and To, then name the link so it reads like a sentence. Earth orbits the Sun. Check the arrow and choose Create link.",
    targets: ["link", "extract", "phrases", "prompt"],
  },
  {
    scene: "define", questions: true,
    title: "Define one piece at a time",
    text: "Research a node, then explain it in your own words under Undefined nodes. Try “Earth is the third planet from the Sun.” Choose Save to keep the question open while you investigate the rest.",
    targets: ["definitions", "phrases", "prompt"],
  },
  {
    scene: "answer", questions: true,
    title: "Can you answer it now?",
    text: "Use your links to explain why. The Sun's gravity bends Earth's path as it moves forward. Write your answer and choose Mark answered when ready. What else does that make you wonder?",
    targets: ["answer", "phrases", "prompt"],
  },
  {
    scene: "properties",
    title: "Give a node more detail",
    text: "Select a node on the grid and use the pencil to edit its definition. Choose Single item for Earth or Group for a collection like Planets. Set a parent group to put Earth inside Planets.",
    targets: ["edit"],
  },
  {
    scene: "sources",
    title: "Make it easy to revisit",
    text: "In the editor, add aliases for other names and parent tags for shared topics. Keep sources in Links, attach files, or add a study question and answer to test yourself. Save your changes.",
    targets: ["aliases", "edit"],
  },
  {
    scene: "direction",
    title: "Which way does it go?",
    text: "Use Add relationship on the map. Pick two nodes, label the link and explain it. Use one arrow for “orbits”, two for mutual influence, or a plain line for an association.",
    targets: ["relationship"],
  },
  {
    scene: "navigate",
    title: "Fly around your map",
    text: "Drag empty space to pan. Pinch or scroll to zoom, then click the zoom percentage to fit the view. Search for a name or #tag. Try Pack groups to bring faraway clusters together.",
    targets: ["zoom"],
  },
  {
    scene: "path",
    title: "Take the shortest path",
    text: "Choose Find path and pick a start and destination on the grid or in search. The map traces the shortest chain of links. Try Follow arrows only and see whether the route changes.",
    targets: ["directed", "path"],
  },
  {
    scene: "visual",
    title: "Try a tiny experiment",
    text: "Move Earth with the slider. For more experiments, open Visual on a node like Quantization in the demo. Add one to your own node under Visuals in the editor. What question will you explore next?",
  },
];
