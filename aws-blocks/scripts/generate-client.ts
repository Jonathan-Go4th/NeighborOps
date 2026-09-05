import { writeClientCode } from "@aws-blocks/blocks/scripts";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDirectory = dirname(fileURLToPath(import.meta.url));
await writeClientCode(
  join(scriptsDirectory, "..", "index.ts"),
  join(scriptsDirectory, "..", "client.js"),
);

