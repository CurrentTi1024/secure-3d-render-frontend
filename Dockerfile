ARG NODE_IMAGE=node:24-bookworm-slim
ARG NGINX_IMAGE=nginx:1.28-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG WORKSHOP_BASE_PATH=/
ENV WORKSHOP_BASE_PATH=${WORKSHOP_BASE_PATH}
RUN npm run build && node --experimental-strip-types scripts/build-gateway.mjs

FROM ${NGINX_IMAGE}
ARG WORKSHOP_BASE_PATH=/
ENV WORKSHOP_BASE_PATH=${WORKSHOP_BASE_PATH} \
    WORKSHOP_FIXTURE_MODE=0 \
    WORKSHOP_IMAGE_CA_FILE=/etc/ssl/certs/ca-certificates.crt
RUN rm -f /usr/share/nginx/html/index.html /usr/share/nginx/html/50x.html && \
    printf '%s\n' "${WORKSHOP_BASE_PATH}" > /etc/workshop-base-path
COPY --from=build /app/dist/ /usr/share/nginx/html${WORKSHOP_BASE_PATH}
COPY deploy/workshop.conf.template /etc/nginx/workshop.conf.template
COPY --from=build /app/deploy/generated-workshop-fixture.conf /etc/nginx/workshop-fixture.conf.template
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY deploy/start-workshop.sh /usr/local/bin/start-workshop
RUN sed -i 's/\r$//' /usr/local/bin/start-workshop && chmod 755 /usr/local/bin/start-workshop
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/__workshop_health || exit 1
ENTRYPOINT ["/usr/local/bin/start-workshop"]
