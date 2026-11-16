"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { MailView } from "@/components/mail/mail-view";

function Folder() {
	const { folder } = useParams<{ folder: string }>();
	const searchParams = useSearchParams();
	const query = searchParams.get("q") ?? "";
	// Remount when the folder or an incoming search changes, so list state resets.
	return (
		<MailView
			key={`${folder}|${query}`}
			slug={folder}
			initialThread={searchParams.get("t")}
			initialQuery={query}
		/>
	);
}

export default function MailPage() {
	return (
		<Suspense>
			<Folder />
		</Suspense>
	);
}
