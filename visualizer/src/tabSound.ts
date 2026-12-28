export type TabProblem = 'declined' | 'no-sound';
export class TabSoundError extends Error {
  constructor(readonly problem: TabProblem) {
    super(problem);
  }
}

/** Newer than TypeScript's own list. */
declare global {
  interface MediaTrackSupportedConstraints {
    suppressLocalAudioPlayback?: boolean;
  }
}

/**
 * Whether this browser can share the sound of a tab. Every browser that can also knows this
 * setting, and the ones that share only pictures do not. A page inside another page may be barred.
 */
export function canHearTabs(): boolean {
  const policy = (document as { featurePolicy?: { allowsFeature(name: string): boolean } })
    .featurePolicy;
  return (
    'getDisplayMedia' in (navigator.mediaDevices ?? {}) &&
    navigator.mediaDevices.getSupportedConstraints().suppressLocalAudioPlayback === true &&
    policy?.allowsFeature('display-capture') !== false
  );
}

/**
 * Asks which tab to listen to. Browsers only offer sound together with a picture, so the picture is
 * thrown away at once, unseen. The sound is never recorded or sent anywhere.
 */
export async function hearTab(): Promise<MediaStream> {
  const Controller = (
    window as { CaptureController?: new () => { setFocusBehavior(how: string): void } }
  ).CaptureController;
  const controller = Controller && new Controller();
  const options = {
    video: true,
    audio: {
      suppressLocalAudioPlayback: false,
      // Made for phone calls. They would fade out long notes as if they were background hum.
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    selfBrowserSurface: 'exclude',
    systemAudio: 'include',
    controller,
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(options as DisplayMediaStreamOptions);
  } catch {
    throw new TabSoundError('declined');
  }
  try {
    // Stay here. The browser would otherwise jump to the tab with the music.
    controller?.setFocusBehavior('no-focus-change');
  } catch {
    // Whole screens and windows have no focus to keep.
  }
  for (const track of stream.getVideoTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  if (!stream.getAudioTracks().length) throw new TabSoundError('no-sound');
  return stream;
}
