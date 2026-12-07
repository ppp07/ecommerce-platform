import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * APORIA button conventions
 * - Pill-shaped, 44px minimum touch target on every size except `xs`.
 * - Hover steps the surface colour; press nudges 1px. No scale/tilt.
 * - Visible focus ring comes from the global :focus-visible rule.
 */
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full border font-medium whitespace-nowrap select-none transition-[background-color,color,border-color,translate] duration-200 ease-(--ease-aporia) active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: "border-ink bg-ink text-ivory hover:bg-[#2c2c2c]",
        accent: "border-lime bg-lime text-ink hover:bg-[#f1f97a]",
        outline: "border-ink bg-transparent text-ink hover:bg-ink hover:text-ivory",
        ghost: "border-transparent text-ink hover:bg-sand",
        inverse: "border-ivory bg-ivory text-ink hover:bg-lime",
        link: "border-transparent rounded-none px-0 text-ink underline decoration-1 underline-offset-4 hover:decoration-2",
      },
      size: {
        sm: "min-h-11 px-4 text-sm",
        md: "min-h-11 px-6 text-[0.9375rem]",
        lg: "min-h-14 px-8 text-base",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
