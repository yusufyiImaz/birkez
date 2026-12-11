# birkez'i kendi sunucunda çalıştırmak için.
# Cloudflare'in açık kaynak çalışma ortamı (workerd) ile aynı Worker kodunu çalıştırır;
# veritabanı /data klasöründeki yerel bir SQLite (D1) dosyasıdır.
#
#   docker build -t birkez .
#   docker run -d -p 8787:8787 -v birkez-data:/data birkez
#
# Not: tarayıcılar şifreleme API'sini sadece HTTPS'te (ya da localhost'ta) açar.
# Sunucuda kullanırken önüne HTTPS veren bir ters vekil koy (örnek: docker-compose.yml, Caddy).

# workerd glibc istiyor: Alpine değil, Debian tabanlı imaj
FROM node:22-bookworm-slim

ENV CI=true \
    WRANGLER_SEND_METRICS=false \
    PORT=8787

WORKDIR /app
RUN chown node:node /app && mkdir /data && chown node:node /data
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force

COPY --chown=node:node wrangler.jsonc ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node docker/entrypoint.sh ./docker/entrypoint.sh

VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

ENTRYPOINT ["sh", "docker/entrypoint.sh"]
