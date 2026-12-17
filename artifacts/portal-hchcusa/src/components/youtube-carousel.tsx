import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";

interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data: number;
}

interface YouTubeApi {
  Player: new (
    element: string | HTMLElement,
    options: {
      events: {
        onReady: (event: YouTubePlayerEvent) => void;
        onStateChange: (event: YouTubePlayerEvent) => void;
      };
    },
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApiPromise: Promise<YouTubeApi> | null = null;

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );

    const handleReady = () => {
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("The YouTube player API did not initialize."));
      }
    };

    window.onYouTubeIframeAPIReady = handleReady;

    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => reject(new Error("The YouTube player API failed to load."));
      document.head.appendChild(script);
    } else if (window.YT?.Player) {
      handleReady();
    }
  }).catch((error) => {
    youtubeApiPromise = null;
    throw error;
  });

  return youtubeApiPromise;
}

function getVideoId(source: string): string {
  const match = source.match(
    /(?:youtu\.be\/|youtube\.com\/(?:shorts\/|embed\/|watch\?v=))([^?&/]+)/i,
  );
  return match?.[1] ?? source;
}

function getEmbedUrl(videoId: string, autoplay: boolean): string {
  const params = new URLSearchParams({
    autoplay: autoplay ? "1" : "0",
    controls: "1",
    enablejsapi: "1",
    loop: "0",
    modestbranding: "1",
    playsinline: "1",
    rel: "0",
  });
  if (autoplay) params.set("mute", "1");
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params}`;
}

export interface YouTubeCarouselProps {
  videos: string[];
  eyebrow: string;
  title: string;
  description: string;
  variant?: "standard" | "shorts";
}

export function YouTubeCarousel({
  videos,
  eyebrow,
  title,
  description,
  variant = "standard",
}: YouTubeCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isApiUnavailable, setIsApiUnavailable] = useState(false);
  const [isDocumentVisible, setIsDocumentVisible] = useState(
    () => document.visibilityState === "visible",
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const shouldAutoplay = isVisible && isDocumentVisible && !prefersReducedMotion;
  const carouselId = useId().replace(/:/g, "");
  const isMutedRef = useRef(isMuted);
  const shouldAutoplayRef = useRef(shouldAutoplay);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const previousIndexRef = useRef(activeIndex);

  useEffect(() => {
    if (previousIndexRef.current === activeIndex) return;
    previousIndexRef.current = activeIndex;
    // Covers arrows, dots, keyboard, swipe, and advancement after a video ends.
    trackEvent("video_slide_navigation", {
      carousel_type: variant,
      video_position: activeIndex + 1,
    });
  }, [activeIndex, variant]);

  const currentVideoId = getVideoId(videos[activeIndex] ?? "");
  const currentVideoUrl = videos[activeIndex] ?? "";
  const playerElementId = `${carouselId}-player-${activeIndex}`;

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    shouldAutoplayRef.current = shouldAutoplay;
  }, [shouldAutoplay]);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { rootMargin: "120px 0px", threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotionPreference = () => {
      setPrefersReducedMotion(mediaQuery.matches);
      if (mediaQuery.matches) {
        playerRef.current?.pauseVideo();
        setIsPlaying(false);
      }
    };

    mediaQuery.addEventListener("change", handleMotionPreference);
    return () => mediaQuery.removeEventListener("change", handleMotionPreference);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = document.visibilityState === "visible";
      setIsDocumentVisible(visible);
      if (!visible) {
        playerRef.current?.pauseVideo();
        setIsPlaying(false);
      } else if (visible && !prefersReducedMotion) {
        playerRef.current?.playVideo();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [prefersReducedMotion]);

  useLayoutEffect(() => {
    if (!isVisible || !currentVideoId) return;

    let cancelled = false;
    let hasTrackedPlay = false;
    let player: YouTubePlayer | null = null;
    setIsApiUnavailable(false);
    setIsPlaying(false);

    loadYouTubeApi()
      .then((youtube) => {
        if (cancelled) return;

        player = new youtube.Player(playerElementId, {
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerRef.current = event.target;
              if (isMutedRef.current) {
                event.target.mute();
              } else {
                event.target.unMute();
              }
              if (shouldAutoplayRef.current) {
                event.target.playVideo();
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              if (event.data === 1) {
                setIsPlaying(true);
                // Count one confirmed play per loaded slide, not buffering/resumes.
                if (!hasTrackedPlay) {
                  hasTrackedPlay = true;
                  trackEvent("video_play", {
                    carousel_type: variant,
                    video_position: activeIndex + 1,
                  });
                }
              }
              if (event.data === 2 || event.data === 3) setIsPlaying(false);
              if (event.data === 0) {
                setIsPlaying(false);
                setActiveIndex((index) => (index + 1) % videos.length);
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setIsApiUnavailable(true);
      });

    return () => {
      cancelled = true;
      if (playerRef.current === player) {
        playerRef.current = null;
      }
      player?.destroy();
    };
  }, [activeIndex, currentVideoId, isVisible, playerElementId, variant, videos.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!carouselRef.current?.contains(document.activeElement)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + videos.length) % videos.length);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % videos.length);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [videos.length]);

  const goTo = (index: number) => {
    setActiveIndex((index + videos.length) % videos.length);
  };

  const togglePlayback = () => {
    if (!playerRef.current) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
    } else {
      playerRef.current.playVideo();
    }
  };

  const toggleMute = () => {
    if (!playerRef.current) return;
    if (isMuted) {
      playerRef.current.unMute();
    } else {
      playerRef.current.mute();
    }
    setIsMuted((muted) => !muted);
    trackEvent("video_sound_toggle", {
      carousel_type: variant,
      video_position: activeIndex + 1,
    });
  };

  const trackYouTubeClick = () => {
    trackEvent("video_watch_on_youtube", {
      carousel_type: variant,
      video_position: activeIndex + 1,
    });
  };

  const handleTouchStart = (event: React.TouchEvent) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = event.changedTouches[0]?.clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 45) return;
    goTo(activeIndex + (delta > 0 ? -1 : 1));
  };

  if (videos.length === 0) return null;

  return (
    <section
      ref={carouselRef}
      className="w-full"
      aria-roledescription="carousel"
      aria-label={title}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="mb-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-secondary">{eyebrow}</p>
        <h2 className="mt-2 text-2xl font-display font-medium tracking-tight text-foreground sm:text-3xl">
          {title}
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
      </div>

      <div
        className={cn(
          "relative mx-auto overflow-hidden rounded-2xl border border-border bg-primary shadow-xl",
          variant === "shorts"
            ? "aspect-[9/16] w-full max-w-[22rem]"
            : "aspect-video w-full max-w-4xl",
        )}
      >
        {isVisible ? (
          <iframe
            key={playerElementId}
            id={playerElementId}
            className="h-full w-full"
            src={getEmbedUrl(currentVideoId, shouldAutoplay)}
            title={`${title}, video ${activeIndex + 1} of ${videos.length}`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <img
            src={`https://i.ytimg.com/vi/${encodeURIComponent(currentVideoId)}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover opacity-80"
          />
        )}

        {isApiUnavailable && (
          <div className="absolute inset-x-4 bottom-4 rounded-lg border border-white/20 bg-primary/90 p-3 text-center text-xs text-primary-foreground backdrop-blur">
            <p>The player is taking longer than expected.</p>
            <a
              href={currentVideoUrl}
              onClick={trackYouTubeClick}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-medium underline underline-offset-2"
            >
              Open this video on YouTube <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between p-3">
          <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white backdrop-blur">
            {variant === "shorts" ? "HCHC Shorts" : "HCHC in motion"}
          </span>
          <span className="rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur">
            {activeIndex + 1} / {videos.length}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          onClick={() => goTo(activeIndex - 1)}
          aria-label="Show previous video"
          title="Previous video"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          onClick={togglePlayback}
          aria-label={isPlaying ? "Pause current video" : "Play current video"}
          title={isPlaying ? "Pause video" : "Play video"}
          disabled={!isVisible || isApiUnavailable}
        >
          {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          onClick={toggleMute}
          aria-label={isMuted ? "Turn video sound on" : "Mute video"}
          title={isMuted ? "Turn sound on" : "Mute video"}
          disabled={!isVisible || isApiUnavailable}
        >
          {isMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          onClick={() => goTo(activeIndex + 1)}
          aria-label="Show next video"
          title="Next video"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        <a
          href={currentVideoUrl}
          onClick={trackYouTubeClick}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Watch on YouTube <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div className="mt-3 flex items-center justify-center gap-1" aria-label={`${title} videos`}>
        {videos.map((video, index) => (
          <button
            key={video}
            type="button"
            aria-label={`Go to video ${index + 1}`}
            aria-current={index === activeIndex ? "true" : undefined}
            onClick={() => goTo(index)}
            className="flex h-8 w-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span
              className={cn(
                "h-2.5 rounded-full border border-primary/30 transition-all",
                index === activeIndex ? "w-7 bg-primary" : "w-2.5 bg-muted hover:bg-primary/50",
              )}
            />
          </button>
        ))}
      </div>

      <p className="mt-3 text-center text-xs text-muted-foreground" aria-live="polite">
        Video {activeIndex + 1} of {videos.length} ·{" "}
        {prefersReducedMotion ? "Press play to begin" : "Autoplays muted when in view"}
      </p>
    </section>
  );
}