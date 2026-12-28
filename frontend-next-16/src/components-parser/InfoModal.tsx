/**
 * InfoModal Component
 * 
 * Reusable modal for displaying informational content.
 * Used for Disclaimer, Subtitle Instructions, Example Videos, etc.
 */

'use client';

import React, { useEffect } from 'react';
import { InformationCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { lockPageScroll } from '@/lib/scrollLock';

interface InfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  icon?: React.ReactNode; // Changed from string to React.ReactNode
}

const InfoModal: React.FC<InfoModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  icon = <InformationCircleIcon className="h-6 w-6" />, // Default Hero icon
}) => {
  // Close on ESC key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      window.addEventListener('keydown', handleEsc);
      const unlock = lockPageScroll();
      return () => {
        window.removeEventListener('keydown', handleEsc);
        unlock();
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="info-modal-backdrop" onClick={onClose} />

      {/* Modal */}
      <div className="info-modal">
        {/* Header */}
        <div className="info-modal-header">
          <h2 className="info-modal-title">
            <span className="info-modal-icon">{icon}</span>
            {title}
          </h2>
          <button
            onClick={onClose}
            className="info-modal-close"
            aria-label="Close modal"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="info-modal-content">{children}</div>

        {/* Footer */}
        <div className="info-modal-footer">
          <button onClick={onClose} className="info-modal-button">
            Close
          </button>
        </div>
      </div>
    </>
  );
}

export default InfoModal;
