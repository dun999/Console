"use client";
import { useCallback, useState, type ReactNode } from "react";

export function Badge({
  url,
  ticker,
  children,
}: {
  url: string | null;
  ticker: string;
  children?: ReactNode;
}) {
  const [ready, setReady] = useState<string>();
  const [failed, setFailed] = useState<string>();
  // A cached image can finish (or fail) before hydration attaches the event handlers.
  const checkImage = useCallback(
    (element: HTMLImageElement | null) => {
      if (!element?.complete || !url) return;
      if (element.naturalWidth) setReady(url);
      else setFailed(url);
    },
    [url],
  );
  const loaded = !!url && ready === url && failed !== url;
  return (
    <span
      className="token-logo"
      data-ticker={loaded ? ticker.toUpperCase() : undefined}
      aria-hidden
    >
      {!loaded && (children ?? <span>{ticker.slice(0, 2)}</span>)}
      {url && url !== failed && (
        // The API restricts this URL to the providers’ image hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          ref={checkImage}
          loading={children ? "eager" : "lazy"}
          data-loaded={loaded}
          onLoad={() => setReady(url)}
          referrerPolicy="no-referrer"
          alt=""
          src={url}
          onError={() => setFailed(url)}
        />
      )}
    </span>
  );
}
