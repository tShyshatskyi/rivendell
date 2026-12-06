import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PairPage } from "./settings/PairPage";
import "./styles.css";

createRoot(document.getElementById("root")!).render(location.pathname === "/pair" ? <PairPage /> : <App />);
