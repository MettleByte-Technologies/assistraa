import type { Metadata } from "next";
import { DM_Sans, Geist_Mono, Poppins } from "next/font/google";

import "@workspace/ui/globals.css";
import { Toaster } from "@workspace/ui/components/toast";
import { cn } from "@workspace/ui/lib/utils";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/providers/query-provider";
import { UserProvider } from "@/providers/user-provider";

const poppins = Poppins({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700", "800"],
	variable: "--font-sans",
	display: "swap",
});

const dmSans = DM_Sans({
	subsets: ["latin"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-dm-sans",
	display: "swap",
});

const fontMono = Geist_Mono({
	subsets: ["latin"],
	variable: "--font-mono",
});

export const metadata: Metadata = {
	title: "Assistra - Your next $200K is already in your catalog",
	description:
		"AI ecommerce automation. Write Amazon-worthy titles, generate studio image briefs, build AI-optimized FAQs, and craft platform-native social posts in seconds.",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
			className={cn(
				"antialiased",
				fontMono.variable,
				dmSans.variable,
				"font-sans",
				poppins.variable,
			)}
		>
			<body>
				<ThemeProvider>
					<QueryProvider>
						<Toaster>
							<UserProvider>{children}</UserProvider>
						</Toaster>
					</QueryProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
