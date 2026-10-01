import type { ReactNode } from 'react'
import { ActionTile, HoldTile } from '../components/ActionTile'
import { Battery, Keyboard, Lock, Moon, Power, RotateCw } from '../generated/icons'
import type { RunCommand } from '../hooks/useSystemState'
import { openOnscreenKeyboard, performSystemAction } from '../native'
import type { Capabilities, SystemPowerAction } from '../types'

type HoldAction = Extract<SystemPowerAction, 'restart' | 'shutdown'>

const HOLD_ACTIONS: ReadonlyArray<{ action: HoldAction; title: string; detail: string; icon: ReactNode }> = [
  { action: 'restart', title: 'Restart', detail: 'Hold to restart Windows', icon: <RotateCw size={21} /> },
  { action: 'shutdown', title: 'Shut Down', detail: 'Hold to power off', icon: <Power size={21} /> },
]

interface SystemTabProps {
  capabilities: Capabilities
  runCommand: RunCommand
  holding: SystemPowerAction | null
  onHoldStart: (action: HoldAction) => void
  onHoldEnd: () => void
}

export function SystemTab({ capabilities, runCommand, holding, onHoldStart, onHoldEnd }: SystemTabProps) {
  return (
    <>
      <section className="qam-section">
        <h2 className="qam-section-title">Session</h2>
        <div className="system-action-grid">
          <ActionTile
            icon={<Lock size={21} />}
            title="Lock"
            detail="Lock this session"
            onClick={() => void runCommand(performSystemAction('lock'), false)}
          />
          <ActionTile
            icon={<Moon size={21} />}
            title="Sleep"
            detail="Suspend to memory"
            disabled={!capabilities.sleep}
            onClick={() => void runCommand(performSystemAction('sleep'), false)}
          />
          <ActionTile
            icon={<Battery size={21} />}
            title="Hibernate"
            detail="Save session to disk"
            disabled={!capabilities.hibernate}
            onClick={() => void runCommand(performSystemAction('hibernate'), false)}
          />
          <ActionTile
            icon={<Keyboard size={21} />}
            title="Keyboard"
            detail="Open Windows OSK"
            onClick={() => void runCommand(openOnscreenKeyboard(), false)}
          />
        </div>
      </section>

      <section className="qam-section">
        <h2 className="qam-section-title">Power</h2>
        <div className="system-action-grid destructive-actions">
          {HOLD_ACTIONS.map(({ action, title, detail, icon }) => (
            <HoldTile
              key={action}
              icon={icon}
              title={title}
              detail={detail}
              holding={holding === action}
              onHoldStart={() => onHoldStart(action)}
              onHoldEnd={onHoldEnd}
            />
          ))}
        </div>
      </section>
    </>
  )
}
