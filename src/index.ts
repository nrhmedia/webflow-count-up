/**
 * Counts up numeric values in elements when they scroll into view.
 *
 * Usage:
 *   Add `fb-count` attribute to any element containing a number.
 *   Optional attributes:
 *     fb-count-target  — the target number to count up to (default: 1000)
 *     fb-count-time    — animation duration in ms (default: 1500)
 *     fb-count-delay   — delay before starting in ms (default: 0)
 *
 * Example:
 *   <span fb-count fb-count-target="250" fb-count-time="2000">250</span>
 */

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Default configuration values
  // ---------------------------------------------------------------------------

  const defaults = {
    target: 1000,
    time: 1500,
    delay: 0,
  };

  // ---------------------------------------------------------------------------
  // generateFrames(text, options)
  //
  // Given a string that may contain numbers (and arbitrary HTML/text around
  // them), returns an array of intermediate "frames" — one per tick — so that
  // each number counts up from 0 to its final value over `duration` ms using
  // ticks of `delay` ms.
  //
  // Punctuation characters like commas and periods that appear inside numbers
  // (e.g. "1,000" or "3.14") are preserved at their correct positions
  // throughout the animation.
  // ---------------------------------------------------------------------------

  const generateFrames = (text, options = {}) => {
    const { duration = 1000, delay = 16 } = options;

    // Total number of animation frames
    const frameCount = duration / delay;

    // Split the source string into alternating chunks:
    //   - plain text / HTML tags  (odd indices in the result)
    //   - numeric substrings      (even indices that match the number pattern)
    const parts = text.toString().split(/(<[^>]+>|[0-9.][,.0-9]*[0-9]*)/);

    // Pre-fill one empty string per frame (plus one extra for the final value)
    const frames = [];
    for (let i = 0; i < frameCount; i++) {
      frames.push('');
    }

    for (let partIndex = 0; partIndex < parts.length; partIndex++) {
      const part = parts[partIndex];

      const isNumber = /([0-9.][,.0-9]*[0-9]*)/.test(part) && !/<[^>]+>/.test(part);

      if (isNumber) {
        let numStr = part;

        // Collect the positions of punctuation characters (commas / periods)
        // so we can re-insert them into each intermediate frame value.
        // `i` is the distance from the *right* end of the string.
        const punctuation = [...numStr.matchAll(/[.,]/g)]
          .map((match) => ({
            char: match[0],
            i: numStr.length - match.index - 1,
          }))
          .sort((a, b) => a.i - b.i);

        // Strip punctuation before doing arithmetic
        numStr = numStr.replace(/[.,]/g, '');

        let frameIndex = frames.length - 1;

        // Walk backwards through frames, assigning the value for each tick
        for (let tick = frameCount; tick >= 1; tick--) {
          // Linear interpolation: value at this tick
          let value = parseInt((numStr / frameCount) * tick, 10);

          // Re-insert punctuation at the correct positions from the right
          value = punctuation.reduce((acc, { char, i: offset }) => {
            // Only insert if the string is long enough to have that position
            if (acc.length <= offset) return acc;
            return acc.slice(0, -offset) + char + acc.slice(-offset);
          }, value.toString());

          frames[frameIndex--] += value;
        }
      } else {
        // Non-numeric chunk: append as-is to every frame
        for (let i = 0; i < frameCount; i++) {
          frames[i] += part;
        }
      }
    }

    // The last frame is always the original (exact) text
    frames[frames.length] = text.toString();

    return frames;
  };

  // ---------------------------------------------------------------------------
  // stopCountUp(element)
  //
  // Cancels any in-progress count-up animation on `element` and restores its
  // original innerHTML.
  // ---------------------------------------------------------------------------

  const stopCountUp = (element) => {
    clearTimeout(element.countUpTimeout);

    if (element._countUpOrigInnerHTML) {
      element.innerHTML = element._countUpOrigInnerHTML;
      element._countUpOrigInnerHTML = undefined;
    }

    element.style.visibility = '';
  };

  // ---------------------------------------------------------------------------
  // runCountUp(element, options)
  //
  // Animates the numeric content of `element` counting up to its current value.
  //
  // Options:
  //   action   — "start" (default) or "stop"
  //   duration — total animation time in ms (default: 1000)
  //   delay    — ms between frames (default: 16 ≈ 60 fps)
  // ---------------------------------------------------------------------------

  const runCountUp = (element, options = {}) => {
    const { action = 'start', duration = 1000, delay = 16 } = options;

    // Stop any existing animation first
    if (action === 'stop') {
      stopCountUp(element);
      return;
    }

    stopCountUp(element);

    // Skip elements that contain no digits at all
    if (!/[0-9]/.test(element.innerHTML)) return;

    // Build the frame array; prefer per-element data attributes when present
    const frames = generateFrames(element.innerHTML, {
      duration: duration || element.getAttribute('data-duration'),
      delay: delay || element.getAttribute('data-delay'),
    });

    // Hide the element while we swap in the first frame (avoids flash)
    element._countUpOrigInnerHTML = element.innerHTML;
    element.innerHTML = frames.shift() || '&nbsp;';
    element.style.visibility = 'visible';

    // Tick function — called once per `delay` ms
    const tick = function () {
      element.innerHTML = frames.shift() || '&nbsp;';

      if (frames.length) {
        clearTimeout(element.countUpTimeout);
        element.countUpTimeout = setTimeout(tick, delay);
      } else {
        // Animation complete — clear the saved original so stopCountUp won't
        // try to restore it
        element._countUpOrigInnerHTML = undefined;
      }
    };

    element.countUpTimeout = setTimeout(tick, delay);
  };

  // ---------------------------------------------------------------------------
  // animateElement(element)
  //
  // Reads the Flowbase attributes from `element` and kicks off the count-up.
  // ---------------------------------------------------------------------------

  const animateElement = (element) => {
    if (!element) return;

    const target = element.getAttribute('fb-count-target') || defaults.target;

    const time = element.hasAttribute('fb-count-time')
      ? Number(element.getAttribute('fb-count-time'))
      : defaults.time;

    const delay = element.hasAttribute('fb-count-delay')
      ? Number(element.getAttribute('fb-count-delay'))
      : defaults.delay;

    const start = () => {
      // Set the element's text to the target value first, then animate it
      element.innerHTML = target.toString();
      runCountUp(element, { duration: time });
    };

    // Honour an optional per-element start delay
    if (delay) {
      setTimeout(start, delay);
    } else {
      start();
    }
  };

  // ---------------------------------------------------------------------------
  // Intersection Observer
  //
  // Watches all [fb-count] elements and triggers the animation the moment the
  // element is fully visible in the viewport (threshold: 1 = 100% visible).
  // Each element is unobserved after its animation starts so it only fires once.
  // ---------------------------------------------------------------------------

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateElement(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 1 }
  );

  // ---------------------------------------------------------------------------
  // init()
  //
  // Queries the DOM for every [fb-count] element and registers it with the
  // Intersection Observer.
  // ---------------------------------------------------------------------------

  const init = async () => {
    document.querySelectorAll('[fb-count]').forEach((element) => {
      observer.observe(element);
    });
  };

  // Run after the page has fully loaded so all elements are in the DOM
  if (document.readyState === 'complete') {
    init();
  } else {
    window.addEventListener('load', init);
  }
})();
