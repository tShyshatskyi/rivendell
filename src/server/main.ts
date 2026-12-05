// CLI entry: `npm start` (built UI) or `npm run dev` (Vite with hot reload).
import { exec } from "node:child_process";
import { startServer } from "./index";

const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT ?? 4646);
const { url } = await startServer({ port, dev });
console.log(`Rivendell is running at ${url}`);
if (!process.argv.includes("--no-open")) {
  const opener = process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
  exec(opener);
}
