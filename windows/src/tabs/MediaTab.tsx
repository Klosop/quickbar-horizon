import { trackFill } from '../components/SliderRow'
import { formatTime } from '../format'
import { Music, Pause, Play, SkipBack, SkipForward } from '../generated/icons'
import { INTERACTION } from '../generated/tokens'
import type { RunCommand } from '../hooks/useSystemState'
import { controlMedia } from '../native'
import type { MediaState } from '../types'

interface MediaTabProps {
  media: MediaState
  /** Artwork data URL for the current track, when available. */
  artwork: string | null
  position: number
  onSeek: (position: number) => void
  runCommand: RunCommand
}

export function MediaTab({ media, artwork, position, onSeek, runCommand }: MediaTabProps) {
  const duration = Math.max(0, media.durationSeconds)
  const displayed = Math.min(duration, Math.max(0, position))
  const progress = duration > 0 ? (displayed / duration) * 100 : 0

  return (
    <section className="qam-section media-section">
      <h2 className="qam-section-title">Currently Playing</h2>
      <div className="media-now-playing">
        <div className="media-art">
          {artwork ? <img src={artwork} alt="" /> : <Music size={40} />}
        </div>
        <div className="media-copy">
          {media.available && media.applicationName && (
            <small className="media-app-name">{media.applicationName}</small>
          )}
          <strong>{media.available ? media.title || 'Untitled media' : 'Nothing playing'}</strong>
          <span>{media.available ? media.artist || 'Unknown artist' : 'Open a media application'}</span>
          {media.available && media.album && <small>{media.album}</small>}
        </div>
      </div>

      <div className="media-progress">
        <span>{formatTime(displayed)}</span>
        <input
          type="range"
          className="media-seek"
          aria-label="Media position"
          min={0}
          max={duration || 1}
          step={1}
          data-controller-step={INTERACTION.seekControllerStep}
          value={displayed}
          disabled={!media.canSeek || duration <= 0}
          data-focusable
          onChange={(event) => onSeek(Number(event.target.value))}
          style={{ background: trackFill(progress) }}
        />
        <span>{formatTime(duration)}</span>
      </div>

      {media.available && media.statusMessage && <p className="media-status">{media.statusMessage}</p>}

      <div className="media-controls">
        <button
          type="button"
          className="media-button"
          disabled={!media.available || !media.canPrevious}
          data-focusable
          aria-label="Previous track"
          onClick={() => void runCommand(controlMedia('previous'))}
        >
          <SkipBack size={20} fill="currentColor" />
        </button>
        <button
          type="button"
          className="media-button"
          disabled={!media.available || (media.isPlaying ? !media.canPause : !media.canPlay)}
          data-focusable
          aria-label={media.isPlaying ? 'Pause' : 'Play'}
          onClick={() => void runCommand(controlMedia('toggle'))}
        >
          {media.isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>
        <button
          type="button"
          className="media-button"
          disabled={!media.available || !media.canNext}
          data-focusable
          aria-label="Next track"
          onClick={() => void runCommand(controlMedia('next'))}
        >
          <SkipForward size={20} fill="currentColor" />
        </button>
      </div>
    </section>
  )
}
