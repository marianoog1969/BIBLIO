import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ToastProvider } from "./store/toast";
import { ConfirmProvider } from "./store/confirm";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><ToastProvider><ConfirmProvider><App /></ConfirmProvider></ToastProvider></React.StrictMode>,
);
