#!/usr/bin/env bash
# Docker'sız yerel Delivery Plus yığını (test profili).
# Üretildi: scripts-dev/gen-local-stack.py — docker-compose.test.yml referansı.
# Altyapı: Postgres 17 localhost:5432 (trust auth, 10 DB init.sql ile açılmış),
# Redis localhost:6379. Kafka/SeaweedFS olmadan ayağa kalkar (kafkajs arka planda yeniden dener).
# Kullanım: ./scripts-dev/local-stack.sh [build|migrate|start|stop|status|all]
set -u
cd "$(dirname "$0")/.."
mkdir -p /tmp/logs
export NODE_ENV=test

build_all() {
  echo "== derleniyor: shared..."
  npm run build -w shared || return 1
  for svc in auth-service user-service restaurant-service menu-service cart-service order-service payment-service delivery-service driver-service tracking-service notification-service audit-service; do
    echo "== derleniyor: $svc"
    npm run build -w services/$svc || return 1
  done
  echo "== derleniyor: api-gateway"
  npm run build -w services/api-gateway || return 1
}

migrate_all() {
  echo "== migration'lar (log: /tmp/logs/migrations.log)..."
  local failed=0

  migrate_auth_service || { echo "  ✗ auth-service"; failed=1; }
  migrate_user_service || { echo "  ✗ user-service"; failed=1; }
  migrate_restaurant_service || { echo "  ✗ restaurant-service"; failed=1; }
  migrate_menu_service || { echo "  ✗ menu-service"; failed=1; }
  migrate_order_service || { echo "  ✗ order-service"; failed=1; }
  migrate_payment_service || { echo "  ✗ payment-service"; failed=1; }
  migrate_delivery_service || { echo "  ✗ delivery-service"; failed=1; }
  migrate_driver_service || { echo "  ✗ driver-service"; failed=1; }
  migrate_notification_service || { echo "  ✗ notification-service"; failed=1; }
  migrate_audit_service || { echo "  ✗ audit-service"; failed=1; }
  [ $failed -eq 0 ] && echo "  ✓ tüm migration'lar tamam" || echo "  bazı migration'lar başarısız"
  return $failed
}

migrate_auth_service() {
(
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/auth_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export EMAIL_PROVIDER="test"
    export JWT_EXPIRES_IN="15m"
    export EMAIL_VERIFICATION_REQUIRED="false"
    export TEST_ADMIN_EMAIL="qa.admin@delivery-plus.test"
    export TEST_ADMIN_PASSWORD="Qa-Only-Admin-Passw0rd!"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export USER_SERVICE_URL="http://localhost:3002"
    export ADMIN_APP_URL="http://localhost:8086"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js auth-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_user_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/user_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export AUTH_SERVICE_URL="http://localhost:3001"
    export REDIS_URL="redis://localhost:6379"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export SMS_PROVIDER="test"
    export OTP_HASH_SECRET="local-otp-development-only"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js user-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_restaurant_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/restaurant_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_ALLOWED_SERVICES="menu-service,order-service"
    export DEFAULT_DELIVERY_RADIUS_KM="5"
    export MENU_SERVICE_URL="http://localhost:3004"
    export PAYMENT_SERVICE_URL="http://localhost:3007"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export USER_SERVICE_URL="http://localhost:3002"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js restaurant-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_menu_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/menu_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_SERVICE="menu-service"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js menu-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_order_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/order_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export KAFKA_BROKER="localhost:9092"
    export CART_SERVICE_URL="http://localhost:3005"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export USER_SERVICE_URL="http://localhost:3002"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_SERVICE="order-service"
    export NODE_ENV=test
    node scripts-dev/migrate.js order-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_payment_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/payment_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export KAFKA_BROKER="localhost:9092"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export PAYMENT_TEST_HOOKS="true"
    export NODE_ENV=test
    node scripts-dev/migrate.js payment-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_delivery_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/delivery_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export USER_SERVICE_URL="http://localhost:3002"
    export NODE_ENV=test
    node scripts-dev/migrate.js delivery-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_driver_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/driver_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export DELIVERY_SERVICE_URL="http://localhost:3008"
    export USER_SERVICE_URL="http://localhost:3002"
    export DRIVER_AUTO_VERIFY="true"
    export KAFKA_BROKER="localhost:9092"
    export REDIS_URL="redis://localhost:6379"
    export DRIVER_DOCUMENTS_BUCKET="delivery-plus-private"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export NODE_ENV=test
    node scripts-dev/migrate.js driver-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_notification_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/notification_service"
    export JWT_SECRET="local-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js notification-service
) >> /tmp/logs/migrations.log 2>&1
}
migrate_audit_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/audit_service"
    export JWT_SECRET="local-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    node scripts-dev/migrate.js audit-service
) >> /tmp/logs/migrations.log 2>&1
}

start_auth_service() {
(
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/auth_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export EMAIL_PROVIDER="test"
    export JWT_EXPIRES_IN="15m"
    export EMAIL_VERIFICATION_REQUIRED="false"
    export TEST_ADMIN_EMAIL="qa.admin@delivery-plus.test"
    export TEST_ADMIN_PASSWORD="Qa-Only-Admin-Passw0rd!"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export USER_SERVICE_URL="http://localhost:3002"
    export ADMIN_APP_URL="http://localhost:8086"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/auth-service
    exec node dist/main.js
) >> /tmp/logs/auth-service.log 2>&1 &
echo "  auth-service pid=$!"
}
start_user_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/user_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export AUTH_SERVICE_URL="http://localhost:3001"
    export REDIS_URL="redis://localhost:6379"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export SMS_PROVIDER="test"
    export OTP_HASH_SECRET="local-otp-development-only"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/user-service
    exec node dist/main.js
) >> /tmp/logs/user-service.log 2>&1 &
echo "  user-service pid=$!"
}
start_restaurant_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/restaurant_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_ALLOWED_SERVICES="menu-service,order-service"
    export DEFAULT_DELIVERY_RADIUS_KM="5"
    export MENU_SERVICE_URL="http://localhost:3004"
    export PAYMENT_SERVICE_URL="http://localhost:3007"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export USER_SERVICE_URL="http://localhost:3002"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/restaurant-service
    exec node dist/main.js
) >> /tmp/logs/restaurant-service.log 2>&1 &
echo "  restaurant-service pid=$!"
}
start_menu_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/menu_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_SERVICE="menu-service"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_BUCKET="${AWS_S3_BUCKET:-delivery-plus-media}"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_PUBLIC_BASE_URL="http://localhost:9000/delivery-plus-media"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/menu-service
    exec node dist/main.js
) >> /tmp/logs/menu-service.log 2>&1 &
echo "  menu-service pid=$!"
}
start_cart_service() {
(
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export MENU_SERVICE_URL="http://localhost:3004"
    export PAYMENT_SERVICE_URL="http://localhost:3007"
    export NODE_ENV=test
    cd services/cart-service
    exec node dist/main.js
) >> /tmp/logs/cart-service.log 2>&1 &
echo "  cart-service pid=$!"
}
start_order_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/order_service"
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export KAFKA_BROKER="localhost:9092"
    export CART_SERVICE_URL="http://localhost:3005"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export USER_SERVICE_URL="http://localhost:3002"
    # Faz 3.1 (#219): destek yeniden dağıtımında teslimatı kuyruğa geri çağırır.
    export DELIVERY_SERVICE_URL="http://localhost:3008"
    export INTERNAL_AUTH_SECRET="local-internal-auth-development-only"
    export INTERNAL_AUTH_SERVICE="order-service"
    export NODE_ENV=test
    cd services/order-service
    exec node dist/main.js
) >> /tmp/logs/order-service.log 2>&1 &
echo "  order-service pid=$!"
}
start_payment_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/payment_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export KAFKA_BROKER="localhost:9092"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export USER_SERVICE_URL="http://localhost:3002"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    # Faz 2.3: 3DS callback adresi — ağ geçidi önekiyle, müşteri tarayıcısının gördüğü biçimde.
    export PAYMENT_PUBLIC_BASE_URL="http://localhost:3000/api"
    # Faz 2.4: pazaryeri komisyonu (%10) — dağıtım kararı, production.md belgeli.
    export PAYMENT_COMMISSION_RATE="0.10"
    export PAYMENT_TEST_HOOKS="true"
    export NODE_ENV=test
    cd services/payment-service
    exec node dist/main.js
) >> /tmp/logs/payment-service.log 2>&1 &
echo "  payment-service pid=$!"
}
start_delivery_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/delivery_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export USER_SERVICE_URL="http://localhost:3002"
    export NODE_ENV=test
    cd services/delivery-service
    exec node dist/main.js
    export TRACKING_SERVICE_URL="http://localhost:3010"
) >> /tmp/logs/delivery-service.log 2>&1 &
echo "  delivery-service pid=$!"
}
start_driver_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/driver_service"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export DELIVERY_SERVICE_URL="http://localhost:3008"
    export USER_SERVICE_URL="http://localhost:3002"
    export DRIVER_AUTO_VERIFY="true"
    export KAFKA_BROKER="localhost:9092"
    export REDIS_URL="redis://localhost:6379"
    export DRIVER_DOCUMENTS_BUCKET="delivery-plus-private"
    export AWS_REGION="us-east-1"
    export AWS_ACCESS_KEY_ID="minioadmin"
    export AWS_SECRET_ACCESS_KEY="minioadmin"
    export AWS_S3_ENDPOINT="http://localhost:9000"
    export AWS_S3_PUBLIC_ENDPOINT="${AWS_S3_PUBLIC_ENDPOINT:-http://localhost:9000}"
    export AWS_S3_FORCE_PATH_STYLE="true"
    export NODE_ENV=test
    cd services/driver-service
    exec node dist/main.js
) >> /tmp/logs/driver-service.log 2>&1 &
echo "  driver-service pid=$!"
}
start_tracking_service() {
(
    export REDIS_URL="redis://localhost:6379"
    export JWT_SECRET="local-development-only"
    export SYSTEM_JWT_SECRET="local-system-jwt-development-only"
    export DELIVERY_SERVICE_URL="http://localhost:3008"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/tracking-service
    exec node dist/main.js
) >> /tmp/logs/tracking-service.log 2>&1 &
echo "  tracking-service pid=$!"
}
start_notification_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/notification_service"
    export JWT_SECRET="local-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/notification-service
    exec node dist/main.js
) >> /tmp/logs/notification-service.log 2>&1 &
echo "  notification-service pid=$!"
}
start_audit_service() {
(
    export DATABASE_URL="postgres://postgres:postgres@localhost:5432/audit_service"
    export JWT_SECRET="local-development-only"
    export REDIS_URL="redis://localhost:6379"
    export KAFKA_BROKER="localhost:9092"
    export NODE_ENV=test
    cd services/audit-service
    exec node dist/main.js
) >> /tmp/logs/audit-service.log 2>&1 &
echo "  audit-service pid=$!"
}
start_api_gateway() {
(
    export AUTH_SERVICE_URL="http://localhost:3001"
    export USER_SERVICE_URL="http://localhost:3002"
    export RESTAURANT_SERVICE_URL="http://localhost:3003"
    export MENU_SERVICE_URL="http://localhost:3004"
    export PAYMENT_SERVICE_URL="http://localhost:3007"
    export CART_SERVICE_URL="http://localhost:3005"
    export ORDER_SERVICE_URL="http://localhost:3006"
    export PAYMENT_SERVICE_URL="http://localhost:3007"
    export DELIVERY_SERVICE_URL="http://localhost:3008"
    export DRIVER_SERVICE_URL="http://localhost:3009"
    export TRACKING_SERVICE_URL="http://localhost:3010"
    export NOTIFICATION_SERVICE_URL="http://localhost:3011"
    export AUDIT_SERVICE_URL="http://localhost:3012"
    export NODE_ENV=test
    cd services/api-gateway
    exec node dist/main.js
) >> /tmp/logs/api-gateway.log 2>&1 &
echo "  api-gateway pid=$!"
}

start_all() {
  echo "== servisler başlatılıyor (loglar: /tmp/logs/)..."

  start_auth_service
  start_user_service
  start_restaurant_service
  start_menu_service
  start_cart_service
  start_order_service
  start_payment_service
  start_delivery_service
  start_driver_service
  start_tracking_service
  start_notification_service
  start_audit_service
  start_api_gateway
  echo "== tamam — sağlık: curl -s localhost:3000/api/health"
}

# Kaynak kullanımında (source) yalnız fonksiyonlar yüklensin, komut çalışmasın.
[ -n "${LOCAL_STACK_FUNCTIONS_ONLY:-}" ] && return 0

case "${1:-all}" in
  build)   build_all ;;
  migrate) migrate_all ;;
  start)   start_all ;;
  status)  pgrep -af "node dist/main.js" || echo "çalışan servis yok" ;;
  stop)    pkill -f "node dist/main.js" && echo "durduruldu" || echo "çalışan süreç yok" ;;
  all)     build_all && migrate_all && start_all ;;
  *) echo "kullanım: $0 [build|migrate|start|stop|status|all]"; exit 1 ;;
esac
