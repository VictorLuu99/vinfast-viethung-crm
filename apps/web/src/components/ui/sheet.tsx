import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SheetContextValue {
  open: boolean;
  setOpen: (v: boolean) => void;
}

const SheetContext = React.createContext<SheetContextValue>({ open: false, setOpen: () => {} });

interface SheetProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

function Sheet({ open: controlledOpen, onOpenChange, children }: SheetProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;

  function setOpen(v: boolean) {
    setInternalOpen(v);
    onOpenChange?.(v);
  }

  return <SheetContext.Provider value={{ open, setOpen }}>{children}</SheetContext.Provider>;
}

function SheetTrigger({ children, asChild: _asChild }: { children: React.ReactNode; asChild?: boolean }) {
  const { setOpen } = React.useContext(SheetContext);
  return (
    <span onClick={() => setOpen(true)} style={{ display: 'contents' }}>
      {children}
    </span>
  );
}

interface SheetContentProps extends React.HTMLAttributes<HTMLDivElement> {
  side?: 'left' | 'right' | 'top' | 'bottom';
}

function SheetContent({ className, children, side = 'right', ...props }: SheetContentProps) {
  const { open, setOpen } = React.useContext(SheetContext);
  if (!open) return null;

  const sideClasses = {
    right: 'inset-y-0 right-0 h-full w-full sm:w-[400px] sm:max-w-[85vw] animate-slide-in-right',
    left: 'inset-y-0 left-0 h-full w-full sm:w-[400px] sm:max-w-[85vw] animate-slide-in-left',
    top: 'inset-x-0 top-0 h-auto',
    bottom: 'inset-x-0 bottom-0 h-auto',
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 animate-fade-in"
        onClick={() => setOpen(false)}
      />
      <div
        className={cn(
          'fixed z-50 flex flex-col bg-background shadow-xl',
          sideClasses[side],
          className,
        )}
        {...props}
      >
        <div className="flex-1 overflow-y-auto p-4 md:p-6 scrollbar-thin">{children}</div>
        <button
          className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          onClick={() => setOpen(false)}
          aria-label="Dong"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </>
  );
}

function SheetHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-2 text-left mb-4', className)} {...props} />;
}

function SheetFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-lg font-semibold text-foreground', className)} {...props} />;
}

function SheetDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}

export {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
