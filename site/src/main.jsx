import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";
import { AppBoundary } from './AppBoundary.jsx';

createRoot(document.getElementById("root")).render(
  <AppBoundary><React.StrictMode>
    <App />
  </React.StrictMode></AppBoundary>,
);
