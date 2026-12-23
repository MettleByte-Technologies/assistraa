"use client";

import { createContext, useContext } from "react";
import type { CurrentUser } from "@/features/auth/api";
import { useCurrentUser } from "@/features/auth/hooks";

interface UserContextValue {
	user: CurrentUser | null;
	isLoading: boolean;
	isError: boolean;
	isAuthenticated: boolean;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
	const { data, isLoading, isError } = useCurrentUser();
	const user = isError ? null : (data ?? null);

	return (
		<UserContext.Provider
			value={{
				user,
				isLoading,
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
