// SPIKE: browser entry point, replaced by the canonical setup in EPIC-04-T03.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { PlaceholderApp } from "./index.js";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element in index.html");
}

createRoot(rootEl).render(
  <StrictMode>
    <PlaceholderApp />
  </StrictMode>,
);
