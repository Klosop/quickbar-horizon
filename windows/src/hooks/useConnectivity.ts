import { useCallback, useState } from 'react'
import { INTERACTION } from '../generated/tokens'
import { connectWifi, disconnectWifi, getBluetoothDevices, getWifiNetworks, openWindowsSettings } from '../native'
import type { BluetoothDeviceInfo, WifiNetwork } from '../types'
import type { RunCommand } from './useSystemState'

interface ConnectivityOptions {
  refresh: () => Promise<void>
  runCommand: RunCommand
  reportError: (message: string) => void
}

/** Inline picker state for Wi-Fi, Bluetooth and audio output on Quick Settings. */
export function useConnectivity({ refresh, runCommand, reportError }: ConnectivityOptions) {
  const [wifiOpen, setWifiOpen] = useState(false)
  const [bluetoothOpen, setBluetoothOpen] = useState(false)
  const [audioOpen, setAudioOpen] = useState(false)
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([])
  const [bluetoothDevices, setBluetoothDevices] = useState<BluetoothDeviceInfo[]>([])
  const [loading, setLoading] = useState<'wifi' | 'bluetooth' | null>(null)

  const loadWifiNetworks = useCallback(async (scan = false) => {
    setLoading('wifi')
    try {
      setWifiNetworks(await getWifiNetworks(scan))
    } catch (cause) {
      reportError(String(cause))
    } finally {
      setLoading(null)
    }
  }, [reportError])

  const loadBluetoothDevices = useCallback(async () => {
    setLoading('bluetooth')
    try {
      setBluetoothDevices(await getBluetoothDevices())
    } catch (cause) {
      reportError(String(cause))
    } finally {
      setLoading(null)
    }
  }, [reportError])

  /** Opening one connectivity list closes the other. */
  const toggleWifi = () => {
    const open = !wifiOpen
    setWifiOpen(open)
    setBluetoothOpen(false)
    if (open) void loadWifiNetworks(true)
  }

  const toggleBluetooth = () => {
    const open = !bluetoothOpen
    setBluetoothOpen(open)
    setWifiOpen(false)
    if (open) void loadBluetoothDevices()
  }

  /** Connect a saved network or disconnect the current one; others go to Windows Settings. */
  const runWifiAction = async (network: WifiNetwork) => {
    if (!network.connected && !network.saved) {
      await runCommand(openWindowsSettings('wifi'), false)
      return
    }

    setLoading('wifi')
    try {
      if (network.connected) {
        await disconnectWifi()
      } else {
        await connectWifi(network.profileName)
      }
      await new Promise((resolve) => window.setTimeout(resolve, INTERACTION.wifiSettleMs))
      setWifiNetworks(await getWifiNetworks(false))
      await refresh()
    } catch (cause) {
      reportError(String(cause))
    } finally {
      setLoading(null)
    }
  }

  const closePickers = useCallback(() => {
    setAudioOpen(false)
    setWifiOpen(false)
    setBluetoothOpen(false)
  }, [])

  return {
    wifiOpen,
    bluetoothOpen,
    audioOpen,
    setAudioOpen,
    wifiNetworks,
    bluetoothDevices,
    loading,
    loadWifiNetworks,
    loadBluetoothDevices,
    toggleWifi,
    toggleBluetooth,
    runWifiAction,
    closePickers,
  }
}

export type ConnectivityApi = ReturnType<typeof useConnectivity>
