/**
 * Makes the RSA key pair that signs Domain Connect links.
 *
 *   bun run domain-connect:key <private key file> [key label]
 *
 * Saves the private key to <private key file>, readable by you only, and
 * never over an existing file. Prints the TXT records that publish the public
 * key and the settings the app reads. The private key is not printed.
 *
 * The key label defaults to _dcpubkeyv1. To rotate, make a key with the next
 * label (_dcpubkeyv2), publish its records, switch the settings, and remove
 * the old records once no link signed with the old key can still be open.
 */
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
	createDomainConnectConfig,
	publicKeyRecords,
} from "../packages/api/src/domain-connect";

const [target, label = "_dcpubkeyv1"] = process.argv.slice(2);
if (!target) {
	console.error(
		"Usage: bun run domain-connect:key <private key file> [key label]",
	);
	process.exit(2);
}
const file = resolve(target);

const pem = generateKeyPairSync("rsa", { modulusLength: 2048 })
	.privateKey.export({ type: "pkcs8", format: "pem" })
	.toString();
// The app reads the key and label exactly like this, so refuse what it would.
const config = createDomainConnectConfig({
	DOMAIN_CONNECT_PRIVATE_KEY: pem,
	DOMAIN_CONNECT_KEY_ID: label,
});
if (!config) throw new Error("The new key was not accepted");

try {
	writeFileSync(file, pem, { mode: 0o600, flag: "wx" });
} catch (error) {
	if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	console.error(
		`${file} already exists. Choose a new file; it is never overwritten.`,
	);
	process.exit(1);
}

const { name, values } = publicKeyRecords(config.privateKey, config.keyId);
console.log(`Private key saved to ${file} (mode 600). Keep it out of the repository.

Publish the public key as ${values.length} TXT records named ${name}:
${values.map((value) => `  ${value}`).join("\n")}

Then set these in .env.production and run bun run deploy:env:
  DOMAIN_CONNECT_KEY_ID=${config.keyId}
  DOMAIN_CONNECT_PRIVATE_KEY=<the key file on one line, each line break written as \\n>

This appends that second line without showing the key:
  printf 'DOMAIN_CONNECT_PRIVATE_KEY=%s\\n' "$(awk '{printf "%s\\\\n", $0}' '${file}')" >> .env.production`);
