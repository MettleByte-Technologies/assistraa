"use client";

import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from "@workspace/ui/components/input-group";
import type * as React from "react";

const HTTP_SCHEME_PREFIX = /^https?:\/\//i;

export function stripHttpScheme(value: string): string {
	return value.replace(HTTP_SCHEME_PREFIX, "");
}

interface HttpUrlInputProps
	extends Omit<
		React.ComponentProps<typeof InputGroupInput>,
		"type" | "value" | "onChange"
	> {
	value: string;
	onValueChange: (value: string) => void;
}

/**
 * URL input with a fixed https:// prefix. Users can type or paste
 * "acme.com" or a full "https://acme.com" URL; the scheme is stripped from
 * the editable part so the prefix is never duplicated.
 */
export function HttpUrlInput({
	value,
	onValueChange,
	placeholder = "acme.com",
	...props
}: HttpUrlInputProps) {
	return (
		<InputGroup>
			<InputGroupAddon align="inline-start">
				<InputGroupText>https://</InputGroupText>
			</InputGroupAddon>
			<InputGroupInput
				type="text"
				inputMode="url"
				placeholder={placeholder}
				value={value}
				onChange={(event) => onValueChange(stripHttpScheme(event.target.value))}
				{...props}
			/>
		</InputGroup>
	);
}
