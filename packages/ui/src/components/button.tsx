import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
	"group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding font-semibold whitespace-nowrap shadow-xs transition-all outline-none select-none focus-visible:ring-4 focus-visible:ring-ring/25 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:border-muted disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default:
					"border-primary bg-primary text-primary-foreground hover:border-primary/90 hover:bg-primary/90 focus-visible:ring-primary/25",
				secondary:
					"border-primary/50 bg-background text-primary hover:border-primary/60 hover:bg-accent hover:text-accent-foreground focus-visible:ring-primary/25 disabled:border-border disabled:bg-background disabled:text-muted-foreground/60",
				tertiary:
					"border-transparent bg-transparent text-foreground/80 shadow-none hover:bg-muted hover:text-foreground focus-visible:ring-foreground/15 disabled:border-transparent disabled:bg-transparent disabled:text-muted-foreground/50",
				outline:
					"border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
				ghost:
					"border-transparent bg-transparent text-foreground shadow-none hover:bg-muted disabled:border-transparent disabled:bg-transparent",
				destructive:
					"border-destructive bg-destructive text-destructive-foreground hover:border-destructive/90 hover:bg-destructive/90 focus-visible:ring-destructive/25",
				link: "border-transparent bg-transparent text-primary shadow-none underline-offset-4 hover:underline disabled:border-transparent disabled:bg-transparent",
			},
			size: {
				xs: "h-[30px] gap-1 px-3 text-xs [&_svg:not([class*='size-'])]:size-3.5",
				sm: "h-9 gap-1.5 px-3.5 text-xs [&_svg:not([class*='size-'])]:size-4",
				default:
					"h-10 gap-1.5 px-3.5 text-sm [&_svg:not([class*='size-'])]:size-5",
				md: "h-10 gap-1.5 px-3.5 text-sm [&_svg:not([class*='size-'])]:size-5",
				lg: "h-11 gap-2 px-4 text-sm [&_svg:not([class*='size-'])]:size-5",
				xl: "h-12 gap-2 px-5 text-base [&_svg:not([class*='size-'])]:size-5",
				"2xl":
					"h-14 gap-2.5 px-6 text-base [&_svg:not([class*='size-'])]:size-6",
				"icon-xs": "size-[30px] p-0 [&_svg:not([class*='size-'])]:size-3.5",
				"icon-sm": "size-9 p-0 [&_svg:not([class*='size-'])]:size-4",
				icon: "size-10 p-0 [&_svg:not([class*='size-'])]:size-5",
				"icon-md": "size-10 p-0 [&_svg:not([class*='size-'])]:size-5",
				"icon-lg": "size-11 p-0 [&_svg:not([class*='size-'])]:size-5",
				"icon-xl": "size-12 p-0 [&_svg:not([class*='size-'])]:size-5",
				"icon-2xl": "size-14 p-0 [&_svg:not([class*='size-'])]:size-6",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

function Button({
	className,
	variant = "default",
	size = "default",
	...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
	return (
		<ButtonPrimitive
			data-slot="button"
			className={cn(buttonVariants({ variant, size, className }))}
			{...props}
		/>
	);
}

export { Button, buttonVariants };
