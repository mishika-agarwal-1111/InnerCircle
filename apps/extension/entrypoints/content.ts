import type { ExtensionMessage, VideoRect, VideoState } from '../lib/types';

function findPrimaryVideo(): HTMLVideoElement | null {
  const mainVideo = document.querySelector<HTMLVideoElement>('video.html5-main-video');
  if (mainVideo) {
    return mainVideo;
  }

  const allVideos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
  const visibleVideo = allVideos.find((video) => {
    const rect = video.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

  return visibleVideo ?? allVideos[0] ?? null;
}

function getVideoRect(video: HTMLVideoElement): VideoRect | null {
  const rect = video.getBoundingClientRect();
  if (
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null;
  }

  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    devicePixelRatio: window.devicePixelRatio || 1,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  };
}

function buildVideoState(): VideoState {
  const video = findPrimaryVideo();
  if (!video) {
    return {
      url: location.href,
      title: document.title,
      currentTime: 0,
      duration: 0,
      paused: true,
      ended: false,
      rect: null,
      source: 'youtube-tab',
    };
  }

  const currentTime =
    Number.isFinite(video.currentTime) && video.currentTime >= 0 ? video.currentTime : 0;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

  return {
    url: location.href,
    title: document.title,
    currentTime,
    duration,
    paused: Boolean(video.paused),
    ended: Boolean(video.ended),
    rect: getVideoRect(video),
    source: 'youtube-tab',
  };
}

export default defineContentScript({
  matches: ['*://www.youtube.com/*', '*://youtu.be/*'],
  runAt: 'document_idle',
  main() {
    const guardKey = '__framenoteContentInstalled';
    const globalObj = window as unknown as Record<string, unknown>;
    if (globalObj[guardKey]) {
      return;
    }
    globalObj[guardKey] = true;

    chrome.runtime.onMessage.addListener(
      (
        message: ExtensionMessage | undefined,
        _sender: chrome.runtime.MessageSender,
        sendResponse: (response?: unknown) => void,
      ) => {
        if (!message || typeof message !== 'object' || !('type' in message)) {
          return false;
        }

        if (message.type === 'GET_VIDEO_STATE') {
          sendResponse(buildVideoState());
          return false;
        }

        if (message.type === 'SEEK_VIDEO') {
          const video = findPrimaryVideo();
          if (!video) {
            sendResponse({ ok: false });
            return false;
          }

          if (typeof message.timeSec !== 'number' || !Number.isFinite(message.timeSec)) {
            sendResponse({ ok: false });
            return false;
          }

          const maxDuration =
            Number.isFinite(video.duration) && video.duration > 0
              ? video.duration
              : Math.max(0, message.timeSec);
          const targetTime = Math.min(maxDuration, Math.max(0, message.timeSec));

          video.currentTime = targetTime;
          sendResponse({ ok: true, currentTime: video.currentTime });
          return false;
        }

        return false;
      },
    );
  },
});
