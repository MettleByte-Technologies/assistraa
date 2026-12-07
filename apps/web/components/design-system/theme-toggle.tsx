"use client";

import { IconMoon, IconSun } from "@tabler/icons-react";
import { Button } from "@workspace/ui/components/button";
import { useTheme } from "next-themes";
import * as React from "react";

export function ThemeToggle() {
	const { resolvedTheme, setTheme } = useTheme();
	const [mounted, setMounted] = React.useState(false);

	React.useEffect(() => {
		setMounted(true);
	}, []);

	const isDark = mounted && resolvedTheme === "dark";

	return (
		<Button
			variant="outline"
			size="sm"
			onClick={() => setTheme(isDark ? "light" : "dark")}
			aria-label="Toggle color theme"
		>
			{isDark ? (
				<IconSun data-icon="inline-start" />
			) : (
				<IconMoon data-icon="inline-start" />
			)}
			<span>{isDark ? "Light mode" : "Dark mode"}</span>
		</Button>
	);
}
