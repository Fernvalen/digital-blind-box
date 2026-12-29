import { reportClientError } from './telemetry.js';

export function applyRarityGlow(containerEl, rarity) {
  const normalized = (rarity || 'common').toLowerCase();
  if (normalized === 'rare') {
    containerEl.classList.add('glow-rare');
  } else if (normalized === 'secret' || normalized === 'chase') {
    containerEl.classList.add('glow-secret');
  }
}

export function clearMediaElements(videoEl, imageEl) {
  videoEl.pause();
  videoEl.onerror = null;
  videoEl.style.display = 'none';
  videoEl.removeAttribute('src');
  videoEl.removeAttribute('poster');
  videoEl.load();

  imageEl.onerror = null;
  imageEl.style.display = 'none';
  imageEl.removeAttribute('src');
}

export function showImageFallback(videoEl, imageEl, item, fallbackAlt = 'Collectible figurine') {
  videoEl.style.display = 'none';
  videoEl.removeAttribute('src');

  if (item?.poster) {
    imageEl.onerror = () => {
      imageEl.style.display = 'none';
    };
    imageEl.src = item.poster;
    imageEl.alt = item.name || fallbackAlt;
    imageEl.style.display = 'block';
  } else {
    imageEl.style.display = 'none';
  }
}

/**
 * Mounts video (with poster fallback and error telemetry) or static poster image.
 */
export function mountCollectibleMedia({
  videoEl,
  imageEl,
  item,
  errorType = 'media_load_error',
  extraErrorContext = {},
  preloadOnly = false
}) {
  imageEl.style.display = 'none';

  if (item?.media) {
    videoEl.poster = item.poster || '';
    if (preloadOnly) {
      videoEl.src = item.media;
      videoEl.load();
      return;
    }

    videoEl.style.display = 'block';
    if (videoEl.getAttribute('src') !== item.media) {
      videoEl.src = item.media;
      videoEl.load();
    }
    videoEl.onerror = () => {
      reportClientError({
        type: errorType,
        itemId: item.id,
        media: item.media,
        ...extraErrorContext
      });
      showImageFallback(videoEl, imageEl, item);
    };
    const playPromise = videoEl.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
    return;
  }

  if (!preloadOnly) {
    showImageFallback(videoEl, imageEl, item);
  } else if (item?.poster) {
    videoEl.poster = item.poster;
  } else {
    videoEl.removeAttribute('poster');
  }
}
