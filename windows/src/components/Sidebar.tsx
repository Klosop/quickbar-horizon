import { cx } from '../cx'
import { TABS, type CategoryTabsPosition, type SystemTabPosition, type TabDefinition, type TabId } from '../generated/contract'
import { ICONS, type IconName } from '../generated/icons'
import { SIZE } from '../generated/tokens'

const CATEGORY_TABS = TABS.filter((tab) => tab.group === 'category')
const SYSTEM_TAB = TABS.find((tab) => tab.group === 'system') as TabDefinition
const FOOTER_TABS = TABS.filter((tab) => tab.group === 'footer')

interface SidebarProps {
  activeTab: TabId
  categoryTabsPosition: CategoryTabsPosition
  systemTabPosition: SystemTabPosition
  onSelect: (tab: TabId) => void
}

export function Sidebar({ activeTab, categoryTabsPosition, systemTabPosition, onSelect }: SidebarProps) {
  const tab = (definition: TabDefinition, className: string) => {
    const Icon = ICONS[definition.icon as IconName]
    return (
      <button
        type="button"
        key={definition.id}
        className={cx('qam-tab', className, activeTab === definition.id && 'active')}
        onClick={() => onSelect(definition.id)}
        data-focusable
        title={definition.tooltip}
      >
        <Icon size={SIZE.tabIcon} />
      </button>
    )
  }

  return (
    <nav
      className={`qam-sidebar tabs-${categoryTabsPosition} system-tab-${systemTabPosition}`}
      aria-label="Quickbar sections"
    >
      <div className="qam-category-tabs">
        {CATEGORY_TABS.map((definition) => tab(definition, ''))}
        {systemTabPosition === 'grouped' && tab(SYSTEM_TAB, 'system-power-tab')}
      </div>
      <div className="qam-sidebar-footer">
        <div className="sidebar-divider" />
        {systemTabPosition === 'above-settings' && tab(SYSTEM_TAB, 'footer-tab system-power-tab')}
        {FOOTER_TABS.map((definition) => tab(definition, `${definition.id}-tab`))}
        {systemTabPosition === 'below-settings' && tab(SYSTEM_TAB, 'footer-tab system-power-tab')}
      </div>
    </nav>
  )
}
