#!/usr/bin/env bash
# Installs the local photo tools in .herramientas/ (ignored by git):
#   - Python 3.12 environment with rembg (background removal), Pillow and boto3
#   - Real-ESRGAN ncnn (AI upscaling, runs on the Mac GPU)
# Usage: pnpm fotos:instalar
set -euo pipefail
cd "$(dirname "$0")/../.."
DIR=.herramientas
mkdir -p "$DIR"

if [ ! -x "$DIR/venv/bin/python" ]; then
  echo "→ Creando entorno de Python…"
  if command -v uv >/dev/null; then
    uv venv --python 3.12 "$DIR/venv"
  else
    python3.12 -m venv "$DIR/venv"
  fi
fi
echo "→ Instalando rembg, Pillow y boto3…"
if command -v uv >/dev/null; then
  VIRTUAL_ENV="$DIR/venv" uv pip install --quiet "rembg[cpu]==2.0.*" "pillow>=11" "boto3>=1.35"
else
  "$DIR/venv/bin/pip" install --quiet "rembg[cpu]==2.0.*" "pillow>=11" "boto3>=1.35"
fi

ESRGAN_URL="https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip"
if [ ! -x "$DIR/realesrgan/realesrgan-ncnn-vulkan" ]; then
  echo "→ Descargando Real-ESRGAN…"
  curl -fsSL "$ESRGAN_URL" -o "$DIR/realesrgan.zip"
  mkdir -p "$DIR/realesrgan"
  unzip -q -o "$DIR/realesrgan.zip" -d "$DIR/realesrgan"
  rm "$DIR/realesrgan.zip"
  chmod +x "$DIR/realesrgan/realesrgan-ncnn-vulkan"
  xattr -dr com.apple.quarantine "$DIR/realesrgan" 2>/dev/null || true
fi
echo "✓ Herramientas listas en $DIR"
