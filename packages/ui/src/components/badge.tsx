import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const badgeVariants = cva(
	"group/badge inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden border border-transparent font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
	{
		variants: {
			variant: {
				default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
				secondary:
					"bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
				destructive:
					"bg-destructive/12 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
				outline:
					"border-border bg-input/30 text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
				ghost:
					"hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
				link: "text-primary underline-offset-4 hover:underline",
				primary:
					"bg-primary/12 text-primary dark:bg-primary/20 [a]:hover:bg-primary/20",
				success:
					"bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 [a]:hover:bg-emerald-500/20",
				warning:
					"bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 [a]:hover:bg-amber-500/20",
				info: "bg-blue-500/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300 [a]:hover:bg-blue-500/20",
				violet:
					"bg-violet-500/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300 [a]:hover:bg-violet-500/20",
				neutral: "bg-muted text-muted-foreground [a]:hover:bg-muted/80",
			},
			shape: {
				pill: "rounded-4xl",
				rounded: "rounded-md",
			},
			size: {
				default: "h-5 px-2 py-0.5 text-xs",
				md: "h-6 px-2.5 py-1 text-xs",
			},
		},
		defaultVariants: {
			variant: "default",
			shape: "pill",
			size: "default",
		},
	},
);

function Badge({
	className,
	variant = "default",
	shape = "pill",
	size = "default",
	render,
	...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
	return useRender({
		defaultTagName: "span",
		props: mergeProps<"span">(
			{
				className: cn(badgeVariants({ variant, shape, size }), className),
			},
			props,
		),
		render,
		state: {
			slot: "badge",
			variant,
			shape,
			size,
		},
	});
}

export { Badge, badgeVariants };
