"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import type { CurrentUser } from "@/features/auth/api";
import { useCurrentUser } from "@/features/auth/hooks";
import { hasSessionHint } from "@/features/auth/session-hint";

const PUBLIC_OR_GUEST_ROUTES = new Set([
	"/",
	"/login",
	"/signup",
	"/forgot-password",
	"/reset-password",
]);

interface UserContextValue {
	user: CurrentUser | null;
	isLoading: boolean;
	isError: boolean;
	isAuthenticated: boolean;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	const isPublicOrGuestRoute = PUBLIC_OR_GUEST_ROUTES.has(pathname);
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	const shouldFetchUser =
		!isPublicOrGuestRoute || (mounted && hasSessionHint());
	const { data, isLoading, isError } = useCurrentUser(shouldFetchUser);
	const user = isError ? null : (data ?? null);

	return (
		<UserContext.Provider
			value={{
				user,
				isLoading: shouldFetchUser ? isLoading : false,
				isError,
				isAuthenticated: Boolean(user),
			}}
		>
			{children}
		</UserContext.Provider>
	);
}

export function useUser(): UserContextValue {
	const ctx = useContext(UserContext);
	if (!ctx) {
		throw new Error("useUser must be used within a UserProvider");
	}
	return ctx;
}
