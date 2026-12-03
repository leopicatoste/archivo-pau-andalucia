#!/usr/bin/env sh
# Arranca la web en http://localhost:8000. En Windows: python serve.py
cd "$(dirname "$0")" || exit 1
exec python3 serve.py "$@"
