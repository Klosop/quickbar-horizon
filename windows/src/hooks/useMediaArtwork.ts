import { useEffect, useState } from 'react'
import { getMediaArtwork } from '../native'

/**
 * Artwork for the current track. Fetched once per `artworkKey` instead of
 * arriving with every periodic snapshot; a failed fetch just shows the placeholder.
 */
export function useMediaArtwork(artworkKey: string | null): string | null {
  const [artwork, setArtwork] = useState<{ key: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!artworkKey) return
    let cancelled = false
    void getMediaArtwork(artworkKey)
      .then((url) => {
        if (!cancelled) setArtwork({ key: artworkKey, url })
      })
      .catch(() => {
        if (!cancelled) setArtwork({ key: artworkKey, url: null })
      })
    return () => {
      cancelled = true
    }
  }, [artworkKey])

  // Ignore a stale result for a previous track.
  return artworkKey && artwork?.key === artworkKey ? artwork.url : null
}
