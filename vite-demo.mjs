import { readFileSync } from "node:fs";

export function frozenWorkshopDemo() {
  const file = new URL("./prototypes/prototype-v2.html", import.meta.url);
  const filename = "workshop-demo.html";
  return {
    name: "frozen-workshop-demo",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (
          req.url?.split("?", 1)[0] !== server.config.base + filename ||
          !["GET", "HEAD"].includes(req.method ?? "")
        )
          return next();
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(req.method === "HEAD" ? undefined : readFileSync(file));
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: filename,
        source: readFileSync(file),
      });
    },
  };
}
