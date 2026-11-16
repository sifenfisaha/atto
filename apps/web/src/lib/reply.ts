import type { Address, Message } from "@mail/jmap/mail";

import type { ComposeInit } from "@/components/compose";

import { formatAddress, formatFullDate } from "./format";

export type ReplyMode = "reply" | "replyAll" | "forward";

/** Readable text for a message, falling back to its HTML body. */
export function plainText(message: Message): string {
	if (message.text?.trim()) return message.text;
	if (!message.html) return "";
	const doc = new DOMParser().parseFromString(message.html, "text/html");
	for (const node of doc.querySelectorAll("style, script, head")) node.remove();
	for (const br of doc.querySelectorAll("br")) br.replaceWith("\n");
	for (const block of doc.querySelectorAll(
		"p, div, tr, li, h1, h2, h3, h4, blockquote",
	)) {
		block.append("\n");
	}
	return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

const withPrefix = (prefix: string, subject: string) =>
	new RegExp(`^${prefix}:`, "i").test(subject.trim())
		? subject
		: `${prefix}: ${subject}`;

export function buildReply(
	message: Message,
	mode: ReplyMode,
	own: string[],
): ComposeInit {
	const mine = new Set(own.map((email) => email.toLowerCase()));
	const isMine = (address: Address) => mine.has(address.email.toLowerCase());
	const sender = message.from[0];
	const body = plainText(message);

	if (mode === "forward") {
		const header = [
			"---------- Forwarded message ----------",
			`From: ${message.from.map(formatAddress).join(", ")}`,
			`Date: ${formatFullDate(message.sentAt ?? message.receivedAt)}`,
			`Subject: ${message.subject}`,
			`To: ${message.to.map(formatAddress).join(", ")}`,
		].join("\n");
		return {
			title: "Forward",
			subject: withPrefix("Fwd", message.subject),
			text: `\n\n${header}\n\n${body}`,
			attachments: message.attachments
				.filter((attachment) => !attachment.inline)
				.map(({ blobId, name, type, size }) => ({ blobId, name, type, size })),
		};
	}

	// Replying to something I sent continues the conversation with its recipients.
	const sentByMe = sender ? isMine(sender) : false;
	const primary = sentByMe
		? message.to
		: message.replyTo.length
			? message.replyTo
			: message.from;
	const to = primary.filter((address) => !isMine(address));
	const seen = new Set(to.map((address) => address.email.toLowerCase()));
	const cc =
		mode === "replyAll"
			? [...(sentByMe ? [] : message.to), ...message.cc].filter((address) => {
					const key = address.email.toLowerCase();
					if (mine.has(key) || seen.has(key)) return false;
					seen.add(key);
					return true;
				})
			: [];

	const quoted = body
		.split("\n")
		.map((line) => (line ? `> ${line}` : ">"))
		.join("\n");
	const attribution = `On ${formatFullDate(message.sentAt ?? message.receivedAt)}, ${
		sender ? formatAddress(sender) : "someone"
	} wrote:`;

	return {
		title: mode === "replyAll" ? "Reply all" : "Reply",
		to: to.length ? to : primary,
		cc,
		subject: withPrefix("Re", message.subject),
		text: `\n\n${attribution}\n${quoted}`,
		inReplyTo: message.messageId,
		references: [...message.references, ...message.messageId],
		focusBody: true,
	};
}
