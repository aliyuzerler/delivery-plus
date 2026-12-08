#!/usr/bin/env python3
"""docker-compose.test.yml'den Docker'sız yerel çalıştırma betiği üretir.

docker-compose.test.yml, servis başına ortam bloğunun tek doğruluk kaynağıdır. Bu üretici:
  1. Her servisin environment bloğunu çıkarır, ${VAR:-varsayilan} kalıplarını çözümler,
  2. Ağ adlarını (auth-service, postgres, redis, kafka, media-storage) localhost'a çevirir,
  3. scripts-dev/local-stack.sh betiğini yazar: shared derlemesi → servis başına migration →
     servisleri node dist/main.js ile arka planda başlatma (loglar /tmp/logs/).

Kullanım: python3 scripts-dev/gen-local-stack.py  (backend kökünden)
"""
import re
from pathlib import Path

import yaml

BACKEND = Path(__file__).resolve().parent.parent
OUT = BACKEND / "scripts-dev" / "local-stack.sh"

compose = yaml.safe_load((BACKEND / "docker-compose.test.yml").read_text())

VARS = {"POSTGRES_USER": "postgres", "POSTGRES_PASSWORD": "postgres"}

def resolve(value: str) -> str:
    value = str(value)
    value = re.sub(r"\$\{([A-Z_]+):-([^}]*)\}", r"\2", value)
    for var, default in VARS.items():
        value = value.replace(f"${{{var}}}", default)
    return value

def localize(value: str) -> str:
    for old, new in [("postgres:5432", "localhost:5432"), ("redis:6379", "localhost:6379"),
                     ("kafka:29092", "localhost:9092"), ("media-storage:9000", "localhost:9000")]:
        value = value.replace(old, new)
    for name in compose["services"]:
        value = value.replace(f"http://{name}:", "http://localhost:")
    return value

ORDER = ["auth-service", "user-service", "restaurant-service", "menu-service", "cart-service",
         "order-service", "payment-service", "delivery-service", "driver-service",
         "tracking-service", "notification-service", "audit-service", "api-gateway"]

# Migration yalnız data-source'u olan servislere (cart/tracking şemasız; upstream --if-present).
MIGRATABLE = [n for n in ORDER if (BACKEND / "services" / n / "src" / "database" / "data-source.ts").exists()]

def env_block(name: str) -> str:
    cfg = compose["services"][name]
    lines = []
    for key, raw in (cfg.get("environment") or {}).items():
        if key == "NODE_ENV":
            continue
        value = localize(resolve(raw)).replace('"', '\\"')
        lines.append(f'    export {key}="{value}"')
    return "\n".join(lines)

def service_dir(name: str) -> str:
    return f"services/{name}"

migrate_fns = []
for name in MIGRATABLE:
    migrate_fns.append(f"""migrate_{name.replace('-', '_')}() {{
(
{env_block(name)}
    export NODE_ENV=test
    node scripts-dev/migrate.js {name}
) >> /tmp/logs/migrations.log 2>&1
}}""")

start_fns = []
for name in ORDER:
    if name == "api-gateway":
        continue
    start_fns.append(f"""start_{name.replace('-', '_')}() {{
(
{env_block(name)}
    export NODE_ENV=test
    cd {service_dir(name)}
    exec node dist/main.js
) >> /tmp/logs/{name}.log 2>&1 &
echo "  {name} pid=$!"
}}""")

# Gateway'in environment'u da compose'tan (yalnız service URL'leri)
start_fns.append(f"""start_api_gateway() {{
(
{env_block('api-gateway')}
    export NODE_ENV=test
    cd services/api-gateway
    exec node dist/main.js
) >> /tmp/logs/api-gateway.log 2>&1 &
echo "  api-gateway pid=$!"
}}""")

migrate_names = MIGRATABLE
script = f"""#!/usr/bin/env bash
# Docker'sız yerel Delivery Plus yığını (test profili).
# Üretildi: scripts-dev/gen-local-stack.py — docker-compose.test.yml referansı.
# Altyapı: Postgres 17 localhost:5432 (trust auth, 10 DB init.sql ile açılmış),
# Redis localhost:6379. Kafka/SeaweedFS olmadan ayağa kalkar (kafkajs arka planda yeniden dener).
# Kullanım: ./scripts-dev/local-stack.sh [build|migrate|start|stop|status|all]
set -u
cd "$(dirname "$0")/.."
mkdir -p /tmp/logs
export NODE_ENV=test

build_all() {{
  echo "== derleniyor: shared..."
  npm run build -w shared || return 1
  for svc in {' '.join(n for n in ORDER if n != 'api-gateway')}; do
    echo "== derleniyor: $svc"
    npm run build -w services/$svc || return 1
  done
  echo "== derleniyor: api-gateway"
  npm run build -w services/api-gateway || return 1
}}

migrate_all() {{
  echo "== migration'lar (log: /tmp/logs/migrations.log)..."
  local failed=0
{''.join(chr(10) + f'  migrate_{n.replace("-", "_")} || {{ echo "  ✗ {n}"; failed=1; }}' for n in migrate_names)}
  [ $failed -eq 0 ] && echo "  ✓ tüm migration'lar tamam" || echo "  bazı migration'lar başarısız"
  return $failed
}}

{chr(10).join(migrate_fns)}

{chr(10).join(start_fns)}

start_all() {{
  echo "== servisler başlatılıyor (loglar: /tmp/logs/)..."
{''.join(chr(10) + f'  start_{n.replace("-", "_")}' for n in ORDER)}
  echo "== tamam — sağlık: curl -s localhost:3000/api/health"
}}

# Kaynak kullanımında (source) yalnız fonksiyonlar yüklensin, komut çalışmasın.
[ -n "${{LOCAL_STACK_FUNCTIONS_ONLY:-}}" ] && return 0

case "${{1:-all}}" in
  build)   build_all ;;
  migrate) migrate_all ;;
  start)   start_all ;;
  status)  pgrep -af "node dist/main.js" || echo "çalışan servis yok" ;;
  stop)    pkill -f "node dist/main.js" && echo "durduruldu" || echo "çalışan süreç yok" ;;
  all)     build_all && migrate_all && start_all ;;
  *) echo "kullanım: $0 [build|migrate|start|stop|status|all]"; exit 1 ;;
esac
"""

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(script)
OUT.chmod(0o755)
print(f"yazıldı: {OUT}")
print(f"servisler: {', '.join(ORDER)}")
