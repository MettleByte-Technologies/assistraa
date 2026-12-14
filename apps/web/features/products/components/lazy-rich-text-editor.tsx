"use client";

import { Skeleton } from "@workspace/ui/components/skeleton";
import dynamic from "next/dynamic";
import type { RichTextEditorProps } from "./rich-text-editor";

export const LazyRichTextEditor = dynamic<RichTextEditorProps>(
	() => import("./rich-text-editor").then((mod) => mod.RichTextEditor),
	{
		ssr: false,
		loading: () => <Skeleton className="h-36 w-full rounded-xl" />,
	},
);
