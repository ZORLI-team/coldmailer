/**
 * Toaster, ported from the admin-dashboard's sonner wrapper and restyled to
 * ce-toast (design/system/components/Toast): the result of an action in the
 * past tense, with Undo while it can still be undone. Bottom left on desktop.
 */
import { Toaster as Sonner, toast, type ToasterProps } from "sonner";

export interface ToasterOptions extends Omit<ToasterProps, "theme" | "toastOptions"> {
  /** Names the toast region, for example "Notifications". */
  label: string;
}

export function Toaster({ label, ...props }: ToasterOptions) {
  return (
    <Sonner
      position="bottom-left"
      containerAriaLabel={label}
      // Above a phone's bar of tabs or a wizard's buttons, which stand at the bottom (CR-227).
      mobileOffset={{
        bottom: "calc(var(--space-16) + var(--space-4) + env(safe-area-inset-bottom))",
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: "ce-toast ce-ui-toast",
          actionButton: "ce-toast__action",
          cancelButton: "ce-toast__action",
        },
      }}
      {...props}
    />
  );
}

export { toast };
