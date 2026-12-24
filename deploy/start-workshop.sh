#!/bin/sh
set -eu
fail() { printf '%s\n' "$1" >&2; exit 1; }
validate_origin() {
    value="$1"
    key="$2"
    # Origins only: no paths, credentials, queries, line breaks or nginx syntax.
    case "$value" in
        *[!A-Za-z0-9.:/_-]*) fail "Invalid $key" ;;
    esac
    printf '%s\n' "$value" | grep -Eq '^https?://[A-Za-z0-9][A-Za-z0-9._-]*(:[0-9]{1,5})?$' || fail "Invalid or missing $key"
    authority="${value#*://}"
    case "$authority" in
        *:*)
            port="${authority##*:}"
            test "$port" -ge 1 && test "$port" -le 65535 || fail "Invalid port in $key"
            ;;
    esac
}
validate_origin "${WORKSHOP_API_ORIGIN:-}" WORKSHOP_API_ORIGIN
validate_origin "${WORKSHOP_IMAGE_ORIGIN:-}" WORKSHOP_IMAGE_ORIGIN
validate_origin "${WORKSHOP_PUBLIC_ORIGIN:-}" WORKSHOP_PUBLIC_ORIGIN
case "${WORKSHOP_FIXTURE_MODE:-0}" in
    0) fixture=false ;;
    1) fixture=true ;;
    *) fail "WORKSHOP_FIXTURE_MODE must be 0 or 1" ;;
esac
# Standalone exposure is never authorization to call a real provider's A routes.
# A trusted gateway injects this secret after official session/ACL validation.
if [ "$fixture" = true ]; then
    test "$WORKSHOP_IMAGE_ORIGIN" = "http://image-fixture:8080" || fail "Fixture mode requires the isolated image-fixture service"
    test "$WORKSHOP_API_ORIGIN" = "http://api:8000" || fail "Fixture mode requires the isolated API service"
    WORKSHOP_IMAGE_GATE_RULE="default 0;"
elif [ -n "${WORKSHOP_GATEWAY_SHARED_SECRET:-}" ]; then
    key="$WORKSHOP_GATEWAY_SHARED_SECRET"
    case "$key" in *[!A-Za-z0-9_-]*) fail "Invalid gateway shared secret" ;; esac
    test "${#key}" -ge 32 && test "${#key}" -le 128 || fail "Invalid gateway shared secret length"
    WORKSHOP_IMAGE_GATE_RULE="default 1; ~^${key}$ 0;"
    unset key
else
    WORKSHOP_IMAGE_GATE_RULE="default 1;"
fi
case "${WORKSHOP_IMAGE_CA_FILE:-}" in
    /*) ;;
    *) fail "WORKSHOP_IMAGE_CA_FILE must be an absolute readable file" ;;
esac
case "$WORKSHOP_IMAGE_CA_FILE" in
    *[!A-Za-z0-9/._-]*) fail "Invalid WORKSHOP_IMAGE_CA_FILE" ;;
esac
test -r "$WORKSHOP_IMAGE_CA_FILE" || fail "WORKSHOP_IMAGE_CA_FILE is not readable"
test "$(cat /etc/workshop-base-path)" = "$WORKSHOP_BASE_PATH" || fail "WORKSHOP_BASE_PATH differs from frontend build argument"
if [ "$WORKSHOP_BASE_PATH" = "/" ]; then
    WORKSHOP_OUTSIDE_LOCATION=""
else
    WORKSHOP_OUTSIDE_LOCATION="location / { return 404; }"
fi
export WORKSHOP_IMAGE_GATE_RULE WORKSHOP_OUTSIDE_LOCATION WORKSHOP_API_ORIGIN WORKSHOP_IMAGE_ORIGIN WORKSHOP_PUBLIC_ORIGIN WORKSHOP_IMAGE_CA_FILE WORKSHOP_BASE_PATH
mkdir -p /tmp/nginx/client-body /tmp/nginx/proxy /tmp/nginx/fastcgi /tmp/nginx/uwsgi /tmp/nginx/scgi
# This file only advertises a synthetic test UI mode, NEVER a token or secret.
printf 'window.workshopDeployment = Object.freeze({ fixtureMode: %s });\n' "$fixture" > /tmp/workshop-runtime.js
envsubst '${WORKSHOP_API_ORIGIN} ${WORKSHOP_IMAGE_ORIGIN} ${WORKSHOP_PUBLIC_ORIGIN} ${WORKSHOP_IMAGE_CA_FILE} ${WORKSHOP_BASE_PATH} ${WORKSHOP_OUTSIDE_LOCATION} ${WORKSHOP_IMAGE_GATE_RULE}' < /etc/nginx/workshop.conf.template > /tmp/workshop.conf
nginx -t
exec nginx -g 'daemon off;'
