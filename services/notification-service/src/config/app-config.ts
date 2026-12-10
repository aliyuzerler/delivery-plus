export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  serviceName: string;
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  jwtSecret: string;
  /** Faz 5.5 (#229): 'simulator' (log-only) or 'expo' (Expo's push service). */
  pushProvider: 'simulator' | 'expo';
  /** Faz 5.5: restaurant-service base URL, for the internal owner lookup. */
  restaurantServiceUrl: string;
  /** Faz 5.5: this service's name in the internal HMAC scheme (x-internal-service). */
  internalAuthService: string;
  /** Faz 5.5: the shared secret behind the internal HMAC scheme. */
  internalAuthSecret: string;
}

export function loadConfig(): AppConfig {
  const required = ['DATABASE_URL', 'JWT_SECRET'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  return {
    serviceName: process.env.SERVICE_NAME || 'notification-service',
    port: parseInt(process.env.PORT || '3011', 10),
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL as string,
    jwtSecret: process.env.JWT_SECRET as string,
    pushProvider: process.env.PUSH_PROVIDER === 'expo' ? 'expo' : 'simulator',
    restaurantServiceUrl: process.env.RESTAURANT_SERVICE_URL || 'http://localhost:3003',
    internalAuthService: process.env.INTERNAL_AUTH_SERVICE || 'notification-service',
    internalAuthSecret: process.env.INTERNAL_AUTH_SECRET || process.env.JWT_SECRET as string,
  };
}
