#!/bin/bash
# @raycast.schemaVersion 1
# @raycast.title Paseo Attention
# @raycast.mode compact
# @raycast.packageName Paseo
# @raycast.icon 🔔
# @raycast.description Count pending permissions, errors and running agents on the local Paseo daemon.

exec /bin/bash "$(/usr/bin/dirname "$0")/lib/run" attention "$@"
