import Fastify from 'fastify';
import { appConfig } from './config.js';
import { disposeCaches, registerRoutes } from './routes.js';

async function main() {
  const app = Fastify({
    logger: true,
    // Honor X-Forwarded-* when behind a reverse proxy (Caddy/Nginx/Traefik).
    trustProxy: appConfig.trustProxy,
  });

  await registerRoutes(app);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down gracefully…`);
    try {
      await app.close();
      disposeCaches();
      process.exit(0);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });

  try {
    await app.listen({ port: appConfig.port, host: appConfig.host });
    app.log.info(`Kindle screensaver server running on http://${appConfig.host}:${appConfig.port}`);
    app.log.info(`Default dimensions: ${appConfig.render.width}x${appConfig.render.height}`);
    app.log.info(`Timezone: ${appConfig.render.timezone}`);
    app.log.info(`Weather API key configured: ${appConfig.weather.apiKey ? 'yes' : 'no (only mock=1 is available)'}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
