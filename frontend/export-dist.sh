#!/bin/sh
set -e

# Create destination output directory if not present
mkdir -p /dist_output

# Synchronize build assets to mounted destination directory
cp -a /app/dist/. /dist_output/

# Forward to optional trailing command if supplied
if [ "$#" -gt 0 ]; then
    exec "$@"
fi

