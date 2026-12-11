"use client";

import { EditIcon, RefreshIcon, TrashIcon, UserAddIcon } from "@assistra/icons";
import { IconLock } from "@tabler/icons-react";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@workspace/ui/components/avatar";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { RoleBadge } from "@/components/role-badge";
import { StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import type {
	OrgUserItem,
	WorkspaceInvitationItem,
} from "@/features/users/api";
import {
	useDeleteOrgUserMutation,
	useResendInvitationMutation,
	useRevokeInvitationMutation,
	useWorkspaceUsersQuery,
} from "@/features/users/hooks";
import { useWorkspacesQuery } from "@/features/workspaces/hooks";
import { ApiError } from "@/lib/axios";
import { EditUserDialog } from "./edit-user-dialog";
import { InviteUserDialog } from "./invite-user-dialog";

type UserTableRow =
	| { kind: "member"; id: string; searchText: string; member: OrgUserItem }
	| {
			kind: "invitation";
			id: string;
			searchText: string;
			invitation: WorkspaceInvitationItem;
	  };

type DeleteTarget =
	| { kind: "member"; member: OrgUserItem }
	| { kind: "invitation"; invitation: WorkspaceInvitationItem };

function getInitials(name: string, email: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length >= 2) {
		return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
	}
	return (name.trim()[0] ?? email[0] ?? "U").toUpperCase();
}

export function UsersTable() {
	const { data: currentUser } = useCurrentUser();
	const { data: workspacesData, isLoading: isWorkspacesLoading } =
		useWorkspacesQuery(Boolean(currentUser));
	const activeWorkspaceId =
		currentUser?.activeWorkspaceId ??
		workspacesData?.workspaces?.[0]?.id ??
		null;
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const [pageIndex, setPageIndex] = useState(0);
	const [pageSize, setPageSize] = useState(10);
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "user", desc: false },
	]);
	const sort = sorting[0];

	const {
		data: usersData,
		isLoading: isUsersLoading,
		isFetching: isUsersFetching,
		error: usersError,
	} = useWorkspaceUsersQuery(
		{
			workspaceId: activeWorkspaceId,
			search: deferredSearch,
			sortBy: sort?.id === "role" || sort?.id === "status" ? sort.id : "user",
			sortOrder: sort?.desc ? "desc" : "asc",
			page: pageIndex + 1,
			pageSize,
		},
		Boolean(currentUser) && !isWorkspacesLoading,
	);
	const isLoading = isWorkspacesLoading || isUsersLoading;

	const [editingUser, setEditingUser] = useState<OrgUserItem | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
	const [actionFeedback, setActionFeedback] = useState<string | null>(null);

	const deleteUserMutation = useDeleteOrgUserMutation();
	const resendInvitationMutation = useResendInvitationMutation();
	const revokeInvitationMutation = useRevokeInvitationMutation();

	const rows = useMemo<UserTableRow[]>(() => {
		if (!usersData) return [];
		const memberRows: UserTableRow[] = usersData.users.map((member) => ({
			kind: "member",
			id: `member:${member.id}`,
			searchText: `${member.name} ${member.email}`.toLowerCase(),
			member,
		}));
		const invitationRows: UserTableRow[] = usersData.invitations.map(
			(invitation) => ({
				kind: "invitation",
				id: `invitation:${invitation.id}`,
				searchText: invitation.email.toLowerCase(),
				invitation,
			}),
		);
		const byKey = new Map([
			...memberRows.map((row) => [row.id, row] as const),
			...invitationRows.map((row) => [row.id, row] as const),
		]);
		if (!usersData.rowOrder) return [...memberRows, ...invitationRows];
		return usersData.rowOrder
			.map((item) =>
				byKey.get(
					`${item.kind === "user" ? "member" : "invitation"}:${item.id}`,
				),
			)
			.filter((row): row is UserTableRow => Boolean(row));
	}, [usersData]);

	const handleResend = useCallback(
		async (invitationId: string) => {
			setActionFeedback(null);
			try {
				await resendInvitationMutation.mutateAsync(invitationId);
			} catch (error) {
				setActionFeedback(
					error instanceof ApiError
						? error.message
						: "Unable to resend invitation.",
				);
			}
		},
		[resendInvitationMutation],
	);

	const handleConfirmDelete = async () => {
		if (!deleteTarget) return;
		setActionFeedback(null);
		try {
			if (deleteTarget.kind === "member") {
				await deleteUserMutation.mutateAsync(deleteTarget.member.id);
			} else {
				await revokeInvitationMutation.mutateAsync(deleteTarget.invitation.id);
			}
			setDeleteTarget(null);
		} catch (error) {
			setActionFeedback(
				error instanceof ApiError
					? error.message
					: "Unable to complete action.",
			);
			setDeleteTarget(null);
		}
	};

	const columns = useMemo<ColumnDef<UserTableRow, unknown>[]>(
		() => [
			{
				id: "user",
				accessorKey: "searchText",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="User" />
				),
				cell: ({ row }) => {
					const item = row.original;
					if (item.kind === "member") {
						const { name, email, image } = item.member;
						return (
							<div className="flex items-center gap-2.5">
								<Avatar className="size-8 shrink-0">
									{image ? <AvatarImage src={image} alt={name} /> : null}
									<AvatarFallback className="bg-muted text-xs font-semibold text-foreground">
										{getInitials(name, email)}
									</AvatarFallback>
								</Avatar>
								<div className="min-w-0">
									<p className="truncate font-medium text-foreground">{name}</p>
									<p className="truncate text-xs text-muted-foreground">
										{email}
									</p>
								</div>
							</div>
						);
					}

					const { email } = item.invitation;
					return (
						<div className="flex items-center gap-2.5">
							<Avatar className="size-8 shrink-0">
								<AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
									{getInitials("", email)}
								</AvatarFallback>
							</Avatar>
							<div className="min-w-0">
								<p className="truncate font-medium text-muted-foreground">
									Invited user
								</p>
								<p className="truncate text-xs text-muted-foreground">
									{email}
								</p>
							</div>
						</div>
					);
				},
			},
			{
				id: "role",
				accessorFn: (row) =>
					row.kind === "member" ? row.member.role : row.invitation.role,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Role" />
				),
				cell: ({ row }) => {
					const role =
						row.original.kind === "member"
							? row.original.member.role
							: row.original.invitation.role;
					return <RoleBadge role={role} />;
				},
			},
			{
				id: "workspaces",
				header: "Workspaces",
				enableSorting: false,
				cell: ({ row }) => {
					const workspaces =
						row.original.kind === "member"
							? row.original.member.workspaces
							: row.original.invitation.workspaces;
					const visible = workspaces.slice(0, 2);
					const extraCount = workspaces.length - visible.length;

					return (
						<div className="flex flex-wrap items-center gap-1.5">
							{visible.map((ws) => (
								<Badge
									key={ws.id}
									variant="neutral"
									shape="rounded"
									className="max-w-[9rem] truncate"
								>
									{ws.name}
								</Badge>
							))}
							{extraCount > 0 ? (
								<Badge variant="neutral" shape="rounded">
									+{extraCount}
								</Badge>
							) : null}
						</div>
					);
				},
			},
			{
				id: "status",
				accessorFn: (row) =>
					row.kind === "member" ? row.member.status : row.invitation.status,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Status" />
				),
				cell: ({ row }) => {
					const status =
						row.original.kind === "member"
							? row.original.member.status
							: row.original.invitation.status;
					return <StatusBadge status={status} />;
				},
			},
			{
				id: "actions",
				header: () => <span className="sr-only">Actions</span>,
				enableSorting: false,
				cell: ({ row }) => {
					const item = row.original;
					if (item.kind === "member") {
						const { canEdit, canDelete } = item.member.permissions;
						if (!canEdit && !canDelete) return null;
						return (
							<div className="flex items-center justify-end gap-1">
								{canEdit ? (
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label={`Edit ${item.member.name}`}
										onClick={() => setEditingUser(item.member)}
										className="text-muted-foreground hover:text-foreground"
									>
										<EditIcon className="size-4" />
									</Button>
								) : null}
								{canDelete ? (
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label={`Remove ${item.member.name}`}
										onClick={() =>
											setDeleteTarget({ kind: "member", member: item.member })
										}
										className="text-muted-foreground hover:text-destructive"
									>
										<TrashIcon className="size-4" />
									</Button>
								) : null}
							</div>
						);
					}

					const { canResend, canRevoke } = item.invitation.permissions;
					if (!canResend && !canRevoke) return null;
					return (
						<div className="flex items-center justify-end gap-1">
							{canResend ? (
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={`Resend invitation to ${item.invitation.email}`}
									disabled={resendInvitationMutation.isPending}
									onClick={() => void handleResend(item.invitation.id)}
									className="text-muted-foreground hover:text-foreground"
								>
									<RefreshIcon className="size-4" />
								</Button>
							) : null}
							{canRevoke ? (
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={`Revoke invitation to ${item.invitation.email}`}
									onClick={() =>
										setDeleteTarget({
											kind: "invitation",
											invitation: item.invitation,
										})
									}
									className="text-muted-foreground hover:text-destructive"
								>
									<TrashIcon className="size-4" />
								</Button>
							) : null}
						</div>
					);
				},
			},
		],
		[resendInvitationMutation.isPending, handleResend],
	);

	if (usersError instanceof ApiError && usersError.status === 403) {
		return (
			<Empty className="rounded-2xl border border-solid border-border bg-card">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<IconLock />
					</EmptyMedia>
					<EmptyTitle>Access denied</EmptyTitle>
					<EmptyDescription>
						You do not have permission to view users in this organization.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	if (usersError) {
		return (
			<Empty className="rounded-2xl border border-solid border-border bg-card">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<UserAddIcon />
					</EmptyMedia>
					<EmptyTitle>Unable to load users</EmptyTitle>
					<EmptyDescription>
						{usersError instanceof ApiError
							? usersError.message
							: "Please try refreshing the page."}
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	const isMutatingDelete =
		deleteUserMutation.isPending || revokeInvitationMutation.isPending;

	const assignableWorkspaces =
		usersData?.editableWorkspaces ??
		(workspacesData?.workspaces ?? []).map((ws) => ({
			id: ws.id,
			name: ws.name,
			isPersonal: ws.isPersonal,
		}));

	return (
		<>
			{actionFeedback ? (
				<p className="text-sm text-destructive">{actionFeedback}</p>
			) : null}

			{!isLoading && rows.length === 0 ? (
				<Empty className="rounded-2xl border border-solid border-border bg-card">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<UserAddIcon />
						</EmptyMedia>
						<EmptyTitle>No users yet</EmptyTitle>
						<EmptyDescription>
							No members or pending invitations were found for this workspace.
						</EmptyDescription>
					</EmptyHeader>
					{usersData?.canInvite ? (
						<EmptyContent>
							<InviteUserDialog
								invitableRoles={usersData.invitableRoles}
								workspaces={assignableWorkspaces}
								activeWorkspaceId={activeWorkspaceId}
							/>
						</EmptyContent>
					) : null}
				</Empty>
			) : (
				<>
					{usersData?.canInvite ? (
						<div className="flex items-center justify-end">
							<InviteUserDialog
								invitableRoles={usersData.invitableRoles}
								workspaces={assignableWorkspaces}
								activeWorkspaceId={activeWorkspaceId}
							/>
						</div>
					) : null}

					<DataTable
						columns={columns}
						data={rows}
						isLoading={isLoading}
						isFetching={isUsersFetching && !isLoading}
						getRowId={(row) => row.id}
						search={{
							placeholder: "Search by name or email...",
							columnId: "user",
							value: search,
							onChange: (value) => {
								setSearch(value);
								setPageIndex(0);
							},
						}}
						sorting={{
							value: sorting,
							onChange: (value) => {
								setSorting(value);
								setPageIndex(0);
							},
						}}
						pagination={{
							pageSize,
							pageIndex,
							pageCount: Math.ceil((usersData?.totalRows ?? 0) / pageSize),
							totalRows: usersData?.totalRows ?? 0,
							onPageChange: setPageIndex,
							onPageSizeChange: (value) => {
								setPageSize(value);
								setPageIndex(0);
							},
						}}
						emptyMessage="No matching users found."
					/>
				</>
			)}

			<EditUserDialog
				user={editingUser}
				onClose={() => setEditingUser(null)}
				invitableRoles={usersData?.invitableRoles ?? []}
				editableWorkspaces={usersData?.editableWorkspaces ?? []}
			/>

			<AlertDialog
				open={Boolean(deleteTarget)}
				onOpenChange={(nextOpen) => {
					if (!nextOpen) setDeleteTarget(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{deleteTarget?.kind === "member"
								? "Remove user from organization?"
								: "Revoke invitation?"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{deleteTarget?.kind === "member"
								? `${deleteTarget.member.name} (${deleteTarget.member.email}) will lose access to the organization and all its workspaces.`
								: `The invitation sent to ${deleteTarget?.invitation.email ?? ""} will be cancelled.`}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isMutatingDelete}>
							Cancel
						</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={isMutatingDelete}
							onClick={() => void handleConfirmDelete()}
						>
							{isMutatingDelete
								? "Processing..."
								: deleteTarget?.kind === "member"
									? "Remove"
									: "Revoke"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
