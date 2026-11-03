#!/usr/bin/env bash
# Dumps the production PostgreSQL database, verifies the dump, uploads it to an rclone crypt remote and prunes old
# backups.
#
# Usage: backup_postgres.sh [env_file]
#   env_file: path to the backup configuration (default: backup.env next to this script)
#
# Exit codes: 0 on success; non-zero when configuration is missing, RCLONE_REMOTE is not a crypt remote,
# the dump or its verification fails, or the upload fails.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${1:-${SCRIPT_DIR}/backup.env}"

log() {
    # Prints a timestamped log line to stdout.
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
}

fail() {
    # Prints a timestamped error line to stderr and exits with status 1.
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $*" >&2
    exit 1
}

[[ -f "${ENV_FILE}" ]] || fail "Backup env file not found: ${ENV_FILE}"
# shellcheck source=/dev/null
source "${ENV_FILE}"

: "${POSTGRES_CONTAINER:?POSTGRES_CONTAINER is required}"
: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${BACKUP_DIR:?BACKUP_DIR is required}"
: "${LOCAL_RETENTION_DAYS:?LOCAL_RETENTION_DAYS is required}"
: "${RCLONE_REMOTE:?RCLONE_REMOTE is required}"
: "${REMOTE_RETENTION_DAYS:?REMOTE_RETENTION_DAYS is required}"

command -v docker >/dev/null || fail "docker is not installed."
command -v rclone >/dev/null || fail "rclone is not installed."

RCLONE_REMOTE_NAME="${RCLONE_REMOTE%%:*}"
RCLONE_REMOTE_TYPE="$(rclone listremotes --long | awk -v name="${RCLONE_REMOTE_NAME}:" '$1 == name { print $2 }')" \
    || fail "Cannot list rclone remotes."
[[ -n "${RCLONE_REMOTE_TYPE}" ]] || fail "rclone remote '${RCLONE_REMOTE_NAME}' is not configured."
[[ "${RCLONE_REMOTE_TYPE}" == "crypt" ]] \
    || fail "rclone remote '${RCLONE_REMOTE_NAME}' has type '${RCLONE_REMOTE_TYPE}'; a crypt remote is required."

mkdir -p "${BACKUP_DIR}"
exec 9>"${BACKUP_DIR}/.backup.lock"
flock -n 9 || fail "Another backup is already running."

FILE_PREFIX="engbattle_${POSTGRES_DB}_"
TIMESTAMP="$(date '+%Y%m%d_%H%M%S')"
DUMP_FILE="${BACKUP_DIR}/${FILE_PREFIX}${TIMESTAMP}.dump"
TMP_FILE="${DUMP_FILE}.partial"
trap 'rm -f "${TMP_FILE}"' EXIT

log "Dumping database '${POSTGRES_DB}' from container '${POSTGRES_CONTAINER}'..."
docker exec "${POSTGRES_CONTAINER}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --format=custom --compress=9 \
    > "${TMP_FILE}" || fail "pg_dump failed."
[[ -s "${TMP_FILE}" ]] || fail "pg_dump produced an empty file."

log "Verifying dump..."
docker exec -i "${POSTGRES_CONTAINER}" pg_restore --list < "${TMP_FILE}" > /dev/null || fail "Dump verification failed."
mv "${TMP_FILE}" "${DUMP_FILE}"
log "Dump saved: ${DUMP_FILE} ($(du -h "${DUMP_FILE}" | cut -f1))"

log "Uploading to ${RCLONE_REMOTE}..."
rclone copy "${DUMP_FILE}" "${RCLONE_REMOTE}" || fail "Upload to ${RCLONE_REMOTE} failed; the dump is kept locally."
log "Upload completed."

log "Removing local backups older than ${LOCAL_RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -maxdepth 1 -type f -name "${FILE_PREFIX}*.dump" -mtime "+${LOCAL_RETENTION_DAYS}" -print -delete

log "Removing remote backups older than ${REMOTE_RETENTION_DAYS} days..."
rclone delete "${RCLONE_REMOTE}" --min-age "${REMOTE_RETENTION_DAYS}d" --include "${FILE_PREFIX}*.dump" \
    || fail "Remote cleanup failed; the new backup was uploaded."

log "Backup finished."
