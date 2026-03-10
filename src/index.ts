import { loadConfig } from './config.js';
import { initLogger, createLogger } from './logger.js';
import { startOrchestrator } from './orchestrator.js';

const config = loadConfig();
initLogger(config);

const log = createLogger('main');
log.info({ config: { ...config, streamKey: config.streamKey ? '***' : '' } }, 'Merandello starting');

try {
  await startOrchestrator(config);
} catch (e) {
  log.fatal({ err: e }, 'Fatal error');
  process.exit(1);
}
