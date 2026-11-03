#!/usr/bin/env bash
# Builds the frontend locally and publishes it to the VPS over SSH (key authentication), swapping the served
# dist directory in one step and keeping the previous build for rollback.
#
# Usage:
#   deploy_frontend.sh [--rollback] [env_file]
#     --rollback: restore the previous build on the VPS instead of deploying
#     env_file:   deploy configuration (default: deploy.env next to this script)
#
# Exit codes: 0 on success; non-zero when configuration is missing, SSH key authentication fails, the build fails,
# the upload fails, or no previous build exists for a rollback.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$(cd "${SCRIPT_DIR}/../frontend" && pwd)"

MODE="deploy"
if [[ "${1:-}" == "--rollback" ]]; then
    MODE="rollback"
    shift
fi
ENV_FILE="${1:-${SCRIPT_DIR}/deploy.env}"

log() {
    # Prints a timestamped log line to stdout.
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
}

fail() {
    # Prints a timestamped error line to stderr and exits with status 1.
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $*" >&2
    exit 1
}

[[ -f "${ENV_FILE}" ]] || fail "Deploy env file not found: ${ENV_FILE}"
# shellcheck source=/dev/null
source "${ENV_FILE}"

: "${VPS_HOST:?VPS_HOST is required}"
: "${VPS_USER:?VPS_USER is required}"
: "${VPS_PORT:?VPS_PORT is required}"
: "${REMOTE_DIST_DIR:?REMOTE_DIST_DIR is required}"
: "${VITE_API_URL:?VITE_API_URL is required}"

REMOTE_NEW_DIR="${REMOTE_DIST_DIR}.new"
REMOTE_PREV_DIR="${REMOTE_DIST_DIR}.prev"
SSH_OPTS=(-p "${VPS_PORT}" -o BatchMode=yes -o ConnectTimeout=10)
TARGET="${VPS_USER}@${VPS_HOST}"

remote() {
    # Runs a command on the VPS over SSH.
    ssh "${SSH_OPTS[@]}" "${TARGET}" "$@"
}

command -v ssh >/dev/null || fail "ssh is not installed."
remote true || fail "SSH key authentication to ${TARGET} failed. Run: ssh-copy-id -p ${VPS_PORT} ${TARGET}"

if [[ "${MODE}" == "rollback" ]]; then
    log "Rolling back ${REMOTE_DIST_DIR} to the previous build..."
    remote "set -e
        [ -d '${REMOTE_PREV_DIR}' ] || { echo 'No previous build at ${REMOTE_PREV_DIR}' >&2; exit 1; }
        rm -rf '${REMOTE_NEW_DIR}'
        mv '${REMOTE_DIST_DIR}' '${REMOTE_NEW_DIR}'
        mv '${REMOTE_PREV_DIR}' '${REMOTE_DIST_DIR}'
        mv '${REMOTE_NEW_DIR}' '${REMOTE_PREV_DIR}'" || fail "Rollback failed."
    log "Rollback finished. The rolled-back build is kept at ${REMOTE_PREV_DIR}."
    exit 0
fi

command -v npm >/dev/null || fail "npm is not installed."
command -v rsync >/dev/null || fail "rsync is not installed locally."
remote "command -v rsync >/dev/null" || fail "rsync is not installed on the VPS (sudo apt install rsync)."

log "Installing dependencies..."
(cd "${FRONTEND_DIR}" && npm ci) || fail "npm ci failed."

log "Building frontend with VITE_API_URL=${VITE_API_URL}..."
(cd "${FRONTEND_DIR}" && VITE_API_URL="${VITE_API_URL}" npm run build) || fail "Frontend build failed."
[[ -f "${FRONTEND_DIR}/dist/index.html" ]] || fail "Build output has no index.html."

log "Uploading build to ${TARGET}:${REMOTE_NEW_DIR}..."
remote "mkdir -p '${REMOTE_NEW_DIR}'" || fail "Cannot create ${REMOTE_NEW_DIR} on the VPS."
rsync -az --delete -e "ssh ${SSH_OPTS[*]}" "${FRONTEND_DIR}/dist/" "${TARGET}:${REMOTE_NEW_DIR}/" \
    || fail "Upload failed; the served build is unchanged."

log "Switching ${REMOTE_DIST_DIR} to the new build..."
remote "set -e
    rm -rf '${REMOTE_PREV_DIR}'
    if [ -d '${REMOTE_DIST_DIR}' ]; then mv '${REMOTE_DIST_DIR}' '${REMOTE_PREV_DIR}'; fi
    mv '${REMOTE_NEW_DIR}' '${REMOTE_DIST_DIR}'" || fail "Switching builds failed."

log "Deploy finished. Previous build kept at ${REMOTE_PREV_DIR} (restore with --rollback)."
