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

export const steps = [
  {
    title: "Create your first mind map",
    text: "Choose a subject you want to understand. Give it a title and leave the other fields for later. You can create as many maps as you like.",
    example: "The solar system",
  },
  {
    title: "List every question",
    text: "What are you curious about? In Questions, select + and add one question at a time. Keep going until you’ve written down everything you want to understand. Leave the answers blank for now.",
    example: "Why does Earth orbit the Sun? What keeps the Moon near Earth?",
    targets: ["composer", "new-question"],
  },
  {
    title: "Find the pieces in one question",
    text: "Open a question. Highlight a phrase, choose Node, then Create node. Repeat for each piece. Use Concept for a general idea and Thing for a specific example.",
    example: "Earth and the Sun are Things. An orbit is a Concept.",
    targets: ["extract", "phrases"],
  },
  {
    title: "Name the relationship",
    text: "What connects the pieces? Highlight the connecting words and choose Link. Pick the two nodes, check the direction, then choose Create link.",
    example: "Earth → orbits → Sun",
    targets: ["extract", "phrases", "link"],
  },
  {
    title: "Define what you discover",
    text: "Research each unfamiliar piece. Under Undefined nodes, write what it means in your own words and choose Save. You can add definitions while the question is still open.",
    example: "An orbit is the path one object follows around another under gravity.",
    targets: ["definitions"],
  },
  {
    title: "Return to the question",
    text: "Explain the answer using your nodes and links. Choose Mark answered when you’re ready. Add new questions as they arise and repeat the process.",
    example: "How does gravity change Earth’s path?",
    targets: ["answer"],
  },
];
