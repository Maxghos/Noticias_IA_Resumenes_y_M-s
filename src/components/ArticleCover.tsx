import { useEffect, useState } from 'react';
import type { TopicCategory } from '../types/models';

interface ArticleCoverProps {
  title: string;
  publisher: string;
  category: TopicCategory;
  imageUrl?: string;
  variant?: 'card' | 'hero' | 'thumb';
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
}: ArticleCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const showImage = Boolean(imageUrl && !imgFailed);
  const variantClass =
    variant === 'hero' ? 'is-hero' : variant === 'thumb' ? 'is-thumb' : '';

  return (
    <div className={`article-cover ${variantClass}`}>
      {showImage ? (
        <>
          <img
            src={imageUrl}
            alt={title}
            className="article-cover-img"
            loading={variant === 'hero' ? 'eager' : 'lazy'}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
          {variant === 'hero' && (
            <div className="article-cover-scrim" aria-hidden="true" />
          )}
        </>
      ) : (
        <div
          className={`article-cover-fallback cat-${category} ${
            variant === 'thumb' ? 'is-compact' : ''
          }`}
        >
          <div className="article-cover-monogram" aria-hidden="true">
            {getPublisherMonogram(publisher)}
          </div>
          {variant !== 'thumb' && (
            <span className="article-cover-publisher-fallback">{publisher}</span>
          )}
        </div>
      )}
    </div>
  );
}
