// S3 storage for the catalog: product photos under `productos/` and the catalog data in a
// private JSON object. Credentials: on Vercel, the IAM role in AWS_ROLE_ARN through OIDC
// (no keys); elsewhere, the standard AWS chain (SSO profile, keys, or an attached role).
// See README → "Credenciales de AWS sin llaves".
import "server-only";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { awsClientConfig } from "./aws";
import type { StoredCatalog } from "./catalog-rows";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const bucket = () => process.env.S3_BUCKET ?? "";
const catalogKey = () => process.env.S3_CATALOG_KEY || "catalogo/catalogo.json";

/** True when the bucket and the public image URL are configured. */
export const s3Enabled = () => Boolean(process.env.S3_BUCKET && process.env.S3_PUBLIC_URL);

/** Public (CloudFront or bucket) URL of an object key. */
export const publicUrl = (key: string) => `${(process.env.S3_PUBLIC_URL ?? "").replace(/\/+$/, "")}/${key}`;

let client: S3Client | undefined;
// S3-compatible services (Cloudflare R2, MinIO…): set AWS_ENDPOINT_URL_S3 and, if needed, S3_FORCE_PATH_STYLE=true.
const s3 = () =>
  (client ??= new S3Client({
    ...awsClientConfig("vitalquimia-tienda"),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  }));

export class CatalogConflictError extends Error {}

/** Reads the catalog JSON. Returns null if it has not been created yet (run the migration). */
export async function readCatalog(): Promise<{ data: StoredCatalog; etag: string } | null> {
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: catalogKey() }));
    const text = (await res.Body?.transformToString()) ?? "";
    return { data: JSON.parse(text) as StoredCatalog, etag: res.ETag ?? "" };
  } catch (error) {
    if (error instanceof S3ServiceException && error.name === "NoSuchKey") return null;
    throw error;
  }
}

/**
 * Writes the catalog JSON only if nobody changed it since `etag` was read
 * (or only if it does not exist yet when `etag` is null). Throws CatalogConflictError otherwise.
 */
export async function writeCatalog(data: StoredCatalog, etag: string | null) {
  try {
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: catalogKey(),
        Body: JSON.stringify(data, null, 1),
        ContentType: "application/json; charset=utf-8",
        CacheControl: "no-store",
        ...(etag ? { IfMatch: etag } : { IfNoneMatch: "*" }),
      }),
    );
  } catch (error) {
    const status = error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
    if (status === 412 || status === 409) throw new CatalogConflictError("El catálogo cambió mientras guardabas.");
    throw error;
  }
}

/** Short-lived form upload that lets the browser send one image straight to S3. */
export async function presignImageUpload(key: string, contentType: string) {
  return createPresignedPost(s3(), {
    Bucket: bucket(),
    Key: key,
    Expires: 300,
    Fields: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    Conditions: [["content-length-range", 1, MAX_IMAGE_BYTES]],
  });
}

/** True si el objeto ya existe (requiere s3:GetObject sobre la llave). */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return true;
  } catch (error) {
    if (error instanceof S3ServiceException && (error.name === "NotFound" || error.$metadata.httpStatusCode === 404)) return false;
    throw error;
  }
}

/** Sube un archivo público bajo `productos/` (lo sirve CloudFront). Devuelve su URL pública. */
export async function putPublicFile(key: string, body: Uint8Array, contentType: string) {
  if (!key.startsWith("productos/")) throw new Error("Solo se pueden subir archivos bajo productos/.");
  await s3().send(
    new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType, CacheControl: "public, max-age=31536000, immutable" }),
  );
  return publicUrl(key);
}
