import type { Role } from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import type { BadgeTone } from "@/components/status-badge";
import { ROLE_LABELS } from "@/features/workspaces/labels";

const ROLE_TONES: Record<Role, BadgeTone> = {
	SUPER_ADMIN: "primary",
	ADMIN: "info",
	USER: "neutral",
};

interface RoleBadgeProps {
	role: Role;
	className?: string;
}

export function RoleBadge({ role, className }: RoleBadgeProps) {
	return (
		<Badge
			variant={ROLE_TONES[role]}
			shape="rounded"
			size="md"
			className={className}
		>
			{ROLE_LABELS[role]}
		</Badge>
	);
}
