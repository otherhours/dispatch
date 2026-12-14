#!/bin/bash
# @raycast.schemaVersion 1
# @raycast.title Copy Paseo Review
# @raycast.mode compact
# @raycast.packageName Paseo
# @raycast.icon 📋
# @raycast.argument1 {"type":"text","placeholder":"Project alias"}
# @raycast.description Copy a read-only review draft for committed changes in a trusted checkout.

exec /bin/bash "$(/usr/bin/dirname "$0")/lib/run" review "$@"
