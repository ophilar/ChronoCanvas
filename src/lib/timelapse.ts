const MATTE = '#1A1817';

export function paintTimelapseFrame(context: CanvasRenderingContext2D, image: HTMLImageElement): void {
  const { width, height } = context.canvas;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const imageWidth = image.naturalWidth * scale;
  const imageHeight = image.naturalHeight * scale;
  context.fillStyle = MATTE;
  context.fillRect(0, 0, width, height);
  context.drawImage(image, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
}

export function blendTimelapseFrames(
  context: CanvasRenderingContext2D,
  outgoing: HTMLImageElement,
  incoming: HTMLCanvasElement,
  progress: number,
): void {
  // Both frames are opaque, including their own matte. Source-over now gives
  // weights of (1 - progress) and progress across the whole canvas.
  paintTimelapseFrame(context, outgoing);
  context.save();
  context.globalAlpha = progress;
  context.drawImage(incoming, 0, 0);
  context.restore();
}

export async function recordTimelapse(
  recorder: MediaRecorder,
  render: (assertRecording: () => void) => Promise<void>,
): Promise<Blob> {
  const chunks: Blob[] = [];
  let renderingFinished = false;
  let encoderError: Error | undefined;
  const recording = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => {
      if (data.size > 0) chunks.push(data);
    };
    recorder.onerror = (event) => {
      encoderError = (event as Event & { error?: DOMException }).error
        ?? new Error('MediaRecorder failed while encoding the timelapse.');
      reject(encoderError);
    };
    recorder.onstop = () => {
      if (!renderingFinished) {
        reject(new Error('MediaRecorder stopped before the timelapse finished rendering.'));
      } else if (!chunks.length) {
        reject(new Error('MediaRecorder produced no timelapse data.'));
      } else {
        resolve(new Blob(chunks, { type: 'video/webm' }));
      }
    };
  });
  const assertRecording = () => {
    if (encoderError) throw encoderError;
    if (recorder.state !== 'recording') throw new Error('MediaRecorder is not recording the timelapse.');
  };
  const rendering = async () => {
    recorder.start();
    await render(assertRecording);
    assertRecording();
    renderingFinished = true;
    recorder.stop();
  };
  try {
    // Observe recording and rendering together, including failures before render ends.
    const [video] = await Promise.all([recording, rendering()]);
    return video;
  } finally {
    recorder.ondataavailable = null;
    recorder.onerror = null;
    recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
  }
}


export async function verifyTimelapseVideo(url: string): Promise<void> {
  const video = document.createElement('video');
  video.preload = 'auto';
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) resolve();
        else reject(new Error('The encoded timelapse contains no video frame.'));
      };
      video.onerror = () => reject(new Error(
        video.error?.message
          ? `The encoded timelapse could not be decoded: ${video.error.message}`
          : 'The encoded timelapse could not be decoded.',
      ));
      video.src = url;
    });
  } finally {
    video.onloadeddata = null;
    video.onerror = null;
    video.removeAttribute('src');
    video.load();
  }
}
