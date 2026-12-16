import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite-plus";

const manifestPath = fileURLToPath(new URL("./build/teslamate.bar.xml", import.meta.url));

function barArtifact(): Plugin {
  return {
    name: "bar-artifact",
    buildStart() {
      this.addWatchFile(manifestPath);
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((item) => item.type === "chunk");
      const entry = chunks[0];
      if (
        chunks.length !== 1 ||
        !entry?.isEntry ||
        entry.imports.some((id) => !id.startsWith("node:"))
      ) {
        this.error("Build the dashboard as one self-contained Worker.");
      }
      const worker = entry.code.replaceAll("]]>", "]]]]><![CDATA[>");
      const source = readFileSync(manifestPath, "utf8").replace("__WORKER__", () => worker);
      delete bundle[entry.fileName];
      this.emitFile({ type: "asset", fileName: "teslamate.bar", source });
    },
  };
}

export default defineConfig({
  plugins: [barArtifact()],
  build: {
    rolldownOptions: { external: [/^node:/] },
    target: "es2022",
    minify: false,
    lib: { entry: "src/index.ts", formats: ["es"] },
  },
  fmt: {
    sortImports: { newlinesBetween: false },
    sortTailwindcss: {},
    ignorePatterns: ["dist/**", "AGENTS.md", "LICENSE"],
  },
  lint: {
    plugins: ["unicorn", "typescript", "oxc", "react", "promise", "import", "jsx-a11y", "vitest"],
    categories: { correctness: "error" },
    rules: { "import/no-cycle": "error", "typescript/return-await": "error" },
    options: {
      typeAware: true,
      typeCheck: true,
      denyWarnings: true,
      reportUnusedDisableDirectives: "error",
    },
    ignorePatterns: ["dist/**"],
  },
});
