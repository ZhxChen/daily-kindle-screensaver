import Fastify from 'fastify';
import { appConfig } from './config.js';
import { registerRoutes } from './routes.js';

async function main() {
  const app = Fastify({ logger: true });

  await registerRoutes(app);

  try {
    await app.listen({ port: appConfig.port, host: appConfig.host });
    app.log.info(`Kindle screensaver server running on http://${appConfig.host}:${appConfig.port}`);
    app.log.info(`Default dimensions: ${appConfig.render.width}x${appConfig.render.height}`);
    app.log.info(`Weather API key configured: ${appConfig.weather.apiKey ? 'yes' : 'no (will use mock data)'}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
