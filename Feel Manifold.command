#!/bin/zsh
set -eu
cd -- "${0:A:h}"
out="$(mktemp -d "${TMPDIR:-/tmp}/manifold-field.XXXXXXXX")"
trap 'rm -rf -- "$out"' EXIT
echo "Opening the local tactile field. Press P to practice, A for a spoken summary and Q to leave."
/usr/bin/swiftc -O -module-cache-path "$out/cache" native/Field.swift -o "$out/Field"
"$out/Field" "$@"
