"use client";

import { EditIcon } from "@assistra/icons";
import type { WarehouseDto } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { StatusBadge } from "@/components/status-badge";
import { COUNTRY_LABELS, WAREHOUSE_STATUS_LABELS } from "../labels";

interface WarehouseViewDialogProps {
	warehouse: WarehouseDto | null;
	onOpenChange: (open: boolean) => void;
	onEdit: (warehouse: WarehouseDto) => void;
}

function DetailRow({
	label,
	value,
	className,
}: {
	label: string;
	value: React.ReactNode;
	className?: string;
}) {
	return (
		<div className={className}>
			<dt className="text-xs font-medium text-muted-foreground">{label}</dt>
			<dd className="mt-1 text-sm text-foreground">{value || "—"}</dd>
		</div>
	);
}

function ViewSection({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4 py-6 md:flex-row md:gap-8">
			<div className="shrink-0 md:w-44">
				<h3 className="text-sm font-semibold text-foreground">{title}</h3>
				<p className="mt-1 text-xs text-muted-foreground">{description}</p>
			</div>
			<dl className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
				{children}
			</dl>
		</section>
	);
}

export function WarehouseViewDialog({
	warehouse,
	onOpenChange,
	onEdit,
}: WarehouseViewDialogProps) {
	return (
		<Dialog open={Boolean(warehouse)} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
				<DialogHeader className="shrink-0 border-b border-border bg-popover px-6 py-5 pr-12">
					<DialogTitle className="type-h2">
						{warehouse?.name ?? "Warehouse details"}
					</DialogTitle>
					<DialogDescription>
						Warehouse location and contact details.
					</DialogDescription>
				</DialogHeader>

				{warehouse ? (
					<div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-6">
						<ViewSection title="General" description="Name and internal code.">
							<DetailRow label="Warehouse name" value={warehouse.name} />
							<DetailRow label="S2 code" value={warehouse.s2Code} />
							<DetailRow
								label="Status"
								className="md:col-span-2"
								value={
									<StatusBadge
										status={warehouse.status}
										label={WAREHOUSE_STATUS_LABELS[warehouse.status]}
									/>
								}
							/>
						</ViewSection>

						<ViewSection title="Contact" description="Who manages this site.">
							<DetailRow
								label="Contact person"
								value={warehouse.contactPerson}
								className="md:col-span-2"
							/>
							<DetailRow label="Email" value={warehouse.email} />
							<DetailRow label="Phone no" value={warehouse.phone} />
						</ViewSection>

						<ViewSection
							title="Address"
							description="Used for dispatch and invoices."
						>
							<DetailRow
								label="Address 1"
								value={warehouse.address1}
								className="md:col-span-2"
							/>
							<DetailRow label="Address 2" value={warehouse.address2} />
							<DetailRow label="Address 3" value={warehouse.address3} />
							<DetailRow label="City/Town" value={warehouse.city} />
							<DetailRow label="State" value={warehouse.state} />
							<DetailRow label="Pin code" value={warehouse.pinCode} />
							<DetailRow
								label="Country"
								value={COUNTRY_LABELS[warehouse.country]}
							/>
						</ViewSection>
					</div>
				) : null}

				<DialogFooter className="shrink-0 border-t border-border bg-popover px-6 py-4">
					<Button
						type="button"
						variant="ghost"
						onClick={() => onOpenChange(false)}
					>
						Close
					</Button>
					{warehouse ? (
						<Button
							type="button"
							onClick={() => {
								onOpenChange(false);
								onEdit(warehouse);
							}}
						>
							<EditIcon className="size-4" />
							Edit
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
