"""
Mejora las fotos del catálogo: las amplía con IA (Real-ESRGAN), les quita el fondo (rembg) y las
deja recortadas y centradas en un lienzo cuadrado transparente, todas del mismo tamaño.

Primero procesa todo en la carpeta fotos-mejoradas/ para que lo revises (abre comparacion.html).
Solo con --subir las sube a S3 y actualiza el catálogo. Las fotos originales no se borran.

  pnpm fotos:instalar                                   # una sola vez
  pnpm fotos:mejorar -- --carpeta public/products --limite 8   # prueba con fotos locales
  pnpm fotos:mejorar -- --s3                            # todo el catálogo de S3 → fotos-mejoradas/
  pnpm fotos:mejorar -- --s3 --solo khamrah,9am-dive    # solo algunos productos (por id)
  pnpm fotos:mejorar -- --s3 --subir                    # sube lo procesado y actualiza el catálogo

Para S3 usa las variables de .env.local (S3_BUCKET, S3_PUBLIC_URL, AWS_REGION, AWS_PROFILE).
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from dataclasses import asdict, dataclass, field
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
TOOLS = ROOT / ".herramientas"
ESRGAN = TOOLS / "realesrgan" / "realesrgan-ncnn-vulkan"
OUT = ROOT / "fotos-mejoradas"
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}

CANVAS = 1200          # lado del lienzo final (px)
PADDING = 0.07         # margen alrededor del producto
LOW_RES = 300          # lado mayor del original por debajo del cual conviene una foto oficial


# --------------------------------------------------------------------------- utilidades

def slugify(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def load_env() -> None:
    """Lee .env.local sin sobrescribir variables ya definidas en la terminal."""
    path = ROOT / ".env.local"
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        m = re.match(r"^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$", line)
        if m and not line.lstrip().startswith("#"):
            os.environ.setdefault(m.group(1), m.group(2).strip().strip('"').strip("'"))


def fail(msg: str) -> None:
    print(f"\n✗ {msg}\n", file=sys.stderr)
    sys.exit(1)


@dataclass
class Item:
    name: str                       # nombre del archivo de salida (sin extensión)
    label: str                      # texto para el informe
    source: str                     # ruta local o URL de la foto original
    product_ids: list[str] = field(default_factory=list)
    is_kit: bool = False
    keep_background: bool = False
    original_size: tuple[int, int] = (0, 0)
    warnings: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------- S3

class Catalog:
    def __init__(self) -> None:
        import boto3

        self.bucket = os.environ.get("S3_BUCKET") or fail("Falta S3_BUCKET en .env.local")
        self.public = (os.environ.get("S3_PUBLIC_URL") or fail("Falta S3_PUBLIC_URL en .env.local")).rstrip("/")
        self.key = os.environ.get("S3_CATALOG_KEY") or "catalogo/catalogo.json"
        if not os.environ.get("AWS_PROFILE"):
            os.environ.pop("AWS_PROFILE", None)  # vacío = cadena estándar de credenciales
        session = boto3.Session(profile_name=os.environ.get("AWS_PROFILE") or None,
                                region_name=os.environ.get("AWS_REGION"))
        self.s3 = session.client("s3", endpoint_url=os.environ.get("AWS_ENDPOINT_URL_S3") or None)

    def read(self) -> tuple[dict, str]:
        res = self.s3.get_object(Bucket=self.bucket, Key=self.key)
        return json.loads(res["Body"].read()), res["ETag"]

    def write(self, data: dict, etag: str) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=self.key, IfMatch=etag,
                           Body=json.dumps(data, ensure_ascii=False, indent=1).encode(),
                           ContentType="application/json; charset=utf-8", CacheControl="no-store")

    def key_of(self, url: str) -> str | None:
        return url[len(self.public) + 1:] if url.startswith(self.public + "/") else None

    def fetch(self, url: str) -> bytes:
        if url.startswith("/"):
            return (ROOT / "public" / url.lstrip("/")).read_bytes()
        key = self.key_of(url) or fail(f"La foto no está en S3_PUBLIC_URL: {url}")
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def upload(self, path: Path, key: str) -> str:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=path.read_bytes(), ContentType="image/webp",
                           CacheControl="public, max-age=31536000, immutable")
        return f"{self.public}/{key}"


# --------------------------------------------------------------------------- recolectar fotos

def items_from_folder(folder: Path, only: set[str]) -> list[Item]:
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() in IMAGE_EXT)
    items = [Item(name=slugify(p.stem), label=p.stem, source=str(p)) for p in files]
    return [i for i in items if not only or any(o in i.name for o in only)]


def items_from_catalog(cat: Catalog, only: set[str]) -> list[Item]:
    data, _ = cat.read()
    by_url: dict[str, Item] = {}
    for row in data["rows"]:
        url = row.get("foto", "")
        if not url or (only and row["id"] not in only):
            continue
        if url.split("?")[0].rsplit("/", 1)[-1].startswith("hd-"):
            continue  # ya mejorada
        item = by_url.get(url)
        if not item:
            stem = Path(url.split("?")[0]).stem
            item = by_url[url] = Item(name=slugify(f"{row['id']}--{stem}"), label=row["nombre"], source=url)
        item.product_ids.append(row["id"])
        item.is_kit = item.is_kit or row.get("tipo") == "Kit"
    return list(by_url.values())


# --------------------------------------------------------------------------- procesamiento

def upscale_all(src_dir: Path, dst_dir: Path) -> None:
    if not ESRGAN.exists():
        fail("Falta Real-ESRGAN. Ejecuta: pnpm fotos:instalar")
    dst_dir.mkdir(parents=True, exist_ok=True)
    print(f"→ Ampliando {len(list(src_dir.iterdir()))} fotos con Real-ESRGAN (x4)…")
    subprocess.run([str(ESRGAN), "-i", str(src_dir), "-o", str(dst_dir), "-n", "realesrgan-x4plus",
                    "-s", "4", "-f", "png", "-m", str(ESRGAN.parent / "models")],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def drop_islands(img: Image.Image) -> tuple[Image.Image, int]:
    """Quita restos sueltos del fondo (logos, hojas…) que quedaron separados del producto."""
    import numpy as np
    from scipy import ndimage

    alpha = np.array(img.getchannel("A"))
    labels, count = ndimage.label(alpha > 40, structure=np.ones((3, 3)))
    if count <= 1:
        return img, 0
    sizes = ndimage.sum_labels(np.ones_like(alpha), labels, index=np.arange(1, count + 1))
    keep_ids = np.flatnonzero(sizes >= 0.02 * sizes.max()) + 1  # kits: varias piezas grandes se conservan
    keep = ndimage.binary_dilation(np.isin(labels, keep_ids), iterations=3)
    out = img.copy()
    out.putalpha(Image.fromarray(np.where(keep, alpha, 0).astype(np.uint8)))
    return out, count - len(keep_ids)


def finish(img: Image.Image, item: Item) -> Image.Image:
    """Recorta al producto y lo centra en un lienzo cuadrado transparente."""
    img, _ = drop_islands(img)
    alpha = img.getchannel("A")
    bbox = alpha.point(lambda a: 255 if a > 12 else 0).getbbox()
    if not bbox:
        item.warnings.append("no se detectó el producto: revisar a mano")
        bbox = (0, 0, *img.size)
    product = img.crop(bbox)

    coverage = sum(alpha.histogram()[129:]) / (img.width * img.height)
    if coverage > 0.92 and not item.keep_background:
        item.warnings.append("casi no se quitó fondo: revisar")
    elif coverage < 0.04:
        item.warnings.append("se quitó casi todo: revisar recorte")

    inner = int(CANVAS * (1 - 2 * PADDING))
    scale = inner / max(product.size)
    size = (max(1, round(product.width * scale)), max(1, round(product.height * scale)))
    product = product.resize(size, Image.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(product, ((CANVAS - size[0]) // 2, (CANVAS - size[1]) // 2), product)
    return canvas


def process(items: list[Item], cat: Catalog | None, model: str, matting: bool, keep_bg: set[str]) -> None:
    from rembg import new_session, remove

    work = OUT / ".trabajo"
    shutil.rmtree(work, ignore_errors=True)
    (work / "in").mkdir(parents=True)
    (OUT / "originales").mkdir(parents=True, exist_ok=True)

    print(f"→ Preparando {len(items)} fotos…")
    for item in items:
        raw = cat.fetch(item.source) if cat else Path(item.source).read_bytes()
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        item.original_size = img.size
        item.keep_background = any(k in item.name for k in keep_bg)
        if item.is_kit and not item.keep_background:
            item.warnings.append("kit: verifica que el recorte conserve la caja si se vende con ella (--mantener-fondo)")
        if max(img.size) < LOW_RES:
            item.warnings.append(f"original muy pequeño ({img.width}×{img.height}): conviene la foto oficial de la marca")
        img.save(work / "in" / f"{item.name}.png")
        img.save(OUT / "originales" / f"{item.name}.webp", quality=92)

    start = time.time()
    upscale_all(work / "in", work / "x4")
    print(f"  listo en {time.time() - start:.0f}s")

    print(f"→ Quitando fondos (modelo {model}, la primera vez descarga el modelo)…")
    session = new_session(model)
    for n, item in enumerate(items, 1):
        big = Image.open(work / "x4" / f"{item.name}.png").convert("RGB")
        cut = big.convert("RGBA") if item.keep_background else remove(big, session=session, alpha_matting=matting)
        finish(cut, item).save(OUT / f"{item.name}.webp", quality=90, method=6)
        print(f"  [{n}/{len(items)}] {item.label}{'  ⚠ ' + '; '.join(item.warnings) if item.warnings else ''}")

    shutil.rmtree(work, ignore_errors=True)
    (OUT / "manifiesto.json").write_text(json.dumps([asdict(i) for i in items], ensure_ascii=False, indent=1))
    write_report(items)


def write_report(items: list[Item]) -> None:
    rows = []
    for i in sorted(items, key=lambda x: (not x.warnings, x.label.lower())):
        warn = "".join(f"<li>{html.escape(w)}</li>" for w in i.warnings)
        rows.append(f"""
<figure class="{'warn' if i.warnings else ''}">
  <figcaption><strong>{html.escape(i.label)}</strong> · original {i.original_size[0]}×{i.original_size[1]} → {CANVAS}×{CANVAS}
  {f'<ul>{warn}</ul>' if warn else ''}</figcaption>
  <div class="pair">
    <img src="originales/{i.name}.webp" alt="antes">
    <img class="checker" src="{i.name}.webp" alt="después (transparente)">
    <img class="linen" src="{i.name}.webp" alt="después (como en la tienda)">
  </div>
</figure>""")
    flagged = sum(1 for i in items if i.warnings)
    (OUT / "comparacion.html").write_text(f"""<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fotos mejoradas</title>
<style>
 body{{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#fdfbf0;color:#3a2c22}}
 h1{{font-weight:500}} p{{color:#5b5b5b}}
 figure{{margin:0 0 28px;padding:16px;border:1px solid #eadfcb;border-radius:16px;background:#fff}}
 figure.warn{{border-color:#cd7f32;background:#fff8ef}}
 figcaption ul{{margin:6px 0 0;color:#9a5b1e}}
 .pair{{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px}}
 .pair img{{width:100%;aspect-ratio:1;object-fit:contain;border-radius:12px;background:#f5efe2}}
 .checker{{background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/24px 24px!important}}
 @media (max-width:640px){{.pair{{grid-template-columns:1fr}}}}
</style>
<h1>Fotos mejoradas</h1>
<p>{len(items)} fotos · {flagged} para revisar (arriba) · columnas: original · sin fondo · como se verá en la tienda</p>
{''.join(rows)}
""")
    print(f"\n✓ Revisa {OUT / 'comparacion.html'}  ({flagged} marcadas para revisar)")


# --------------------------------------------------------------------------- subir

def upload(cat: Catalog, only: set[str]) -> None:
    manifest = OUT / "manifiesto.json"
    if not manifest.exists():
        fail("No hay fotos procesadas. Ejecuta primero sin --subir.")
    items = [Item(**{**i, "original_size": tuple(i["original_size"])}) for i in json.loads(manifest.read_text())]
    items = [i for i in items if i.source.startswith(("http", "/")) and (not only or set(i.product_ids) & only)]
    if not items:
        fail("El manifiesto no tiene fotos del catálogo de S3 (¿lo generaste con --carpeta?).")

    print(f"→ Subiendo {len(items)} fotos…")
    new_url: dict[str, str] = {}
    for item in items:
        product = item.product_ids[0] if item.product_ids else "sin-id"
        # Nombre corto y solo [a-z0-9-] (el de la foto puede ser largo o tener espacios):
        # así la URL no se rompe. El hash evita choques entre fotos del mismo producto.
        short = hashlib.sha256(item.name.encode()).hexdigest()[:8]
        new_url[item.source] = cat.upload(OUT / f"{item.name}.webp",
                                          f"productos/{slugify(product)[:60]}/hd-{slugify(item.name)[:30]}-{short}.webp")

    for attempt in range(3):
        data, etag = cat.read()
        changed = 0
        for row in data["rows"]:
            if row.get("foto") in new_url:
                row["foto"] = new_url[row["foto"]]
                row["actualizado_por"] = "mejorar-fotos"
                row["actualizado"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                changed += 1
        data["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        data["updatedBy"] = "mejorar-fotos"
        try:
            cat.write(data, etag)
            print(f"✓ Catálogo actualizado: {changed} presentaciones con foto nueva.")
            print("  La tienda las muestra en máx. 5 minutos. Las fotos originales siguen en S3.")
            return
        except cat.s3.exceptions.ClientError as error:  # 412: alguien guardó en /admin entre medio
            if error.response["ResponseMetadata"]["HTTPStatusCode"] not in (409, 412):
                raise
            print("  El catálogo cambió mientras subías; reintentando…")
    fail("No se pudo actualizar el catálogo (cambia demasiado seguido). Intenta de nuevo.")


# --------------------------------------------------------------------------- main

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--carpeta", help="procesar las fotos de una carpeta local (solo para revisar)")
    source.add_argument("--s3", action="store_true", help="procesar las fotos del catálogo en S3")
    parser.add_argument("--solo", default="", help="ids de producto separados por coma")
    parser.add_argument("--limite", type=int, default=0, help="procesar solo las primeras N fotos")
    parser.add_argument("--modelo", default="birefnet-general",
                        help="modelo de rembg: birefnet-general (mejor), birefnet-general-lite (más rápido), isnet-general-use")
    parser.add_argument("--bordes-finos", action="store_true",
                        help="alpha matting: bordes más suaves en vidrio (más lento)")
    parser.add_argument("--mantener-fondo", default="",
                        help="ids (o parte del nombre) que solo se amplían, sin quitar el fondo, p. ej. kits con caja")
    parser.add_argument("--subir", action="store_true", help="subir lo procesado a S3 y actualizar el catálogo")
    args = parser.parse_args([a for a in sys.argv[1:] if a != "--"])

    load_env()
    only = {slugify(s) for s in args.solo.split(",") if s.strip()}

    if args.subir:
        if not args.s3:
            fail("--subir solo funciona con --s3")
        upload(Catalog(), only)
        return

    cat = Catalog() if args.s3 else None
    items = items_from_catalog(cat, only) if cat else items_from_folder(ROOT / args.carpeta, only)
    if args.limite:
        items = items[: args.limite]
    if not items:
        print("✓ No hay fotos por mejorar (las que empiezan por hd- ya están mejoradas).")
        return

    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    keep_bg = {slugify(s) for s in args.mantener_fondo.split(",") if s.strip()}
    process(items, cat, args.modelo, args.bordes_finos, keep_bg)


if __name__ == "__main__":
    main()
