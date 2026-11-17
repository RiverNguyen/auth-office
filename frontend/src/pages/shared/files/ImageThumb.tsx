import React, { useEffect, useRef, useState } from "react";
import type { FsNode } from "@/services/fsService";
import fsService from "./drive";
import { FileIcon } from "./fileVisuals";

// Presigned URL sống 15 phút; cache 10 phút theo id + updatedAt để cuộn qua lại không gọi API lại
const cache = new Map<string, { url: string; at: number }>();
const TTL = 10 * 60 * 1000;

/** Ảnh thu nhỏ cho thẻ file ảnh; chỉ xin URL khi thẻ cuộn vào màn hình. */
const ImageThumb: React.FC<{ node: FsNode }> = ({ node }) => {
  const ref = useRef<HTMLDivElement>(null);
  const key = `${node.id}:${node.updatedAt}`;
  const cached = cache.get(key);
  const [url, setUrl] = useState(cached && Date.now() - cached.at < TTL ? cached.url : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (url || failed || !ref.current) return;
    const el = ref.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      fsService
        .downloadUrl(node.id, true)
        .then((u) => {
          cache.set(key, { url: u, at: Date.now() });
          setUrl(u);
        })
        .catch(() => setFailed(true));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [key, node.id, url, failed]);

  return (
    <div ref={ref} className="fm-card-thumb">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <FileIcon node={node} size={56} />
      )}
    </div>
  );
};

export default ImageThumb;
