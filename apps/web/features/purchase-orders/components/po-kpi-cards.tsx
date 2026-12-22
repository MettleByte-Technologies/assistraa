"use client";

import { formatCents, type PurchaseOrderKpiDto } from "@workspace/shared";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@workspace/ui/components/card";

interface PoKpiCardsProps {
	kpis?: PurchaseOrderKpiDto;
}

export function PoKpiCards({ kpis }: PoKpiCardsProps) {
	const valuePct = kpis?.valueChangePercent;
	const pctLabel =
		valuePct === null || valuePct === undefined
			? "No prior month data"
			: `${valuePct >= 0 ? "+" : ""}${valuePct}% vs last month`;

	const cards = [
		{
			title: "Total POs",
			value: String(kpis?.totalPosThisQuarter ?? 0),
			subtitle: "This quarter",
		},
		{
			title: "Total Value",
			value: formatCents(kpis?.totalValueThisMonthCents ?? 0),
			subtitle: pctLabel,
		},
		{
			title: "Awaiting Invoice",
			value: String(kpis?.awaitingInvoiceCount ?? 0),
			subtitle: "Sent or confirmed POs",
		},
		{
			title: "Unpaid",
			value: formatCents(kpis?.unpaidAmountCents ?? 0),
			subtitle: `${kpis?.unpaidCount ?? 0} unpaid POs`,
		},
		{
			title: "Inbound Units",
			value: String(kpis?.inboundUnits ?? 0),
			subtitle: `${kpis?.pendingShipmentsCount ?? 0} pending shipments`,
		},
	];

	return (
		<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
			{cards.map((card) => (
				<Card key={card.title}>
					<CardHeader className="pb-2">
						<CardTitle className="text-xs font-medium text-muted-foreground">
							{card.title}
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="text-2xl font-semibold tabular-nums text-foreground">
							{card.value}
						</div>
						<p className="mt-1 text-xs text-muted-foreground">
							{card.subtitle}
						</p>
					</CardContent>
				</Card>
			))}
		</div>
	);
}
