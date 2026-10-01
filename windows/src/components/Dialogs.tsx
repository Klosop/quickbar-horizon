import { Gamepad2 } from '../generated/icons'

interface OnboardingDialogProps {
  onChoose: (reserveGuide: boolean) => void
}

/** First-run choice: let Quickbar take over the GUIDE button from Xbox Game Bar. */
export function OnboardingDialog({ onChoose }: OnboardingDialogProps) {
  return (
    <div className="modal-backdrop">
      <section className="onboarding-dialog" role="dialog" aria-modal="true">
        <Gamepad2 size={34} color="var(--sd-bg-active)" />
        <h2>Use GUIDE for Quickbar Horizon</h2>
        <p>Quickbar can disable only Xbox Game Bar's controller launch binding. Game Bar stays installed and its keyboard shortcut is unchanged.</p>
        <div className="dialog-actions">
          <button type="button" className="secondary-action" data-focusable onClick={() => onChoose(false)}>
            Not Now
          </button>
          <button type="button" className="primary-action" data-focusable onClick={() => onChoose(true)}>
            Enable Quickbar GUIDE
          </button>
        </div>
      </section>
    </div>
  )
}

export function ErrorToast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <button type="button" className="error-toast" onClick={onDismiss}>
      {message}
    </button>
  )
}
