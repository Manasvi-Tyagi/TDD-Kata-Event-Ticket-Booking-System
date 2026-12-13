import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

type ModalDialogProps = {
  trigger: HTMLButtonElement
  titleId: string
  initialFocus: RefObject<HTMLElement | null>
  onDismiss: () => void
  children: ReactNode
}

export default function ModalDialog({ trigger, titleId, initialFocus, onDismiss, children }: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    initialFocus.current?.focus()

    return () => {
      if (dialog.open) dialog.close()
      if (trigger.isConnected) trigger.focus()
    }
  }, [initialFocus, trigger])

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 shadow-xl backdrop:bg-stone-950/60 sm:p-7"
      onCancel={(event) => { event.preventDefault(); onDismiss() }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onDismiss()
        }
      }}>
      {children}
    </dialog>
  )
}
