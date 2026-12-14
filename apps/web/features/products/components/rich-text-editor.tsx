"use client";

import {
	IconArrowBackUp,
	IconArrowForwardUp,
	IconBlockquote,
	IconBold,
	IconH2,
	IconH3,
	IconH4,
	IconItalic,
	IconLink,
	IconList,
	IconListNumbers,
	IconUnderline,
} from "@tabler/icons-react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { getRichTextVisibleLength } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useEffect, useState } from "react";

export interface RichTextEditorProps {
	id?: string;
	"aria-labelledby"?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: boolean;
	variant?: "full" | "inline";
	value: string;
	onChange: (html: string) => void;
	onBlur?: () => void;
	maxLength: number;
	placeholder?: string;
	disabled?: boolean;
}

function isAllowedLinkUrl(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed) return false;
	try {
		const parsed = new URL(trimmed);
		return (
			parsed.protocol === "http:" ||
			parsed.protocol === "https:" ||
			parsed.protocol === "mailto:"
		);
	} catch {
		return false;
	}
}

interface ToolbarButtonProps {
	label: string;
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}

function ToolbarButton({
	label,
	active = false,
	disabled = false,
	onClick,
	children,
}: ToolbarButtonProps) {
	return (
		<button
			type="button"
			aria-label={label}
			aria-pressed={active}
			title={label}
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
				active
					? "bg-accent text-accent-foreground"
					: "text-muted-foreground hover:bg-muted hover:text-foreground",
			)}
		>
			{children}
		</button>
	);
}

export function RichTextEditor({
	id,
	"aria-labelledby": ariaLabelledBy,
	"aria-describedby": ariaDescribedBy,
	"aria-invalid": ariaInvalid,
	variant = "full",
	value,
	onChange,
	onBlur,
	maxLength,
	placeholder,
	disabled = false,
}: RichTextEditorProps) {
	const isInline = variant === "inline";
	const [linkDialogOpen, setLinkDialogOpen] = useState(false);
	const [linkUrl, setLinkUrl] = useState("");
	const [linkError, setLinkError] = useState<string | null>(null);

	const editor = useEditor({
		immediatelyRender: false,
		editable: !disabled,
		extensions: [
			StarterKit.configure({
				strike: false,
				code: false,
				codeBlock: false,
				horizontalRule: false,
				heading: isInline ? false : { levels: [2, 3, 4] },
				bulletList: isInline ? false : {},
				orderedList: isInline ? false : {},
				blockquote: isInline ? false : {},
				hardBreak: isInline ? false : {},
				link: isInline
					? false
					: {
							openOnClick: false,
							autolink: false,
							protocols: ["http", "https", "mailto"],
							HTMLAttributes: {
								rel: "noopener noreferrer",
								target: "_blank",
							},
						},
			}),
		],
		content: value || "",
		editorProps: {
			attributes: {
				...(id ? { id } : {}),
				...(ariaLabelledBy ? { "aria-labelledby": ariaLabelledBy } : {}),
				...(ariaDescribedBy ? { "aria-describedby": ariaDescribedBy } : {}),
				...(ariaInvalid ? { "aria-invalid": "true" } : {}),
				role: "textbox",
				"aria-multiline": isInline ? "false" : "true",
				...(placeholder ? { "data-placeholder": placeholder } : {}),
			},
			handleKeyDown: (_view, event) => {
				if (isInline && event.key === "Enter") {
					event.preventDefault();
					return true;
				}
				return false;
			},
		},
		onUpdate: ({ editor: instance }) => {
			const html = instance.isEmpty ? "" : instance.getHTML();
			onChange(html);
		},
		onBlur: () => {
			onBlur?.();
		},
	});

	useEffect(() => {
		if (!editor) return;
		editor.setEditable(!disabled);
	}, [editor, disabled]);

	useEffect(() => {
		if (!editor) return;
		const currentHtml = editor.isEmpty ? "" : editor.getHTML();
		const incoming = value || "";
		if (incoming !== currentHtml) {
			editor.commands.setContent(incoming, { emitUpdate: false });
		}
	}, [editor, value]);

	const visibleCount = getRichTextVisibleLength(value);
	const overLimit = visibleCount > maxLength;

	const openLinkDialog = () => {
		if (!editor) return;
		const prev = editor.getAttributes("link").href;
		setLinkUrl(typeof prev === "string" ? prev : "https://");
		setLinkError(null);
		setLinkDialogOpen(true);
	};

	const applyLink = () => {
		if (!editor) return;
		const trimmed = linkUrl.trim();
		if (!isAllowedLinkUrl(trimmed)) {
			setLinkError("Enter a valid http, https, or mailto URL.");
			return;
		}
		editor
			.chain()
			.focus()
			.extendMarkRange("link")
			.setLink({ href: trimmed })
			.run();
		setLinkDialogOpen(false);
	};

	const removeLink = () => {
		if (!editor) return;
		editor.chain().focus().extendMarkRange("link").unsetLink().run();
		setLinkDialogOpen(false);
	};

	return (
		<div className="flex flex-col gap-1.5">
			<div
				className={cn(
					"rounded-xl border bg-background transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50",
					ariaInvalid
						? "border-destructive focus-within:border-destructive focus-within:ring-destructive/30"
						: "border-input",
					disabled && "cursor-not-allowed opacity-60",
				)}
			>
				<div
					role="toolbar"
					aria-label="Text formatting"
					className="flex flex-wrap items-center gap-0.5 rounded-t-xl border-b border-border bg-muted/30 px-2 py-1.5"
				>
					<ToolbarButton
						label="Bold"
						active={editor?.isActive("bold") ?? false}
						disabled={!editor || disabled}
						onClick={() => editor?.chain().focus().toggleBold().run()}
					>
						<IconBold className="size-4" />
					</ToolbarButton>
					<ToolbarButton
						label="Italic"
						active={editor?.isActive("italic") ?? false}
						disabled={!editor || disabled}
						onClick={() => editor?.chain().focus().toggleItalic().run()}
					>
						<IconItalic className="size-4" />
					</ToolbarButton>
					<ToolbarButton
						label="Underline"
						active={editor?.isActive("underline") ?? false}
						disabled={!editor || disabled}
						onClick={() => editor?.chain().focus().toggleUnderline().run()}
					>
						<IconUnderline className="size-4" />
					</ToolbarButton>

					{!isInline ? (
						<>
							<span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
							<ToolbarButton
								label="Heading 2"
								active={editor?.isActive("heading", { level: 2 }) ?? false}
								disabled={!editor || disabled}
								onClick={() =>
									editor?.chain().focus().toggleHeading({ level: 2 }).run()
								}
							>
								<IconH2 className="size-4" />
							</ToolbarButton>
							<ToolbarButton
								label="Heading 3"
								active={editor?.isActive("heading", { level: 3 }) ?? false}
								disabled={!editor || disabled}
								onClick={() =>
									editor?.chain().focus().toggleHeading({ level: 3 }).run()
								}
							>
								<IconH3 className="size-4" />
							</ToolbarButton>
							<ToolbarButton
								label="Heading 4"
								active={editor?.isActive("heading", { level: 4 }) ?? false}
								disabled={!editor || disabled}
								onClick={() =>
									editor?.chain().focus().toggleHeading({ level: 4 }).run()
								}
							>
								<IconH4 className="size-4" />
							</ToolbarButton>

							<span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
							<ToolbarButton
								label="Bullet list"
								active={editor?.isActive("bulletList") ?? false}
								disabled={!editor || disabled}
								onClick={() => editor?.chain().focus().toggleBulletList().run()}
							>
								<IconList className="size-4" />
							</ToolbarButton>
							<ToolbarButton
								label="Numbered list"
								active={editor?.isActive("orderedList") ?? false}
								disabled={!editor || disabled}
								onClick={() =>
									editor?.chain().focus().toggleOrderedList().run()
								}
							>
								<IconListNumbers className="size-4" />
							</ToolbarButton>
							<ToolbarButton
								label="Blockquote"
								active={editor?.isActive("blockquote") ?? false}
								disabled={!editor || disabled}
								onClick={() => editor?.chain().focus().toggleBlockquote().run()}
							>
								<IconBlockquote className="size-4" />
							</ToolbarButton>
							<ToolbarButton
								label="Link"
								active={editor?.isActive("link") ?? false}
								disabled={!editor || disabled}
								onClick={openLinkDialog}
							>
								<IconLink className="size-4" />
							</ToolbarButton>
						</>
					) : null}

					<span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
					<ToolbarButton
						label="Undo"
						disabled={!editor || disabled || !editor.can().undo()}
						onClick={() => editor?.chain().focus().undo().run()}
					>
						<IconArrowBackUp className="size-4" />
					</ToolbarButton>
					<ToolbarButton
						label="Redo"
						disabled={!editor || disabled || !editor.can().redo()}
						onClick={() => editor?.chain().focus().redo().run()}
					>
						<IconArrowForwardUp className="size-4" />
					</ToolbarButton>
				</div>

				<EditorContent
					editor={editor}
					className={cn(
						"[&_.tiptap]:px-3 [&_.tiptap]:py-2.5 [&_.tiptap]:text-sm [&_.tiptap]:text-foreground [&_.tiptap]:outline-none",
						isInline ? "[&_.tiptap]:min-h-[42px]" : "[&_.tiptap]:min-h-[140px]",
						"[&_.tiptap_p]:my-1.5 [&_.tiptap_p:first-child]:mt-0 [&_.tiptap_p:last-child]:mb-0",
						"[&_.tiptap_h2]:mt-3 [&_.tiptap_h2]:mb-1.5 [&_.tiptap_h2]:text-base [&_.tiptap_h2]:font-semibold",
						"[&_.tiptap_h3]:mt-2.5 [&_.tiptap_h3]:mb-1 [&_.tiptap_h3]:text-sm [&_.tiptap_h3]:font-semibold",
						"[&_.tiptap_h4]:mt-2 [&_.tiptap_h4]:mb-1 [&_.tiptap_h4]:text-sm [&_.tiptap_h4]:font-medium",
						"[&_.tiptap_ul]:my-1.5 [&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-5",
						"[&_.tiptap_ol]:my-1.5 [&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-5",
						"[&_.tiptap_blockquote]:my-2 [&_.tiptap_blockquote]:border-l-2 [&_.tiptap_blockquote]:border-border [&_.tiptap_blockquote]:pl-3 [&_.tiptap_blockquote]:italic [&_.tiptap_blockquote]:text-muted-foreground",
						"[&_.tiptap_a]:text-primary [&_.tiptap_a]:underline [&_.tiptap_a]:underline-offset-2",
					)}
				/>
			</div>

			<div className="flex justify-end">
				<span
					className={cn(
						"text-xs tabular-nums",
						overLimit ? "text-destructive" : "text-muted-foreground",
					)}
				>
					{visibleCount} / {maxLength}
				</span>
			</div>

			{!isInline ? (
				<Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Insert link</DialogTitle>
						</DialogHeader>
						<div className="flex flex-col gap-2 py-2">
							<Label htmlFor={`${id ?? "rte"}-link-url`}>URL</Label>
							<Input
								id={`${id ?? "rte"}-link-url`}
								value={linkUrl}
								onChange={(e) => {
									setLinkUrl(e.target.value);
									if (linkError) setLinkError(null);
								}}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										e.stopPropagation();
										applyLink();
									}
								}}
								placeholder="https://example.com"
								aria-invalid={Boolean(linkError)}
							/>
							{linkError ? (
								<p className="text-xs text-destructive">{linkError}</p>
							) : (
								<p className="text-xs text-muted-foreground">
									Only http, https, or mailto links are allowed.
								</p>
							)}
						</div>
						<DialogFooter className="gap-2">
							{editor?.isActive("link") ? (
								<Button type="button" variant="outline" onClick={removeLink}>
									Remove link
								</Button>
							) : null}
							<Button
								type="button"
								variant="ghost"
								onClick={() => setLinkDialogOpen(false)}
							>
								Cancel
							</Button>
							<Button type="button" onClick={applyLink}>
								Apply
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			) : null}
		</div>
	);
}
