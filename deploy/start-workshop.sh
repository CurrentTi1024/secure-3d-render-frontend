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
# Prompt Check: fail startup if a downstream hop would terminate before the API.
validate_seconds() {
    case "$1" in ''|0*|*[!0-9]*) fail "Invalid $2" ;; esac
    test "${#1}" -le 4 && test "$1" -ge 1 && test "$1" -le "$3" || fail "Invalid $2"
}
WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS="${WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS:-300}"
validate_seconds "$WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS" WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS 900
WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS="${WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS:-$((WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS + 60))}"
validate_seconds "$WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS" WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS 1200
WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS="${WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS:-$((WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS + 30))}"
validate_seconds "$WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS" WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS 1500
test "$WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS" -ge "$((WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS + 30))" || fail "Prompt Check Gateway timeout needs at least 30 seconds of API headroom"
test "$WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS" -ge "$((WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS + 15))" || fail "Prompt Check frontend timeout needs at least 15 seconds of Gateway headroom"
export WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS
# Image2CAD interactive processing budget: provider 120s, browser +45s.
# The local fixture gateway also serves upload/preview; preserve their 180s.
IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS="${IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS:-120}"
IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS="${IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS:-120}"
validate_seconds "$IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS" IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS 900
validate_seconds "$IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS" IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS 900
IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS="${IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS:-10}"
validate_seconds "$IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS" IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS 30
WORKSHOP_IMAGE_GATEWAY_TIMEOUT_SECONDS=180
for seconds in "$IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS" "$IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS"; do
    candidate=$((seconds + 35))
    if [ "$candidate" -gt "$WORKSHOP_IMAGE_GATEWAY_TIMEOUT_SECONDS" ]; then
        WORKSHOP_IMAGE_GATEWAY_TIMEOUT_SECONDS="$candidate"
    fi
done
export WORKSHOP_IMAGE_GATEWAY_TIMEOUT_SECONDS

# Public browser media key only; unrelated to private provider/worker credentials.
WORKSHOP_ENV="${WORKSHOP_ENV:-production}"
case "$WORKSHOP_ENV" in development|production) ;; *) fail "Invalid WORKSHOP_ENV" ;; esac
browser_key="${IMAGE_CAD_BROWSER_API_KEY:-}"
case "$browser_key" in ''|*[!A-Za-z0-9_-]*) fail "Invalid IMAGE_CAD_BROWSER_API_KEY" ;; esac
if [ "$WORKSHOP_ENV" = development ] && [ "$browser_key" = test-browser ]; then
    :
else
    test "${#browser_key}" -ge 32 && test "${#browser_key}" -le 512 || fail "Invalid IMAGE_CAD_BROWSER_API_KEY length"
fi
case "${WORKSHOP_FIXTURE_MODE:-0}" in
    0) fixture=false ;;
    1) fixture=true ;;
    *) fail "WORKSHOP_FIXTURE_MODE must be 0 or 1" ;;
esac
# Only an explicitly isolated synthetic Compose deployment has a Web API relay.
template=/etc/nginx/workshop.conf.template
if [ "$fixture" = true ]; then
    test "$WORKSHOP_ENV" = development || fail "Fixture mode requires WORKSHOP_ENV=development"
    test "${WORKSHOP_IMAGE_ORIGIN:-}" = "http://image-fixture:8080" || fail "Fixture mode requires the isolated image-fixture service"
    test "${WORKSHOP_API_ORIGIN:-}" = "http://api:8000" || fail "Fixture mode requires the isolated API service"
    validate_origin "${WORKSHOP_PUBLIC_ORIGIN:-}" WORKSHOP_PUBLIC_ORIGIN
    test "$browser_key" = test-browser || fail "Fixture mode requires test-browser"
    case "${WORKSHOP_IMAGE_CA_FILE:-}" in
        /*) ;;
        *) fail "WORKSHOP_IMAGE_CA_FILE must be an absolute readable file" ;;
    esac
    case "$WORKSHOP_IMAGE_CA_FILE" in
        *[!A-Za-z0-9/._-]*) fail "Invalid WORKSHOP_IMAGE_CA_FILE" ;;
    esac
    test -r "$WORKSHOP_IMAGE_CA_FILE" || fail "WORKSHOP_IMAGE_CA_FILE is not readable"
    template=/etc/nginx/workshop-fixture.conf.template
fi
test "$(cat /etc/workshop-base-path)" = "$WORKSHOP_BASE_PATH" || fail "WORKSHOP_BASE_PATH differs from frontend build argument"
if [ "$WORKSHOP_BASE_PATH" = "/" ]; then
    WORKSHOP_OUTSIDE_LOCATION=""
else
    WORKSHOP_OUTSIDE_LOCATION="location / { return 404; }"
fi
export WORKSHOP_OUTSIDE_LOCATION WORKSHOP_API_ORIGIN WORKSHOP_IMAGE_ORIGIN WORKSHOP_PUBLIC_ORIGIN WORKSHOP_IMAGE_CA_FILE WORKSHOP_BASE_PATH
umask 077
mkdir -p /tmp/nginx/client-body /tmp/nginx/proxy /tmp/nginx/fastcgi /tmp/nginx/uwsgi /tmp/nginx/scgi
# Display-only response-header mappings from the official OAuth proxy.
WORKSHOP_USER_NT_HEADER="${WORKSHOP_USER_NT_HEADER:-X-User-NT}"
WORKSHOP_USER_NAME_HEADER="${WORKSHOP_USER_NAME_HEADER:-X-User-Name}"
WORKSHOP_USER_ID_HEADER="${WORKSHOP_USER_ID_HEADER:-X-User-ID}"
WORKSHOP_USER_DEPARTMENT_HEADER="${WORKSHOP_USER_DEPARTMENT_HEADER:-X-User-Department}"
for header in "$WORKSHOP_USER_NT_HEADER" "$WORKSHOP_USER_NAME_HEADER" "$WORKSHOP_USER_ID_HEADER" "$WORKSHOP_USER_DEPARTMENT_HEADER"; do
    printf '%s' "$header" | grep -Eq '^[A-Za-z][A-Za-z0-9-]{0,79}$' || fail "Invalid Workshop user header mapping"
    if printf '%s' "$header" | grep -Eqi 'authorization|token|secret|password|cookie|api-key'; then fail "Sensitive Workshop user header mapping prohibited"; fi
done
# The browser media key is intentionally public, never a private key or user bearer.
printf 'window.workshopDeployment = Object.freeze({ fixtureMode: %s, promptCheckTimeoutSeconds: %s, imageCadSegmentProcessingSeconds: %s, imageCadPropagateProcessingSeconds: %s, imageCadInteractiveRetryBaseSeconds: %s, imageCadBrowserApiKey: "%s", development: %s, identityHeaders: { nt: "%s", name: "%s", id: "%s", department: "%s" } });\n' "$fixture" "$WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS" "$IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS" "$IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS" "$IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS" "$browser_key" "$([ "$WORKSHOP_ENV" = development ] && printf true || printf false)" "$WORKSHOP_USER_NT_HEADER" "$WORKSHOP_USER_NAME_HEADER" "$WORKSHOP_USER_ID_HEADER" "$WORKSHOP_USER_DEPARTMENT_HEADER" > /tmp/workshop-runtime.js
unset browser_key
envsubst '${WORKSHOP_API_ORIGIN} ${WORKSHOP_IMAGE_ORIGIN} ${WORKSHOP_PUBLIC_ORIGIN} ${WORKSHOP_IMAGE_CA_FILE} ${WORKSHOP_BASE_PATH} ${WORKSHOP_OUTSIDE_LOCATION} ${WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS} ${WORKSHOP_IMAGE_GATEWAY_TIMEOUT_SECONDS}' < "$template" > /tmp/workshop.conf
nginx -t
exec nginx -g 'daemon off;'
