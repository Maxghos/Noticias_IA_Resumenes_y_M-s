import { useEffect, useState } from 'react';
import type { TopicCategory } from '../types/models';

interface ArticleCoverProps {
  title: string;
  publisher: string;
  category: TopicCategory;
  imageUrl?: string;
  variant?: 'card' | 'hero';
  priority?: boolean;
}

function getPublisherMonogram(publisher: string): string {
  const words = publisher
    .replace(/[^A-Za-zÀ-ÿ0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'QN';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function ArticleCover({
  title,
  publisher,
  category,
  imageUrl,
  variant = 'card',
  priority = false,
}: ArticleCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const showImage = Boolean(imageUrl && !imgFailed);
  const isHighPriority = variant === 'hero' || priority;

  return (
    <div className={`article-cover ${variant === 'hero' ? 'is-hero' : ''}`}>
      {showImage ? (
        <>
          <img
            src={imageUrl}
            alt={title}
            className="article-cover-img"
            loading={isHighPriority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={isHighPriority ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
          <div className="article-cover-scrim" aria-hidden="true" />
        </>
      ) : (
        <div className={`article-cover-fallback cat-${category}`}>
          <div className="article-cover-monogram" aria-hidden="true">
            {getPublisherMonogram(publisher)}
          </div>
          <span className="article-cover-publisher-fallback">{publisher}</span>
        </div>
      )}
    </div>
  );
}
