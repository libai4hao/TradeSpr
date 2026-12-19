import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { MUSIC_TRACKS, type ITimeline } from '@/data/forex-trading';

interface UseForexAudioArgs {
  timelineId: string;
  timeline: ITimeline;
  showToast: (type: 'success' | 'error', msg: string) => void;
}

/**
 * 沉浸音乐：播放/暂停、曲目切换、音量、时间线氛围提示。
 * 音频对象只存活在本 hook 内，外部只拿状态与动作。
 */
export function useForexAudio({ timelineId, timeline, showToast }: UseForexAudioArgs) {
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [volume, setVolume] = useState(0.3);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [currentMusicId, setCurrentMusicId] = useState('ambient');
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 时间线切换氛围提示
  const [moodToast, setMoodToast] = useState<{ text: string; musicName?: string; musicStyle?: string } | null>(null);

  // 停止音乐并清理 audio
  const stopMusic = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setMusicPlaying(false);
  }, []);

  // 音乐音量控制
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // 当前曲目
  const currentTrack = useMemo(
    () => MUSIC_TRACKS.find((t) => t.id === currentMusicId) ?? MUSIC_TRACKS[0],
    [currentMusicId],
  );

  // 播放指定曲目
  const playMusic = useCallback((trackId: string) => {
    const track = MUSIC_TRACKS.find((t) => t.id === trackId);
    if (!track) return;

    if (audioRef.current && currentMusicId === trackId && musicPlaying) {
      return; // 已经在播放同一首
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const audio = new Audio(track.url);
    audio.loop = true;
    audio.volume = volume;
    audioRef.current = audio;

    audio
      .play()
      .then(() => {
        if (audioRef.current !== audio) return;
        setMusicPlaying(true);
        setMusicEnabled(true);
        setCurrentMusicId(trackId);
      })
      .catch(() => {
        if (audioRef.current !== audio) return;
        setMusicPlaying(false);
        showToast('error', '音乐播放失败，请稍后重试');
      });
  }, [currentMusicId, musicPlaying, volume, showToast]);

  const handleMusicToggle = () => {
    if (!audioRef.current) {
      setMusicEnabled(true);
      playMusic(currentMusicId);
      return;
    }

    if (musicPlaying) {
      audioRef.current.pause();
      setMusicPlaying(false);
      setMusicEnabled(false);
    } else {
      const audio = audioRef.current;
      setMusicEnabled(true);
      audio
        .play()
        .then(() => {
          if (audioRef.current === audio) setMusicPlaying(true);
        })
        .catch(() => {
          if (audioRef.current === audio) showToast('error', '音乐播放失败，请稍后重试');
        });
    }
  };

  // 切换音乐曲目
  const handleMusicChange = (trackId: string) => {
    if (trackId === currentMusicId) return;
    if (musicPlaying) {
      playMusic(trackId);
    } else {
      setCurrentMusicId(trackId);
    }
  };

  // 时间线切换时只显示氛围提示并更新曲目选择，音乐仅在用户交互后播放。
  /* eslint-disable react-hooks/set-state-in-effect -- 时间线变化时同步氛围提示和曲目选择。 */
  useEffect(() => {
    if (!timeline) return;

    const track = MUSIC_TRACKS.find((t) => t.id === timeline.musicId);
    setMoodToast({
      text: timeline.musicMoodText,
      musicName: track?.name,
      musicStyle: track?.style,
    });

    // 3 秒后自动隐藏
    const t = window.setTimeout(() => setMoodToast(null), 3500);

    if (timeline.musicId !== currentMusicId) {
      setCurrentMusicId(timeline.musicId);
      if (musicPlaying) playMusic(timeline.musicId);
    }

    return () => window.clearTimeout(t);
  }, [timelineId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 切到后台标签页或卸载组件时立即停止音乐，避免离开页面后继续播放。
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) stopMusic();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      audioRef.current = null;
    };
  }, [stopMusic]);

  return {
    musicPlaying,
    setMusicPlaying,
    volume,
    setVolume,
    musicEnabled,
    setMusicEnabled,
    currentMusicId,
    currentTrack,
    showMusicPanel,
    setShowMusicPanel,
    moodToast,
    stopMusic,
    playMusic,
    handleMusicToggle,
    handleMusicChange,
  };
}

export type ForexAudioState = ReturnType<typeof useForexAudio>;
