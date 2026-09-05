import { startDevServer } from '@aws-blocks/blocks/scripts';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

startDevServer({
  backendPath: join(__dirname, '..', 'index.ts'),
  port: 3001,
  // Spawn Vite on port 3100 and proxy all non-API traffic to it.
  // Remove frontendCommand to run the API server standalone (npm run dev:server).
  frontendCommand: 'npx vite --port 3100',
  frontendPort: 3100,
});
