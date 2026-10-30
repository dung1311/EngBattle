#!/bin/sh
set -e

# Wait for PostgreSQL host and port to be reachable
python3 - <<'EOF'
import os
import sys
import time
import socket

host = os.getenv("POSTGRES_HOST", "localhost")
port = int(os.getenv("POSTGRES_PORT", "5432"))
timeout = 30
start_time = time.time()

while time.time() - start_time < timeout:
    try:
        with socket.create_connection((host, port), timeout=2):
            print(f"Database port {host}:{port} is reachable.")
            sys.exit(0)
    except (socket.error, OSError):
        print(f"Waiting for database at {host}:{port}...")
        time.sleep(1)

print(f"Timed out after {timeout} seconds waiting for {host}:{port}.")
sys.exit(1)
EOF

# Apply pending database schema migrations
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    alembic upgrade head
fi

# Execute the primary container command
exec "$@"

