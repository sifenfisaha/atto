import type { Address } from "@mail/jmap/mail";

/** A domain or address for running text: its hyphens don't break the line. */
export const unbroken = (name: string) => name.replaceAll("-", "\u2011");

export function displayName(address: Address | undefined): string {
	if (!address) return "Unknown";
	return address.name || address.email.split("@")[0] || address.email;
}

export function formatAddress(address: Address): string {
	return address.name ? `${address.name} <${address.email}>` : address.email;
}

/** Compact date for lists: time today, weekday this week, otherwise a date. */
export function formatListDate(iso: string): string {
	const date = new Date(iso);
	const now = new Date();
	const days = Math.floor(
		(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
			new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
			86_400_000,
	);
	if (days <= 0)
		return date.toLocaleTimeString(undefined, {
			hour: "numeric",
			minute: "2-digit",
		});
	if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
	if (date.getFullYear() === now.getFullYear()) {
		return date.toLocaleDateString(undefined, {
			month: "short",
			day: "numeric",
		});
	}
	return date.toLocaleDateString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

export function formatFullDate(iso: string): string {
	return new Date(iso).toLocaleString(undefined, {
		weekday: "short",
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	const units = ["KB", "MB", "GB", "TB"];
	let value = bytes / 1024;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

// Matches what the server accepts: no leading, trailing or doubled dots, and a
// real-looking domain. Anything looser lets a typo through to a failed send.
const EMAIL_PATTERN =
	/^(?!\.)(?!.*\.\.)[a-z0-9_'+\-.]*[a-z0-9_+-]@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

export const isEmail = (value: string) => EMAIL_PATTERN.test(value.trim());

/** Parses `Name <a@b.c>` or a bare address. */
export function parseAddress(input: string): Address | null {
	const value = input.trim();
	const match = value.match(/^(.*?)\s*<([^<>]+)>$/);
	if (match?.[2] && isEmail(match[2])) {
		const name = (match[1] ?? "").replace(/^["']|["']$/g, "").trim();
		return { name: name || null, email: match[2].trim() };
	}
	return isEmail(value) ? { name: null, email: value } : null;
}
