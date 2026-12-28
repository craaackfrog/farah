#!/bin/sh
# Builds farah.exe, whose name never changes because the app looks for it to update itself, and farah.[version].mcpb into the given folder: windows/pack.sh dist
# On Linux it needs mingw-w64 and: rustup target add x86_64-pc-windows-gnu
set -e
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$(dirname "$0")"
version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
cargo build --release --target x86_64-pc-windows-gnu
exe=target/x86_64-pc-windows-gnu/release/farah.exe
bundle=$(mktemp -d)
mkdir "$bundle/server"
cp "$exe" "$bundle/server/farah.exe"
cp ../art/icon.png "$bundle/icon.png"
sed "s/{{VERSION}}/$version/" mcpb/manifest.json > "$bundle/manifest.json"
npx --yes @anthropic-ai/mcpb pack "$bundle" "$out/farah.$version.mcpb"
cp "$exe" "$out/farah.exe"
rm -r "$bundle"
