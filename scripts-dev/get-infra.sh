#!/usr/bin/env bash
# Docker'sız yerel altyapı: Postgres 17 + Redis + Kafka (KRaft) + SeaweedFS (S3).
# /tmp geri dönüldüğünde (sandbox recycling) her şeyi tek komutla geri getirir:
#   ./get-infra.sh all        # download + init + start (temiz /tmp için)
#   ./get-infra.sh start      # sadece süreçleri başlat (kuruluysa)
#   ./get-infra.sh stop|status
# Gereksinim: apt (debian), java 21, curl, python3. Kurulum: /tmp/infra, /tmp/kafka-pkg, /tmp/seaweed-data.
set -u
cd "$(dirname "$0")/.."
mkdir -p /tmp/logs

INFRA=/tmp/infra
KAFKA_PKG=/tmp/kafka-pkg
KAFKA_DATA=/tmp/kafka-data
WEED=$INFRA/usr/bin/weed
PGDATA=$INFRA/pgdata

need() { command -v "$1" > /dev/null 2>&1 || { echo "HATA: $1 gerekli" >&2; exit 1; }; }
need curl; need python3

# ---------- indirme ----------
download() {
  echo "== 1/4 Postgres 17 + Redis (apt deb'leri)..."
  mkdir -p "$INFRA" /tmp/debs && cd /tmp/debs
  # çalışma zamanı kütüphaneleri: ldd ile eksikleri bul, apt-get download ile çek
  apt-get download postgresql-17 postgresql-client-17 libpq5 libicu76 redis-server redis-tools liblzf1 > /tmp/logs/deb-download.log 2>&1 || {
    echo "HATA: apt-get download başarısız (bkz. /tmp/logs/deb-download.log)" >&2; return 1; }
  for deb in *.deb; do dpkg-deb -x "$deb" "$INFRA"; done
  # postgres/redis ikililerinin eksik paylaşımlı kütüphaneleri
  for bin in "$INFRA/usr/lib/postgresql/17/bin/postgres" "$INFRA/usr/bin/redis-server"; do
    ldd "$bin" 2>/dev/null | grep "not found" | grep -oP '\t\K[^ ]+' | while read -r lib; do
      [ -f "$INFRA/usr/lib/x86_64-linux-gnu/$lib" ] && continue
      PKG=$(apt-file search "$lib" 2>/dev/null | head -1 | cut -d: -f1) || true
      # apt-file yoksa bilinen eşleşmelere düş:
      PKG=${PKG:-$(dpkg -S "*/$lib" 2>/dev/null | head -1 | cut -d: -f1)}
      [ -z "$PKG" ] && { echo "  UYARI: $lib paketi bulunamadı"; continue; }
      echo "  ek paket: $PKG ($lib)"; apt-get download "$PKG" >> /tmp/logs/deb-download.log 2>&1 && dpkg-deb -x "$PKG"_*.deb "$INFRA"
    done
  done
  # libssl/jemalloc gibi yaygın eksikler (redis 8: libssl3t64, jemalloc2)
  for p in libssl3t64 jemalloc2; do
    apt-get download "$p" >> /tmp/logs/deb-download.log 2>&1 && dpkg-deb -x "$p"_*.deb "$INFRA" 2>/dev/null || true
  done
  export LD_LIBRARY_PATH=$INFRA/usr/lib/x86_64-linux-gnu:$INFRA/usr/lib
  ldd "$INFRA/usr/lib/postgresql/17/bin/postgres" | grep -q "not found" && { echo "HATA: postgres kütüphaneleri eksik"; ldd "$INFRA/usr/lib/postgresql/17/bin/postgres" | grep "not found"; return 1; }
  echo "  ✓ postgres $(cd "$INFRA" && true) $("$INFRA/usr/lib/postgresql/17/bin/postgres" --version 2>/dev/null || echo 17)"

  echo "== 2/4 Kafka (Apache 3.7.1, KRaft)..."
  mkdir -p "$KAFKA_PKG" && cd "$KAFKA_PKG"
  [ -x bin/kafka-server-start.sh ] || {
    curl -sL --retry 3 -o kafka.tgz https://archive.apache.org/dist/kafka/3.7.1/kafka_2.13-3.7.1.tgz || { echo "HATA: kafka indirilemedi"; return 1; }
    tar -xzf kafka.tgz --strip-components=1 && rm kafka.tgz
  }
  echo "  ✓ kafka $("$KAFKA_PKG/bin/kafka-topics.sh" --version 2>/dev/null | head -1)"

  echo "== 3/4 SeaweedFS 4.47 (Docker Hub katmanlarından, MinIO arşivlendi)..."
  mkdir -p "$(dirname "$WEED")" && cd /tmp
  [ -x "$WEED" ] || {
    REPO=chrislusf/seaweedfs; TAG=4.47
    TOKEN=$(curl -s "https://auth.docker.io/token?service=registry.docker.io&scope=repository:${REPO}:pull" | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
    AUTH="Authorization: Bearer $TOKEN"
    INDEX=$(curl -s -H "$AUTH" -H "Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json" "https://registry-1.docker.io/v2/${REPO}/manifests/${TAG}")
    AMD64=$(echo "$INDEX" | python3 -c "import json,sys; d=json.load(sys.stdin); print(next(m['digest'] for m in d['manifests'] if m.get('platform',{}).get('architecture')=='amd64'))")
    MAN=$(curl -s -H "$AUTH" -H "Accept: application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json" "https://registry-1.docker.io/v2/${REPO}/manifests/${AMD64}")
    echo "$MAN" | python3 -c "import json,sys; print('\n'.join(l['digest'] for l in json.load(sys.stdin)['layers']))" > /tmp/weed-layers.txt
    for LAYER in $(cat /tmp/weed-layers.txt); do
      curl -s -m 600 -L -H "$AUTH" "https://registry-1.docker.io/v2/${REPO}/blobs/${LAYER}" -o /tmp/weed-layer.tgz
      if tar -tzf /tmp/weed-layer.tgz 2>/dev/null | grep -q "^usr/bin/weed$"; then
        tar -xzf /tmp/weed-layer.tgz -C /tmp usr/bin/weed && mv /tmp/usr/bin/weed "$WEED" && rm -rf /tmp/usr
        echo "  ✓ weed ikilisi katmandan çıkarıldı" && break
      fi
    done
    rm -f /tmp/weed-layer.tgz /tmp/weed-layers.txt
    [ -x "$WEED" ] || { echo "HATA: weed bulunamadı"; return 1; }
  }

  echo "== 4/4 tamamlanıyor..."
  echo "indirme tamam: postgres+redis ($INFRA), kafka ($KAFKA_PKG), weed ($WEED)"
}

# ---------- başlatma ----------
pg_start() {
  export LD_LIBRARY_PATH=$INFRA/usr/lib/x86_64-linux-gnu:$INFRA/usr/lib
  PGBIN=$INFRA/usr/lib/postgresql/17/bin
  [ -f "$PGDATA/PG_VERSION" ] || {
    "$PGBIN/initdb" -D "$PGDATA" -U postgres -A trust -E UTF8 > /tmp/logs/pg-initdb.log 2>&1 || return 1
    echo "listen_addresses = 'localhost'" >> "$PGDATA/postgresql.conf"
    echo "unix_socket_directories = '/tmp'" >> "$PGDATA/postgresql.conf"
  }
  pgrep -f "postgres -D $PGDATA" > /dev/null && { echo "postgres zaten çalışıyor"; return 0; }
  "$PGBIN/pg_ctl" -D "$PGDATA" -l /tmp/logs/postgres.log start > /dev/null 2>&1 || { echo "HATA: postgres başlamadı (bkz. /tmp/logs/postgres.log)"; return 1; }
  sleep 2
  # 10 servis veritabanı (docker/postgres/init.sql — docker'sız eşdeğeri)
  "$PGBIN/psql" -h /tmp -U postgres -f docker/postgres/init.sql > /tmp/logs/pg-init.log 2>&1 && echo "✓ postgres: 10 DB hazır" || { echo "UYARI: init.sql (zaten açılmış olabilir)"; true; }
}

kafka_start() {
  pgrep -f "kafka.Kafka" > /dev/null && { echo "kafka zaten çalışıyor"; return 0; }
  export LOG_DIR=/tmp/logs
  # KRaft tek düğüm: zookeeper yok. log.dirs ÖNCE ayarlanmalı ki format doğru dizine gitsin.
  sed -i "s|^log.dirs=.*|log.dirs=$KAFKA_DATA|" "$KAFKA_PKG/config/kraft/server.properties"
  [ -d "$KAFKA_DATA/meta" ] || {
    CLUSTER_ID=$("$KAFKA_PKG/bin/kafka-storage.sh" random-uuid)
    "$KAFKA_PKG/bin/kafka-storage.sh" format -t "$CLUSTER_ID" -c "$KAFKA_PKG/config/kraft/server.properties" > /tmp/logs/kafka-format.log 2>&1 || return 1
  }
  nohup "$KAFKA_PKG/bin/kafka-server-start.sh" "$KAFKA_PKG/config/kraft/server.properties" > /tmp/logs/kafka.log 2>&1 &
  for i in $(seq 1 30); do sleep 2; ss -tln 2>/dev/null | grep -q ":9092 " && { echo "✓ kafka hazır (:9092, $((i*2)) sn)"; return 0; }; done
  echo "HATA: kafka açılmadı (bkz. /tmp/logs/kafka.log)" && return 1
}

weed_start() {
  pgrep -f "weed server" > /dev/null && { echo "seaweedfs zaten çalışıyor"; return 0; }
  [ -x "$WEED" ] || { echo "UYARI: weed yok — görsel senaryoları atlanır"; return 0; }
  mkdir -p /tmp/seaweed-config /tmp/seaweed-data
  [ -f /tmp/seaweed-config/s3.json ] || cat > /tmp/seaweed-config/s3.json <<'EOF'
{"identities":[{"name":"delivery-plus","credentials":[{"accessKey":"minioadmin","secretKey":"minioadmin"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
EOF
  # -volume.max: the default is 8, and every e2e run opens new volumes on both collections
  # (the private documents + the menu photos), so the server ran out and S3 answered 500s.
  nohup "$WEED" server -dir=/tmp/seaweed-data -s3 -s3.port=9000 -s3.config=/tmp/seaweed-config/s3.json -volume.max=256 > /tmp/logs/seaweed.log 2>&1 &
  for i in $(seq 1 15); do sleep 2; ss -tln 2>/dev/null | grep -q ":9000 " && break; done
  for b in delivery-plus-media delivery-plus-private; do
    echo "s3.bucket.create -name $b" | timeout 20 "$WEED" shell > /dev/null 2>&1
  done
  echo "✓ seaweedfs S3 hazır (:9000, kovalar açıldı)"
}

redis_start() {
  export LD_LIBRARY_PATH=$INFRA/usr/lib/x86_64-linux-gnu:$INFRA/usr/lib
  pgrep -x redis-server > /dev/null && { echo "redis zaten çalışıyor"; return 0; }
  nohup "$INFRA/usr/bin/redis-server" --port 6379 --protected-mode no --save '' > /tmp/logs/redis.log 2>&1 &
  sleep 2
  "$INFRA/usr/bin/redis-cli" ping 2>/dev/null | grep -q PONG && echo "✓ redis hazır (:6379)" || { echo "HATA: redis (bkz. /tmp/logs/redis.log)"; return 1; }
}

init_all() { download || return 1; }
start_all() { pg_start || return 1; redis_start || return 1; kafka_start || true; weed_start || true; }
stop_all() {
  pkill -f "kafka.Kafka" 2>/dev/null; pkill -f "weed server" 2>/dev/null; pkill -x redis-server 2>/dev/null
  [ -d "$PGDATA" ] && "$INFRA/usr/lib/postgresql/17/bin/pg_ctl" -D "$PGDATA" stop -m fast > /dev/null 2>&1
  echo "altyapı durduruldu"
}
status_all() {
  for p in "postgres -D" "redis-server" "kafka.Kafka" "weed server"; do
    pgrep -af "$p" > /dev/null && echo "✓ $p çalışıyor" || echo "✗ $p kapalı"
  done
}

case "${1:-all}" in
  download) download ;;
  init)    init_all ;;
  start)   start_all ;;
  stop)    stop_all ;;
  status)  status_all ;;
  all)     download && start_all && echo "" && status_all ;;
  *) echo "kullanım: $0 [download|init|start|stop|status|all]"; exit 1 ;;
esac
