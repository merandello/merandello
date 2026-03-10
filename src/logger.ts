import pino from 'pino';
import type { Config } from './config.js';

let rootLogger: pino.Logger;

export function initLogger(config: Config): pino.Logger {
  rootLogger = pino({
    level: config.logLevel,
    transport: {
      target: 'pino-pretty',
      options: { colorize: true },
    },
  });
  return rootLogger;
}

export function createLogger(name: string): pino.Logger {
  if (!rootLogger) {
    rootLogger = pino({ level: 'info' });
  }
  return rootLogger.child({ component: name });
}
