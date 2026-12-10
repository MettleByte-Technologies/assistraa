"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { type AppStatus, StatusBadge } from "@/components/status-badge";

interface SmsRow {
	id: string;
	recipientName: string;
	phone: string;
	initials: string;
	message: string;
	status: AppStatus;
	date: string;
	time: string;
}

const SAMPLE_ROWS: SmsRow[] = [
	{
		id: "1",
		recipientName: "David Thompson",
		phone: "+1 206 555 0164",
		initials: "DT",
		message: "Your order #4821 has been delivered.",
		status: "DELIVERED",
		date: "15 May 2025",
		time: "11:25 AM",
	},
	{
		id: "2",
		recipientName: "Olivia White",
		phone: "+1 512 555 0149",
		initials: "OW",
		message: "Restock alert: Linen Tote is back in stock.",
		status: "HOLD",
		date: "16 May 2025",
		time: "02:20 PM",
	},
	{
		id: "3",
		recipientName: "James Brown",
		phone: "+1 303 555 0171",
		initials: "JB",
		message: "Flash sale ends tonight at midnight.",
		status: "SENT",
		date: "17 May 2025",
		time: "03:20 PM",
	},
	{
		id: "4",
		recipientName: "Chris Taylor",
		phone: "+1 617 555 0123",
		initials: "CT",
		message: "Your shipment is out for delivery today.",
		status: "DELIVERED",
		date: "18 May 2025",
		time: "05:20 PM",
	},
	{
		id: "5",
		recipientName: "Daniel Wilson",
		phone: "+1 702 555 0158",
		initials: "DW",
		message: "Action needed: confirm your delivery window.",
		status: "HOLD",
		date: "20 May 2025",
		time: "10:00 AM",
	},
];

const COLUMNS: ColumnDef<SmsRow, unknown>[] = [
	{
		accessorKey: "recipientName",
		header: ({ column }) => (
			<DataTableColumnHeader column={column} title="Recipient" />
		),
		cell: ({ row }) => (
			<div className="flex items-center gap-2.5">
				<Avatar className="size-8">
					<AvatarFallback className="bg-muted text-xs font-semibold text-foreground">
						{row.original.initials}
					</AvatarFallback>
				</Avatar>
				<div className="min-w-0">
					<p className="truncate font-medium text-foreground">
						{row.original.recipientName}
					</p>
					<p className="truncate text-xs text-muted-foreground tabular-nums">
						{row.original.phone}
					</p>
				</div>
			</div>
		),
	},
	{
		accessorKey: "message",
		header: "Message",
		cell: ({ row }) => (
			<p className="max-w-xs truncate text-muted-foreground">
				{row.original.message}
			</p>
		),
	},
	{
		accessorKey: "status",
		header: ({ column }) => (
			<DataTableColumnHeader column={column} title="Status" />
		),
		cell: ({ row }) => <StatusBadge status={row.original.status} />,
	},
	{
		accessorKey: "date",
		header: ({ column }) => (
			<DataTableColumnHeader column={column} title="Sent At" />
		),
		cell: ({ row }) => (
			<div>
				<p className="font-medium text-foreground tabular-nums">
					{row.original.date}
				</p>
				<p className="text-xs text-muted-foreground tabular-nums">
					{row.original.time}
				</p>
			</div>
		),
	},
];

export function DataTableShowcase() {
	return (
		<DataTable
			columns={COLUMNS}
			data={SAMPLE_ROWS}
			getRowId={(row) => row.id}
			enableRowSelection
			search={{
				columnId: "recipientName",
				placeholder: "Search history",
			}}
			pagination={{ pageSize: 3, pageSizeOptions: [3, 5, 10] }}
		/>
	);
}
