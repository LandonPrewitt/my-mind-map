import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import "./index.css";
import App from "./App";
import { ConfirmProvider } from "./components/ui/ConfirmDialog";
import { initDefinitionFontSize } from "./engine/definitionFontSize";

initDefinitionFontSize();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </MotionConfig>
  </StrictMode>,
);
