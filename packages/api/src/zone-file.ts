import type { DnsRecord } from "@mail/jmap/admin";

const TTL = 3600;

/** A BIND character-string: quoted, with quotes and backslashes escaped. */
const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&")}"`;

/** TXT data as strings of at most 255 characters each, the limit DNS sets. */
export function txtData(value: string) {
	const chunks: string[] = [];
	for (let i = 0; i < value.length; i += 255)
		chunks.push(value.slice(i, i + 255));
	return (chunks.length ? chunks : [""]).map(quoted).join(" ");
}

const absolute = (name: string) => `${name.replace(/\.$/, "")}.`;

function data(record: DnsRecord): string {
	switch (record.type) {
		case "TXT":
			return txtData(record.value);
		case "MX":
			return `${record.priority ?? 10} ${absolute(record.value)}`;
		case "CNAME":
			return absolute(record.value);
		case "SRV": {
			// Stored as "weight port target", with the priority beside it.
			const [weight, port, target] = record.value.split(" ");
			return `${record.priority ?? 0} ${weight} ${port} ${absolute(target ?? "")}`;
		}
		case "A":
			return record.value;
	}
}

/** Records that can be published as they are. A placeholder A record cannot. */
export const importable = (record: DnsRecord) =>
	record.type !== "A" || /^\d{1,3}(\.\d{1,3}){3}$/.test(record.value);

/**
 * A BIND zone file with the records, for DNS hosts that import one. Names
 * are absolute, so it does not depend on the zone it is imported into.
 */
export function toZoneFile(domainName: string, records: DnsRecord[]): string {
	const lines = records
		.filter(importable)
		.map(
			(record) =>
				`${absolute(record.name)}\t${TTL}\tIN\t${record.type}\t${data(record)}`,
		);
	return [
		`; DNS records for ${domainName}`,
		"; Import this file at your DNS host, or add each record by hand.",
		`$TTL ${TTL}`,
		...lines,
		"",
	].join("\n");
}
