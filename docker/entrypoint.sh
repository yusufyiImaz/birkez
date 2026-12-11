#!/bin/sh
# Docker imajının başlangıç betiği: veritabanı tablolarını hazırlar, saatlik temizliği
# başlatır ve Worker'ı workerd ile çalıştırır.
set -e

WRANGLER="node node_modules/wrangler/bin/wrangler.js"

# Tabloları oluştur / güncelle (zaten uygulanmış migration'lar atlanır)
$WRANGLER d1 migrations apply birkez --local --persist-to /data

# Saatte bir süresi dolmuş notları sil. Cloudflare'de bunu cron yapar; burada
# Worker'ın aynı `scheduled` işleyicisini kendimiz tetikliyoruz.
(
  while sleep 3600; do
    node -e "fetch('http://127.0.0.1:${PORT}/__scheduled?cron=0+*+*+*+*').catch(() => {})"
  done
) &

exec $WRANGLER dev \
  --ip 0.0.0.0 \
  --port "${PORT}" \
  --persist-to /data \
  --test-scheduled \
  --show-interactive-dev-session=false
