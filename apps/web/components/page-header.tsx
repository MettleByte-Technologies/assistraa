import { NotificationIcon } from "@assistra/icons";
import { Button } from "@workspace/ui/components/button";

interface PageHeaderProps {
	title: string;
	onNotificationClick?: () => void;
}

export function PageHeader({ title, onNotificationClick }: PageHeaderProps) {
	return (
		<header className="-mx-6 -mt-6 flex items-center justify-between border-b border-border bg-background px-6 py-4">
			<h1 className="type-h1 text-foreground">{title}</h1>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				aria-label="Notifications"
				onClick={onNotificationClick}
				className="rounded-xl text-muted-foreground hover:text-foreground"
			>
				<NotificationIcon className="size-5" />
			</Button>
		</header>
	);
}
