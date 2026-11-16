import { AwsClient } from "aws4fetch";

/**
 * Object storage for uploaded pictures (Cloudflare R2, through its
 * S3-compatible API). Optional: without it the app works, minus uploads.
 */
export type StorageConfig = {
	endpoint: string;
	bucket: string;
	/** Public base URL the bucket is served from. */
	publicUrl: string;
	accessKeyId: string;
	secretAccessKey: string;
};

export type StorageEnv = {
	R2_ACCOUNT_ID?: string;
	R2_ACCESS_KEY_ID?: string;
	R2_SECRET_ACCESS_KEY?: string;
	R2_BUCKET?: string;
	R2_PUBLIC_BASE_URL?: string;
};

/**
 * Reads the storage settings off the environment object. Like
 * `createMailConfig`, it takes the whole object so that non-secret values
 * are resolved when the server starts and not baked in at build time.
 */
export function createStorageConfig(env: StorageEnv): StorageConfig | null {
	const {
		R2_ACCOUNT_ID,
		R2_ACCESS_KEY_ID,
		R2_SECRET_ACCESS_KEY,
		R2_BUCKET,
		R2_PUBLIC_BASE_URL,
	} = env;
	if (
		!R2_ACCOUNT_ID ||
		!R2_ACCESS_KEY_ID ||
		!R2_SECRET_ACCESS_KEY ||
		!R2_BUCKET ||
		!R2_PUBLIC_BASE_URL
	) {
		return null;
	}
	return {
		endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
		bucket: R2_BUCKET,
		publicUrl: R2_PUBLIC_BASE_URL.replace(/\/+$/, ""),
		accessKeyId: R2_ACCESS_KEY_ID,
		secretAccessKey: R2_SECRET_ACCESS_KEY,
	};
}

const client = (config: StorageConfig) =>
	new AwsClient({
		accessKeyId: config.accessKeyId,
		secretAccessKey: config.secretAccessKey,
		service: "s3",
		region: "auto",
	});

const objectUrl = (config: StorageConfig, key: string) =>
	`${config.endpoint}/${config.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

/** Stores an object and returns the public URL it is served from. */
export async function putObject(
	config: StorageConfig,
	key: string,
	body: Uint8Array,
	contentType: string,
): Promise<string> {
	// Sign first, then send the bytes with a plain fetch. Handing fetch a
	// ready-made Request turns the body into a stream of unknown length, which
	// storage rejects (411); raw bytes carry their length.
	const signed = await client(config).sign(objectUrl(config, key), {
		method: "PUT",
		headers: {
			"content-type": contentType,
			// Keys are random and never reused, so a stored object never changes.
			"cache-control": "public, max-age=31536000, immutable",
		},
	});
	const response = await fetch(signed.url, {
		method: "PUT",
		headers: signed.headers,
		body,
		cache: "no-store",
	});
	if (!response.ok) {
		throw new Error(`Storage refused the upload (${response.status})`);
	}
	return `${config.publicUrl}/${key}`;
}

/** Removes an object this app stored, given its public URL. Ignores anything else. */
export async function deleteObjectByUrl(
	config: StorageConfig,
	url: string | null | undefined,
) {
	if (!url?.startsWith(`${config.publicUrl}/`)) return;
	const key = url.slice(config.publicUrl.length + 1);
	await client(config)
		.fetch(objectUrl(config, key), { method: "DELETE" })
		.catch(() => undefined);
}

export type Picture = {
	type: "image/webp" | "image/jpeg" | "image/png";
	extension: string;
};

/** Identifies an image from its first bytes, ignoring what the upload claims to be. */
export function sniffPicture(bytes: Uint8Array): Picture | null {
	const starts = (...signature: number[]) =>
		signature.every((byte, index) => bytes[index] === byte);
	if (starts(0x89, 0x50, 0x4e, 0x47))
		return { type: "image/png", extension: "png" };
	if (starts(0xff, 0xd8, 0xff)) return { type: "image/jpeg", extension: "jpg" };
	const riff = starts(0x52, 0x49, 0x46, 0x46);
	const webp =
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50;
	if (riff && webp) return { type: "image/webp", extension: "webp" };
	return null;
}
