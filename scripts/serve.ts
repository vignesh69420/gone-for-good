// Keeps the website running. "Pull the plug" ends its whole process, so something outside has to
// start it again, as Vercel does for a function that died.
import { spawn } from "node:child_process";

const next = new URL("../node_modules/next/dist/bin/next", import.meta.url).pathname;
function serve() {
  const child = spawn(process.execPath, [next, "start", ...process.argv.slice(2)], { stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { child.removeAllListeners("exit"); child.kill(signal); process.exit(0); });
  child.on("exit", (code) => {
    console.log(`The server stopped (${code}). Starting a new one.`);
    setTimeout(serve, 300);
  });
}
serve();
