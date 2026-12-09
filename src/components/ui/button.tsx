import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-all duration-150 outline-none active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-accent-blue/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-navy-900 text-white shadow-[0_1px_2px_rgba(10,31,68,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-navy-800 active:bg-navy-950",
        secondary: "bg-navy-50 text-navy-900 hover:bg-navy-100",
        outline: "border border-line bg-surface text-ink hover:border-navy-200 hover:bg-navy-50",
        ghost: "text-navy-800 hover:bg-navy-50",
        destructive: "bg-danger text-white shadow-[0_1px_2px_rgba(220,38,38,0.25)] hover:bg-red-700",
        "accent": "bg-accent text-white shadow-[0_1px_2px_rgba(14,165,233,0.3)] hover:bg-sky-600",
        link: "text-accent-blue underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3 text-[13px]",
        lg: "h-11 px-6",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";

export { Button, buttonVariants };
