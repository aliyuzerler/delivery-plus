/* Derlenmiş data-source ile migration çalıştırıcı (ts-node/tsconfig sorunlarını atlar).
 * Kullanım: node scripts-dev/migrate.js <service-name>  (DATABASE_URL ortam değişkeni gerekli)
 * dist/database/data-source.js, dist/database/migrations/*.js'i kendisi bulur (buildTypeOrmConfig). */
const path = require('node:path');

const [, , serviceName] = process.argv;
if (!serviceName) {
  console.error('Usage: node scripts-dev/migrate.js <service-name>');
  process.exit(1);
}

const dsPath = path.resolve(__dirname, '..', 'services', serviceName, 'dist', 'database', 'data-source.js');
const { default: dataSource } = require(dsPath);

(async () => {
  await dataSource.initialize();
  const ran = await dataSource.runMigrations();
  console.log(`${serviceName}: ${ran.length} migration çalıştı${ran.length ? ' (' + ran.map((m) => m.name).join(', ') + ')' : ''}`);
  await dataSource.destroy();
})().catch((error) => {
  console.error(`${serviceName} HATA:`, error instanceof Error ? error.message : error);
  process.exit(1);
});
