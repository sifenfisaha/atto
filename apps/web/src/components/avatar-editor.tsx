"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar, Button, Modal, ModalBody, ModalFooter } from "./ui";

export type PictureTarget = { kind: "user" } | { kind: "address"; id: string };

const SIZE = 320;

/**
 * Crops an image to a centred square and scales it down in the browser, so
 * what is uploaded is small, the right shape, and carries no camera metadata.
 */
async function squarePicture(file: File): Promise<Blob> {
	const bitmap = await createImageBitmap(file, {
		imageOrientation: "from-image",
	});
	const side = Math.min(bitmap.width, bitmap.height);
	const canvas = document.createElement("canvas");
	canvas.width = SIZE;
	canvas.height = SIZE;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("This browser cannot process images");
	context.imageSmoothingQuality = "high";
	context.drawImage(
		bitmap,
		(bitmap.width - side) / 2,
		(bitmap.height - side) / 2,
		side,
		side,
		0,
		0,
		SIZE,
		SIZE,
	);
	bitmap.close();
	const encode = (type: string, quality: number) =>
		new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, type, quality),
		);
	// WebP where the browser can write it; JPEG otherwise.
	const webp = await encode("image/webp", 0.86);
	const blob =
		webp?.type === "image/webp" ? webp : await encode("image/jpeg", 0.88);
	if (!blob) throw new Error("The picture could not be processed");
	return blob;
}

const endpoint = (target: PictureTarget) =>
	target.kind === "user"
		? "/api/avatar?target=user"
		: `/api/avatar?target=address&id=${target.id}`;

export function AvatarEditor({
	open,
	onOpenChange,
	target,
	name,
	seed,
	current,
	onChanged,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	target: PictureTarget;
	/** Shown as initials when there is no picture. */
	name: string;
	seed: string;
	current: string | null;
	onChanged: (url: string | null) => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState<"upload" | "remove" | null>(null);

	const upload = async (file: File) => {
		if (!file.type.startsWith("image/"))
			return void toast.error("Choose an image file");
		if (file.size > 15 * 1024 * 1024)
			return void toast.error(
				"That image is over 15 MB. Choose a smaller one.",
			);
		setBusy("upload");
		try {
			const blob = await squarePicture(file);
			const response = await fetch(endpoint(target), {
				method: "POST",
				headers: { "content-type": blob.type },
				body: blob,
			});
			if (!response.ok) throw new Error(await response.text());
			const { url } = (await response.json()) as { url: string };
			onChanged(url);
			toast.success("Picture updated");
		} catch (error) {
			console.error("Picture upload failed:", error);
			const message =
				error instanceof Error && error.message ? error.message : "";
			// Browsers that cannot decode the file throw a technical error; say it plainly.
			toast.error(
				/decode|source image/i.test(message) || !message
					? "That image could not be read. Try a JPEG or PNG."
					: message,
			);
		} finally {
			setBusy(null);
		}
	};

	const remove = async () => {
		setBusy("remove");
		try {
			const response = await fetch(endpoint(target), { method: "DELETE" });
			if (!response.ok) throw new Error(await response.text());
			onChanged(null);
		} catch (error) {
			toast.error(
				error instanceof Error && error.message
					? error.message
					: "The picture could not be removed",
			);
		} finally {
			setBusy(null);
		}
	};

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Profile picture"
			description={
				target.kind === "user"
					? "Shown next to your name in this app."
					: `Shown next to ${seed} in this app. It is not attached to the mail you send.`
			}
		>
			<ModalBody className="items-center py-6">
				<Avatar name={name} seed={seed} src={current} size={112} />
				<input
					ref={input}
					type="file"
					accept="image/png,image/jpeg,image/webp,image/*"
					hidden
					onChange={(event) => {
						const file = event.target.files?.[0];
						if (file) upload(file);
					}}
				/>
				<p className="text-subtle text-center text-[12.5px]">
					Any image works. It is cropped to a square from the centre.
				</p>
			</ModalBody>
			<ModalFooter>
				{current ? (
					<Button
						variant="ghost"
						loading={busy === "remove"}
						disabled={busy !== null}
						onClick={remove}
						className="mr-auto"
					>
						{busy === "remove" ? null : <Trash2 />}
						Remove
					</Button>
				) : null}
				<Button
					variant="primary"
					loading={busy === "upload"}
					disabled={busy !== null}
					onClick={() => {
						if (!input.current) return;
						// Clear the last choice before opening the picker, so choosing the
						// same file again still counts as a change. Doing it after a
						// selection can invalidate the file while it is being read.
						input.current.value = "";
						input.current.click();
					}}
				>
					{busy === "upload" ? null : <ImagePlus />}
					{current ? "Change picture" : "Upload picture"}
				</Button>
			</ModalFooter>
		</Modal>
	);
}
