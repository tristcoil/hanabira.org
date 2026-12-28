"use client";

import React, { useState, useCallback, useEffect } from "react";

interface ImageLightboxProps {
  src: string;
  alt?: string;
  className?: string;
  containerClassName?: string;
}

/**
 * Clickable image thumbnail that expands into a fullscreen lightbox overlay.
 * Click the image to expand; click the backdrop or press Escape to close.
 */
const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  alt = "Scene context",
  className = "",
  containerClassName = "",
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, close]);

  return (
    <>
      {/* Thumbnail - using img tag because src can be base64 data URLs */}
      <div className={containerClassName}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={`cursor-zoom-in ${className}`}
          loading="lazy"
          onClick={open}
        />
      </div>

      {/* Lightbox overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 cursor-zoom-out animate-in fade-in duration-150"
          onClick={close}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-w-[92vw] max-h-[92vh] object-contain rounded-lg shadow-2xl pointer-events-none"
          />
        </div>
      )}
    </>
  );
};

export default ImageLightbox;
