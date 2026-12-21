export async function load(video) {
  const [meta, response] = await Promise.all([
    fetch('/release'),
    fetch('/video'),
  ]);
  if (!response.ok) throw Error('Missing video. Render the release first.');
  const release = await meta.json();
  // A local blob makes the whole short film seekable before the first play.
  video.src = URL.createObjectURL(await response.blob());
  await new Promise((resolve, reject) => {
    video.onloadedmetadata = resolve;
    video.onerror = () => reject(Error('Could not load video'));
  });
  if (Math.abs(video.duration - release.duration) > 0.1)
    throw Error('Picture and release timings differ. Check the selected cut.');
  return release;
}
