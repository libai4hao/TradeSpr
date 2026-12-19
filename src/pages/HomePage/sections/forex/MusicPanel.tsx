import { AnimatePresence, motion } from 'framer-motion';
import { Play, Volume1 } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { MUSIC_TRACKS } from '@/data/forex-trading';
import type { ForexSimulationController } from './useForexSimulation';

/** 沉浸音乐下拉面板：曲目列表 + 音量，绝对定位悬浮在音乐按钮下方。 */
export default function MusicPanel({ ctrl }: { ctrl: ForexSimulationController }) {
  const {
    showMusicPanel,
    currentMusicId,
    musicPlaying,
    musicEnabled,
    volume,
    setVolume,
    handleMusicChange,
  } = ctrl;

  return (
    <AnimatePresence>
      {showMusicPanel && (
        <motion.div
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          className="absolute right-0 top-9 z-30 w-64 rounded-lg border border-border/40 bg-card shadow-lg p-2"
        >
          <div className="text-[11px] font-medium text-muted-foreground px-2 py-1.5 border-b border-border/30 mb-1">
            选择背景音乐
          </div>
          <div className="space-y-0.5 max-h-64 overflow-y-auto">
            {MUSIC_TRACKS.map((track) => (
              <button
                key={track.id}
                onClick={() => handleMusicChange(track.id)}
                className={`w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
                  currentMusicId === track.id
                    ? 'bg-primary/10 text-primary'
                    : 'hover:bg-muted/50 text-foreground'
                }`}
              >
                {currentMusicId === track.id && musicPlaying ? (
                  <div className="flex items-end gap-0.5 h-3">
                    <span className="w-0.5 bg-primary animate-pulse" style={{ height: '40%' }} />
                    <span className="w-0.5 bg-primary animate-pulse" style={{ height: '80%', animationDelay: '0.1s' }} />
                    <span className="w-0.5 bg-primary animate-pulse" style={{ height: '60%', animationDelay: '0.2s' }} />
                  </div>
                ) : (
                  <Play className="size-3 text-muted-foreground/50" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{track.name}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {track.style}
                  </div>
                </div>
              </button>
            ))}
          </div>
          {/* 音量 */}
          <div className="border-t border-border/30 mt-2 pt-2 px-2">
            <div className="flex items-center gap-2">
              <Volume1 className="size-3 text-muted-foreground" />
              <Slider
                value={[volume * 100]}
                min={0}
                max={100}
                step={5}
                onValueChange={(v) => setVolume(v[0] / 100)}
              />
            </div>
          </div>
          {!musicEnabled && (
            <p className="text-[10px] text-muted-foreground text-center px-2 pt-2 pb-1">
              点击左侧播放按钮开启音乐，获得沉浸体验
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
