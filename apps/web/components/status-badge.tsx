import { Badge } from "@workspace/ui/components/badge";
import type { ComponentProps } from "react";

export type BadgeTone = NonNullable<ComponentProps<typeof Badge>["variant"]>;

export type AppStatus =
	| "PENDING"
	| "ACCEPTED"
	| "REJECTED"
	| "EXPIRED"
	| "REVOKED"
	| "SENT"
	| "DELIVERED"
	| "HOLD"
	| "ACTIVE"
	| "INACTIVE"
	| "DRAFT"
	| "FAILED";

const STATUS_CONFIG: Record<AppStatus, { label: string; tone: BadgeTone }> = {
	PENDING: { label: "Pending", tone: "warning" },
	ACCEPTED: { label: "Accepted", tone: "success" },
	REJECTED: { label: "Rejected", tone: "destructive" },
	EXPIRED: { label: "Expired", tone: "neutral" },
	REVOKED: { label: "Revoked", tone: "destructive" },
	SENT: { label: "Sent", tone: "violet" },
	DELIVERED: { label: "Delivered", tone: "success" },
	HOLD: { label: "Hold", tone: "info" },
	ACTIVE: { label: "Active", tone: "success" },
	INACTIVE: { label: "Inactive", tone: "neutral" },
	DRAFT: { label: "Draft", tone: "neutral" },
	FAILED: { label: "Failed", tone: "destructive" },
};

interface StatusBadgeProps {
	status: AppStatus | (string & {});
	label?: string;
	tone?: BadgeTone;
	className?: string;
}

export function StatusBadge({
	status,
	label,
	tone,
	className,
}: StatusBadgeProps) {
	const config = STATUS_CONFIG[status as AppStatus];
	const resolvedTone = tone ?? config?.tone ?? "neutral";
	const resolvedLabel = label ?? config?.label ?? status;

	return (
		<Badge
			variant={resolvedTone}
			shape="rounded"
			size="md"
			className={className}
		>
			{resolvedLabel}
		</Badge>
	);
}
